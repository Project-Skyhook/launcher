use crate::manifest::{
    ChunkMeta, ChunkSlice, DepotManifest, FileEntry, MANIFEST_SCHEMA_VERSION,
};
use anyhow::{Context, Result};
use fastcdc::v2020::StreamCDC;
use globset::{Glob, GlobSet, GlobSetBuilder};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, BufReader, Read};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

/// Files strictly smaller than 256 KB are packed sequentially into solid CDC chunks
/// so thousands of tiny scripts become just a handful of R2 objects.
pub const SMALL_FILE_THRESHOLD: u64 = 256 * 1024;

/// FastCDC parameters for large files (>= 256 KB): min 1 MB, avg 4 MB, max 8 MB.
pub const LARGE_CDC_MIN: u32 = 1024 * 1024;
pub const LARGE_CDC_AVG: u32 = 4 * 1024 * 1024;
pub const LARGE_CDC_MAX: u32 = 8 * 1024 * 1024;

/// FastCDC parameters for packed small-file streams: min 512 KB, avg 2 MB, max 4 MB.
pub const PACK_CDC_MIN: u32 = 512 * 1024;
pub const PACK_CDC_AVG: u32 = 2 * 1024 * 1024;
pub const PACK_CDC_MAX: u32 = 4 * 1024 * 1024;

/// Zstd compression level for chunks (fast + strong ratio).
pub const CHUNK_ZSTD_LEVEL: i32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DepotRule {
    pub name: String,
    pub include: Vec<String>,
    #[serde(default)]
    pub exclude: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ChunkOutput {
    pub hash: String,
    pub meta: ChunkMeta,
    pub payload: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct DepotBuildResult {
    pub manifest: DepotManifest,
    pub total_raw_bytes: u64,
    pub total_stored_bytes: u64,
    pub new_chunks_emitted: u64,
}

fn build_globset(patterns: &[String]) -> Result<GlobSet> {
    let mut builder = GlobSetBuilder::new();
    for pat in patterns {
        let norm = pat.replace('\\', "/");
        builder.add(Glob::new(&norm).with_context(|| format!("invalid glob: {}", pat))?);
    }
    Ok(builder.build()?)
}

fn normalize_rel_path(root: &Path, full: &Path) -> Option<String> {
    let rel = full.strip_prefix(root).ok()?;
    let mut parts = Vec::new();
    for comp in rel.components() {
        parts.push(comp.as_os_str().to_string_lossy().to_string());
    }
    Some(parts.join("/"))
}

/// Collect all files in `game_dir` matching `rule.include` and not matching `rule.exclude`.
/// Always ignores internal `.skyhook/`, `.git/`, and `*.skyhook_tmp` paths.
pub fn collect_depot_files(game_dir: &Path, rule: &DepotRule) -> Result<Vec<(String, PathBuf, u64)>> {
    let inc = build_globset(&rule.include)?;
    let exc = build_globset(&rule.exclude)?;

    let mut files = Vec::new();
    for entry in WalkDir::new(game_dir)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            name != ".skyhook" && name != ".git"
        })
    {
        let entry = entry?;
        if !entry.file_type().is_file() {
            continue;
        }
        let Some(rel) = normalize_rel_path(game_dir, entry.path()) else {
            continue;
        };
        if rel.ends_with(".skyhook_tmp") || rel.ends_with(".old") || rel.ends_with(".new") {
            continue;
        }
        if inc.is_match(&rel) && !exc.is_match(&rel) {
            let size = entry.metadata()?.len();
            files.push((rel, entry.path().to_path_buf(), size));
        }
    }

    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(files)
}

/// Compress a raw chunk payload with zstd only if it saves at least 2% space.
pub fn compress_chunk(raw: &[u8]) -> Result<(Vec<u8>, ChunkMeta)> {
    let raw_size = raw.len() as u32;
    let compressed = zstd::bulk::compress(raw, CHUNK_ZSTD_LEVEL).context("zstd chunk compress")?;
    if compressed.len() < (raw.len().saturating_mul(98) / 100) {
        let meta = ChunkMeta {
            raw_size,
            stored_size: compressed.len() as u32,
            compressed: true,
        };
        Ok((compressed, meta))
    } else {
        let meta = ChunkMeta {
            raw_size,
            stored_size: raw_size,
            compressed: false,
        };
        Ok((raw.to_vec(), meta))
    }
}

/// Decompress a stored chunk payload and verify its BLAKE3 hash matches `expected_hash`.
pub fn decompress_and_verify_chunk(
    stored: &[u8],
    meta: &ChunkMeta,
    expected_hash: &str,
) -> Result<Vec<u8>> {
    let raw = if meta.compressed {
        zstd::stream::decode_all(stored).context("zstd decompress chunk")?
    } else {
        stored.to_vec()
    };
    if raw.len() as u32 != meta.raw_size {
        anyhow::bail!(
            "chunk {} size mismatch: expected {}, got {}",
            expected_hash,
            meta.raw_size,
            raw.len()
        );
    }
    let actual_hash = blake3::hash(&raw).to_hex().to_string();
    if actual_hash != expected_hash {
        anyhow::bail!(
            "chunk hash mismatch: expected {}, got {}",
            expected_hash,
            actual_hash
        );
    }
    Ok(raw)
}

/// Compute full-file BLAKE3 hash by streaming (constant memory).
pub fn hash_file_blake3(path: &Path) -> Result<String> {
    let mut file = File::open(path).with_context(|| format!("open {}", path.display()))?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; 1024 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher.finalize().to_hex().to_string())
}

/// Scan an existing local file with the exact same FastCDC parameters to discover
/// which chunk hashes already exist on disk and at what byte offsets (local delta reuse!).
pub fn scan_local_file_chunks(
    path: &Path,
    wanted_hashes: &HashSet<String>,
) -> Result<HashMap<String, (u64, u32)>> {
    let mut found = HashMap::new();
    if wanted_hashes.is_empty() || !path.exists() {
        return Ok(found);
    }
    let meta = fs::metadata(path)?;
    if meta.len() == 0 {
        return Ok(found);
    }
    let file = File::open(path)?;
    let reader = BufReader::with_capacity(2 * 1024 * 1024, file);
    let chunker = StreamCDC::new(reader, LARGE_CDC_MIN, LARGE_CDC_AVG, LARGE_CDC_MAX);
    for chunk_res in chunker {
        let chunk = chunk_res.context("StreamCDC scan local file")?;
        let hash = blake3::hash(&chunk.data).to_hex().to_string();
        if wanted_hashes.contains(&hash) {
            found
                .entry(hash)
                .or_insert((chunk.offset, chunk.length as u32));
        }
    }
    Ok(found)
}

/// Streaming reader concatenating small files in sorted order while computing each file's BLAKE3.
struct SmallFilePackReader {
    files: Vec<(String, PathBuf, u64)>,
    idx: usize,
    cur_file: Option<File>,
    cur_hasher: blake3::Hasher,
    cur_start: u64,
    total_read: u64,
    /// Completed file spans: (rel_path, global_start, size, blake3)
    spans: Vec<(String, u64, u64, String)>,
}

impl SmallFilePackReader {
    fn new(files: Vec<(String, PathBuf, u64)>) -> Self {
        Self {
            files,
            idx: 0,
            cur_file: None,
            cur_hasher: blake3::Hasher::new(),
            cur_start: 0,
            total_read: 0,
            spans: Vec::new(),
        }
    }
}

impl Read for SmallFilePackReader {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        loop {
            if self.cur_file.is_none() {
                if self.idx >= self.files.len() {
                    return Ok(0);
                }
                let (rel, path, size) = &self.files[self.idx];
                if *size == 0 {
                    let empty_hash = blake3::hash(&[]).to_hex().to_string();
                    self.spans.push((rel.clone(), self.total_read, 0, empty_hash));
                    self.idx += 1;
                    continue;
                }
                self.cur_file = Some(File::open(path)?);
                self.cur_hasher = blake3::Hasher::new();
                self.cur_start = self.total_read;
            }

            let f = self.cur_file.as_mut().unwrap();
            let n = f.read(buf)?;
            if n == 0 {
                let (rel, _, _) = &self.files[self.idx];
                let file_len = self.total_read - self.cur_start;
                let hash = self.cur_hasher.finalize().to_hex().to_string();
                self.spans
                    .push((rel.clone(), self.cur_start, file_len, hash));
                self.cur_file = None;
                self.idx += 1;
                continue;
            }
            self.cur_hasher.update(&buf[..n]);
            self.total_read += n as u64;
            return Ok(n);
        }
    }
}

/// Chunk all files matching `rule` in `game_dir`, building a complete `DepotManifest`.
///
/// - `known_chunk_meta`: chunks already known to exist remotely (skips re-compressing & emitting if present).
/// - `on_new_chunk`: invoked for every chunk whose hash is NOT in `known_chunk_meta` (or not yet emitted).
/// - `on_file_progress`: optional callback `(rel_path, files_done, files_total)`.
pub fn build_depot_manifest<FChunk, FProg>(
    game_dir: &Path,
    rule: &DepotRule,
    build_id: &str,
    created_at: &str,
    known_chunk_meta: &HashMap<String, ChunkMeta>,
    mut on_new_chunk: FChunk,
    mut on_file_progress: FProg,
) -> Result<DepotBuildResult>
where
    FChunk: FnMut(ChunkOutput) -> Result<()>,
    FProg: FnMut(&str, usize, usize),
{
    let all_files = collect_depot_files(game_dir, rule)?;
    let total_files = all_files.len();

    let mut small_files = Vec::new();
    let mut large_files = Vec::new();
    for item in all_files {
        if item.2 < SMALL_FILE_THRESHOLD {
            small_files.push(item);
        } else {
            large_files.push(item);
        }
    }

    let mut chunks_map: BTreeMap<String, ChunkMeta> = BTreeMap::new();
    let mut emitted_hashes: HashSet<String> = HashSet::new();
    let mut file_entries: Vec<FileEntry> = Vec::with_capacity(total_files);
    let mut files_done = 0usize;
    let mut new_chunks_emitted = 0u64;

    // Helper closure to register/emit a chunk
    let mut process_chunk = |raw_data: &[u8]| -> Result<String> {
        let hash = blake3::hash(raw_data).to_hex().to_string();
        if let Some(meta) = chunks_map.get(&hash) {
            let _ = meta;
            return Ok(hash);
        }
        if let Some(existing_meta) = known_chunk_meta.get(&hash) {
            chunks_map.insert(hash.clone(), existing_meta.clone());
            return Ok(hash);
        }
        let (payload, meta) = compress_chunk(raw_data)?;
        chunks_map.insert(hash.clone(), meta.clone());
        if emitted_hashes.insert(hash.clone()) {
            new_chunks_emitted += 1;
            on_new_chunk(ChunkOutput {
                hash: hash.clone(),
                meta,
                payload,
            })?;
        }
        Ok(hash)
    };

    // 1. Process large files (>= 256 KB) with streaming FastCDC
    for (rel, full_path, size) in &large_files {
        on_file_progress(rel, files_done, total_files);
        let file = File::open(full_path).with_context(|| format!("open {}", full_path.display()))?;
        let reader = BufReader::with_capacity(2 * 1024 * 1024, file);
        let mut full_hasher = blake3::Hasher::new();
        let mut slices = Vec::new();

        let chunker = StreamCDC::new(reader, LARGE_CDC_MIN, LARGE_CDC_AVG, LARGE_CDC_MAX);
        for chunk_res in chunker {
            let chunk = chunk_res.with_context(|| format!("chunk {}", rel))?;
            full_hasher.update(&chunk.data);
            let hash = process_chunk(&chunk.data)?;
            slices.push(ChunkSlice {
                hash,
                offset: 0,
                len: chunk.length as u32,
            });
        }

        let file_hash = full_hasher.finalize().to_hex().to_string();
        file_entries.push(FileEntry {
            path: rel.clone(),
            size: *size,
            blake3: file_hash,
            slices,
        });
        files_done += 1;
    }

    // 2. Pack small files (< 256 KB) into solid FastCDC chunks
    if !small_files.is_empty() {
        let mut pack_reader = SmallFilePackReader::new(small_files);
        let mut pack_chunks: Vec<(u64, u64, String)> = Vec::new(); // (start, len, hash)

        {
            let chunker = StreamCDC::new(&mut pack_reader, PACK_CDC_MIN, PACK_CDC_AVG, PACK_CDC_MAX);
            for chunk_res in chunker {
                let chunk = chunk_res.context("chunk small-file pack")?;
                let hash = process_chunk(&chunk.data)?;
                pack_chunks.push((chunk.offset, chunk.length as u64, hash));
            }
        }

        // Map each small file's global span onto overlapping pack chunks
        let mut chunk_cursor = 0usize;
        for (rel, file_start, file_len, file_hash) in pack_reader.spans {
            on_file_progress(&rel, files_done, total_files);
            let mut slices = Vec::new();
            if file_len > 0 {
                let file_end = file_start + file_len;
                while chunk_cursor < pack_chunks.len()
                    && pack_chunks[chunk_cursor].0 + pack_chunks[chunk_cursor].1 <= file_start
                {
                    chunk_cursor += 1;
                }
                let mut i = chunk_cursor;
                while i < pack_chunks.len() && pack_chunks[i].0 < file_end {
                    let (c_start, c_len, ref c_hash) = pack_chunks[i];
                    let c_end = c_start + c_len;
                    let ov_start = file_start.max(c_start);
                    let ov_end = file_end.min(c_end);
                    if ov_end > ov_start {
                        slices.push(ChunkSlice {
                            hash: c_hash.clone(),
                            offset: (ov_start - c_start) as u32,
                            len: (ov_end - ov_start) as u32,
                        });
                    }
                    i += 1;
                }
            }
            file_entries.push(FileEntry {
                path: rel,
                size: file_len,
                blake3: file_hash,
                slices,
            });
            files_done += 1;
        }
    }

    file_entries.sort_by(|a, b| a.path.cmp(&b.path));

    let total_raw_bytes: u64 = file_entries.iter().map(|f| f.size).sum();
    let total_stored_bytes: u64 = chunks_map.values().map(|c| c.stored_size as u64).sum();

    let manifest = DepotManifest {
        schema_version: MANIFEST_SCHEMA_VERSION,
        depot: rule.name.clone(),
        build_id: build_id.to_string(),
        created_at: created_at.to_string(),
        chunks: chunks_map,
        files: file_entries,
    };

    Ok(DepotBuildResult {
        manifest,
        total_raw_bytes,
        total_stored_bytes,
        new_chunks_emitted,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn fastcdc_delta_reuse_and_small_file_packing() {
        let tmp = std::env::temp_dir().join(format!(
            "skyhook_depot_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("scripts")).unwrap();

        // Create a deterministic 12 MB pseudo-random binary file (simulating an .rpak)
        let mut big_data = vec![0u8; 12 * 1024 * 1024];
        let mut state: u64 = 0x9e37_79b9_7f4a_7c15;
        for chunk in big_data.chunks_exact_mut(8) {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            chunk.copy_from_slice(&state.to_le_bytes());
        }
        fs::write(tmp.join("common.rpak"), &big_data).unwrap();

        // Create 40 small script files
        for i in 0..40 {
            let mut f = File::create(tmp.join(format!("scripts/file_{:02}.gnut", i))).unwrap();
            writeln!(f, "global function Test_{}() {{ return {}; }}", i, i * 42).unwrap();
        }

        let rule = DepotRule {
            name: "test".into(),
            include: vec!["**/*".into()],
            exclude: vec![],
        };

        // Build v1
        let mut store_v1: HashMap<String, Vec<u8>> = HashMap::new();
        let res1 = build_depot_manifest(
            &tmp,
            &rule,
            "v1",
            "2026-12-24T00:00:00Z",
            &HashMap::new(),
            |c| {
                store_v1.insert(c.hash, c.payload);
                Ok(())
            },
            |_, _, _| {},
        )
        .unwrap();

        assert_eq!(res1.manifest.files.len(), 41);
        let rpak_v1 = res1
            .manifest
            .files
            .iter()
            .find(|f| f.path == "common.rpak")
            .unwrap();
        assert!(rpak_v1.slices.len() >= 2, "12 MB file should span multiple CDC chunks");

        // Now insert 128 bytes near the middle of common.rpak (shifting all following offsets!)
        let mut big_v2 = Vec::with_capacity(big_data.len() + 128);
        let mid = 5 * 1024 * 1024;
        big_v2.extend_from_slice(&big_data[..mid]);
        big_v2.extend_from_slice(&[0xAB; 128]);
        big_v2.extend_from_slice(&big_data[mid..]);

        let tmp_v2 = std::env::temp_dir().join(format!(
            "skyhook_depot_test_v2_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&tmp_v2);
        fs::create_dir_all(tmp_v2.join("scripts")).unwrap();
        fs::write(tmp_v2.join("common.rpak"), &big_v2).unwrap();
        for i in 0..40 {
            let mut f = File::create(tmp_v2.join(format!("scripts/file_{:02}.gnut", i))).unwrap();
            writeln!(f, "global function Test_{}() {{ return {}; }}", i, i * 42).unwrap();
        }

        // Build v2 knowing v1's chunks
        let known: HashMap<String, ChunkMeta> = res1
            .manifest
            .chunks
            .iter()
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        let res2 = build_depot_manifest(
            &tmp_v2,
            &rule,
            "v2",
            "2026-12-24T00:01:00Z",
            &known,
            |_| Ok(()),
            |_, _, _| {},
        )
        .unwrap();

        let rpak_v2 = res2
            .manifest
            .files
            .iter()
            .find(|f| f.path == "common.rpak")
            .unwrap();
        let wanted: HashSet<String> = rpak_v2.slices.iter().map(|s| s.hash.clone()).collect();

        // Scan v1's local common.rpak on disk — FastCDC must reuse the unchanged chunks despite the 128-byte shift!
        let reused = scan_local_file_chunks(&tmp.join("common.rpak"), &wanted).unwrap();
        assert!(
            !reused.is_empty() && reused.len() < wanted.len(),
            "Expected partial FastCDC delta reuse after mid-file insertion (reused {}/{})",
            reused.len(),
            wanted.len()
        );

        let _ = fs::remove_dir_all(&tmp);
        let _ = fs::remove_dir_all(&tmp_v2);
    }
}
