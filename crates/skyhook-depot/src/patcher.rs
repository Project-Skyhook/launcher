use crate::chunker::{
    decompress_and_verify_chunk, hash_file_blake3, scan_local_file_chunks, SMALL_FILE_THRESHOLD,
};
use crate::manifest::{
    channel_remote_key, chunk_remote_key, decode_manifest_zst, file_mtime_secs,
    load_installed_state, save_installed_state, state_dir, ChannelPointer, ChunkMeta,
    DepotManifest, FileEntry, LocalFileRecord,
};
use anyhow::{anyhow, Context, Result};
use futures_util::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

const DOWNLOAD_CONCURRENCY: usize = 12;
const MAX_CHUNK_RETRIES: usize = 4;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOptions {
    pub cdn_url: String,
    pub channel: String,
    #[serde(default)]
    pub channel_password: String,
    /// If non-empty, only sync these depots (e.g. `["base", "sdk", "scripts"]`).
    /// Empty means sync all required depots in the channel PLUS any optional depots in `enabled_optional_depots`.
    #[serde(default)]
    pub depots: Vec<String>,
    /// Optional depots enabled by the user (e.g. `["hd-textures"]`).
    #[serde(default)]
    pub enabled_optional_depots: Vec<String>,
    /// Force full BLAKE3 verification of every file on disk (ignores mtime cache).
    #[serde(default)]
    pub force_verify: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepotUpdateDetail {
    pub depot: String,
    pub local_build: String,
    pub remote_build: String,
    pub needs_update: bool,
    pub optional: bool,
    pub installed: bool,
    pub total_size: u64,
    pub compressed_size: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub reachable: bool,
    pub error: Option<String>,
    pub channel: String,
    pub local_build: String,
    pub remote_build: String,
    pub release_notes: String,
    pub is_installed: bool,
    pub update_available: bool,
    pub launcher_update_available: bool,
    pub estimated_download_bytes: u64,
    pub depots: Vec<DepotUpdateDetail>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressEvent {
    /// "checking" | "scanning" | "downloading" | "patching" | "verifying" | "done" | "cancelled" | "error"
    pub stage: String,
    pub message: String,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub bytes_per_sec: u64,
    pub files_done: usize,
    pub files_total: usize,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub cancelled: bool,
    pub build_id: String,
    pub files_updated: usize,
    pub files_removed: usize,
    pub chunks_downloaded: usize,
    pub chunks_reused_locally: usize,
    pub bytes_downloaded: u64,
}

pub fn make_http_client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("SkyhookLauncher/0.1")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(120))
        .pool_max_idle_per_host(16)
        .build()?)
}

fn join_url(base: &str, key: &str) -> String {
    format!(
        "{}/{}",
        base.trim_end_matches('/'),
        key.trim_start_matches('/')
    )
}

pub async fn fetch_channel_pointer(
    client: &reqwest::Client,
    cdn_url: &str,
    channel: &str,
    password: Option<&str>,
) -> Result<ChannelPointer> {
    let url = join_url(cdn_url, &channel_remote_key(channel, password));
    let resp = client
        .get(&url)
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send()
        .await
        .with_context(|| format!("GET {}", url))?;
    if !resp.status().is_success() {
        anyhow::bail!("HTTP {} fetching {}", resp.status(), url);
    }
    let bytes = resp.bytes().await?;
    let ptr: ChannelPointer =
        serde_json::from_slice(&bytes).context("parse channel pointer JSON")?;
    Ok(ptr)
}

pub async fn fetch_depot_manifest(
    client: &reqwest::Client,
    cdn_url: &str,
    manifest_path: &str,
    expected_blake3: &str,
) -> Result<DepotManifest> {
    let url = join_url(cdn_url, manifest_path);
    let resp = client
        .get(&url)
        .send()
        .await
        .with_context(|| format!("GET {}", url))?;
    if !resp.status().is_success() {
        anyhow::bail!("HTTP {} fetching {}", resp.status(), url);
    }
    let bytes = resp.bytes().await?;
    if !expected_blake3.is_empty() {
        let actual = blake3::hash(&bytes).to_hex().to_string();
        if actual != expected_blake3 {
            anyhow::bail!(
                "manifest {} hash mismatch: expected {}, got {}",
                manifest_path,
                expected_blake3,
                actual
            );
        }
    }
    decode_manifest_zst(&bytes)
}

async fn download_chunk_with_retries(
    client: &reqwest::Client,
    cdn_url: &str,
    hash: &str,
    meta: &ChunkMeta,
    cancel: &AtomicBool,
) -> Result<Vec<u8>> {
    let url = join_url(cdn_url, &chunk_remote_key(hash));
    let mut last_err = anyhow!("chunk download failed");

    for attempt in 0..MAX_CHUNK_RETRIES {
        if cancel.load(Ordering::Relaxed) {
            anyhow::bail!("cancelled");
        }
        match client.get(&url).send().await {
            Ok(resp) if resp.status().is_success() => match resp.bytes().await {
                Ok(bytes) => {
                    match decompress_and_verify_chunk(&bytes, meta, hash) {
                        Ok(raw) => return Ok(raw),
                        Err(e) => last_err = e,
                    }
                }
                Err(e) => last_err = e.into(),
            },
            Ok(resp) => {
                last_err = anyhow!("HTTP {} for chunk {}", resp.status(), hash);
            }
            Err(e) => {
                last_err = e.into();
            }
        }
        if attempt + 1 < MAX_CHUNK_RETRIES {
            tokio::time::sleep(Duration::from_millis(300 * (1 << attempt))).await;
        }
    }
    Err(last_err)
}

/// Fast update check against `<cdn>/channels/<channel>.json` (or password-derived private key).
pub async fn check_for_updates(
    game_dir: &Path,
    cdn_url: &str,
    channel: &str,
    channel_password: Option<&str>,
    current_launcher_exe: Option<&Path>,
    enabled_optional_depots: &[String],
) -> UpdateCheckResult {
    let is_installed = game_dir.join("r5apex.exe").exists();
    let local_state = load_installed_state(game_dir);

    let client = match make_http_client() {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                reachable: false,
                error: Some(e.to_string()),
                channel: channel.to_string(),
                local_build: local_state.build_id,
                remote_build: String::new(),
                release_notes: String::new(),
                is_installed,
                update_available: false,
                launcher_update_available: false,
                estimated_download_bytes: 0,
                depots: Vec::new(),
            };
        }
    };

    let pointer = match fetch_channel_pointer(&client, cdn_url, channel, channel_password).await {
        Ok(p) => p,
        Err(e) => {
            return UpdateCheckResult {
                reachable: false,
                error: Some(e.to_string()),
                channel: channel.to_string(),
                local_build: local_state.build_id,
                remote_build: String::new(),
                release_notes: String::new(),
                is_installed,
                update_available: false,
                launcher_update_available: false,
                estimated_download_bytes: 0,
                depots: Vec::new(),
            };
        }
    };

    let mut depots = Vec::new();
    let mut update_available = false;
    let mut launcher_update_available = false;
    let mut estimated_download_bytes = 0u64;

    for (name, dref) in &pointer.depots {
        let local_build = local_state
            .depot_builds
            .get(name)
            .cloned()
            .unwrap_or_default();

        if name == "launcher" {
            let mut l_needs = local_build != dref.build_id;
            if l_needs {
                if let Some(exe_path) = current_launcher_exe {
                    if let Ok(manifest) = fetch_depot_manifest(
                        &client,
                        cdn_url,
                        &dref.manifest_path,
                        &dref.manifest_blake3,
                    )
                    .await
                    {
                        if let Some(entry) = manifest.files.first() {
                            if let Ok(cur_hash) = hash_file_blake3(exe_path) {
                                l_needs = cur_hash != entry.blake3;
                            }
                        }
                    }
                }
            }
            launcher_update_available = l_needs;
            depots.push(DepotUpdateDetail {
                depot: name.clone(),
                local_build,
                remote_build: dref.build_id.clone(),
                needs_update: l_needs,
                optional: false,
                installed: true,
                total_size: dref.total_size,
                compressed_size: dref.compressed_size,
                file_count: dref.file_count,
            });
            continue;
        }

        let opt_enabled = enabled_optional_depots.iter().any(|d| d == name);
        let opt_installed = if dref.optional {
            !local_build.is_empty()
                || (name == "hd-textures"
                    && game_dir.join("paks").join("Win64").join("pc_all.opt.starpak").exists())
                || (name == "dedicated" && game_dir.join("r5apex_ds.exe").exists())
        } else {
            is_installed && !local_build.is_empty()
        };

        let needs_update = if dref.optional {
            opt_enabled && local_build != dref.build_id
        } else {
            !is_installed || local_build != dref.build_id
        };

        if needs_update {
            update_available = true;
            estimated_download_bytes = estimated_download_bytes.saturating_add(dref.compressed_size);
        }

        depots.push(DepotUpdateDetail {
            depot: name.clone(),
            local_build,
            remote_build: dref.build_id.clone(),
            needs_update,
            optional: dref.optional,
            installed: opt_installed,
            total_size: dref.total_size,
            compressed_size: dref.compressed_size,
            file_count: dref.file_count,
        });
    }

    UpdateCheckResult {
        reachable: true,
        error: None,
        channel: pointer.channel,
        local_build: local_state.build_id,
        remote_build: pointer.build_id,
        release_notes: pointer.notes,
        is_installed,
        update_available,
        launcher_update_available,
        estimated_download_bytes,
        depots,
    }
}

fn target_path(game_dir: &Path, rel_path: &str) -> PathBuf {
    let mut p = game_dir.to_path_buf();
    for part in rel_path.split('/') {
        if !part.is_empty() && part != "." && part != ".." {
            p.push(part);
        }
    }
    p
}

fn file_matches_fast(
    game_dir: &Path,
    entry: &FileEntry,
    cached: Option<&LocalFileRecord>,
    force_verify: bool,
) -> Result<bool> {
    let full = target_path(game_dir, &entry.path);
    let Ok(meta) = fs::metadata(&full) else {
        return Ok(false);
    };
    if meta.len() != entry.size {
        return Ok(false);
    }
    if !force_verify {
        if let Some(rec) = cached {
            let mtime = file_mtime_secs(&full);
            if rec.size == entry.size && rec.mtime_secs == mtime && rec.blake3 == entry.blake3 {
                return Ok(true);
            }
        }
    }
    let actual = hash_file_blake3(&full)?;
    Ok(actual == entry.blake3)
}

/// Synchronize (install, delta-patch, or verify & repair) all selected game depots.
pub async fn install_or_update<F>(
    game_dir: &Path,
    opts: &SyncOptions,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SyncResult>
where
    F: Fn(ProgressEvent) + Send + Sync + 'static,
{
    fs::create_dir_all(game_dir)?;
    let tmp_chunks_dir = state_dir(game_dir).join("tmp_chunks");
    fs::create_dir_all(&tmp_chunks_dir)?;

    let emit = Arc::new(on_progress);
    emit(ProgressEvent {
        stage: "checking".into(),
        message: format!("Fetching {} channel manifest...", opts.channel),
        bytes_done: 0,
        bytes_total: 0,
        bytes_per_sec: 0,
        files_done: 0,
        files_total: 0,
        percent: 0.0,
    });

    let client = make_http_client()?;
    let pw_opt = if opts.channel_password.trim().is_empty() {
        None
    } else {
        Some(opts.channel_password.as_str())
    };
    let pointer = fetch_channel_pointer(&client, &opts.cdn_url, &opts.channel, pw_opt).await?;
    let mut state = load_installed_state(game_dir);

    let selected_depots: Vec<String> = if opts.depots.is_empty() {
        pointer
            .depots
            .iter()
            .filter(|(k, dref)| {
                k.as_str() != "launcher"
                    && (!dref.optional || opts.enabled_optional_depots.iter().any(|e| e == *k))
            })
            .map(|(k, _)| k.clone())
            .collect()
    } else {
        opts.depots
            .iter()
            .filter(|k| pointer.depots.contains_key(*k))
            .cloned()
            .collect()
    };

    if selected_depots.is_empty() {
        anyhow::bail!("No matching depots found in channel '{}'", opts.channel);
    }

    // Fetch all selected depot manifests
    let mut manifests: Vec<(String, DepotManifest)> = Vec::new();
    for depot_name in &selected_depots {
        if cancel.load(Ordering::Relaxed) {
            return Ok(SyncResult {
                cancelled: true,
                build_id: pointer.build_id,
                files_updated: 0,
                files_removed: 0,
                chunks_downloaded: 0,
                chunks_reused_locally: 0,
                bytes_downloaded: 0,
            });
        }
        let dref = &pointer.depots[depot_name];
        let manifest = fetch_depot_manifest(
            &client,
            &opts.cdn_url,
            &dref.manifest_path,
            &dref.manifest_blake3,
        )
        .await?;
        manifests.push((depot_name.clone(), manifest));
    }

    // Plan which files need install/patch and which local chunks can be reused
    let total_manifest_files: usize = manifests.iter().map(|(_, m)| m.files.len()).sum();
    let mut scanned = 0usize;

    struct FilePlan {
        entry: FileEntry,
        /// Reusable local chunks: chunk_hash -> (local_offset, len)
        local_chunks: HashMap<String, (u64, u32)>,
        /// Chunk hashes that must be fetched from CDN
        missing_chunks: Vec<String>,
    }

    let mut depot_plans: Vec<(String, DepotManifest, Vec<FilePlan>)> = Vec::new();
    let mut all_missing_chunks: BTreeMap<String, ChunkMeta> = BTreeMap::new();
    let mut chunks_reused_locally = 0usize;
    let mut total_files_to_update = 0usize;

    for (depot_name, manifest) in manifests {
        let mut plans = Vec::new();
        for entry in &manifest.files {
            if cancel.load(Ordering::Relaxed) {
                return Ok(SyncResult {
                    cancelled: true,
                    build_id: pointer.build_id,
                    files_updated: 0,
                    files_removed: 0,
                    chunks_downloaded: 0,
                    chunks_reused_locally,
                    bytes_downloaded: 0,
                });
            }
            scanned += 1;
            if scanned % 40 == 0 || scanned == total_manifest_files {
                let pct = if total_manifest_files > 0 {
                    (scanned as f64 / total_manifest_files as f64) * 100.0
                } else {
                    0.0
                };
                emit(ProgressEvent {
                    stage: if opts.force_verify {
                        "verifying".into()
                    } else {
                        "scanning".into()
                    },
                    message: format!("Scanning {} ({}/{})", depot_name, scanned, total_manifest_files),
                    bytes_done: 0,
                    bytes_total: 0,
                    bytes_per_sec: 0,
                    files_done: scanned,
                    files_total: total_manifest_files,
                    percent: pct,
                });
            }

            let cached = state.files.get(&entry.path);
            let up_to_date = file_matches_fast(game_dir, entry, cached, opts.force_verify)?;
            if up_to_date {
                let full = target_path(game_dir, &entry.path);
                state.files.insert(
                    entry.path.clone(),
                    LocalFileRecord {
                        size: entry.size,
                        mtime_secs: file_mtime_secs(&full),
                        blake3: entry.blake3.clone(),
                    },
                );
                continue;
            }

            // Local FastCDC delta reuse for modified large files!
            let full = target_path(game_dir, &entry.path);
            let wanted_hashes: HashSet<String> = entry.slices.iter().map(|s| s.hash.clone()).collect();
            let local_chunks = if entry.size >= SMALL_FILE_THRESHOLD && full.exists() {
                scan_local_file_chunks(&full, &wanted_hashes).unwrap_or_default()
            } else {
                HashMap::new()
            };

            let mut missing = Vec::new();
            for s in &entry.slices {
                if local_chunks.contains_key(&s.hash) {
                    chunks_reused_locally += 1;
                } else {
                    if !missing.contains(&s.hash) {
                        missing.push(s.hash.clone());
                    }
                    if let Some(meta) = manifest.chunks.get(&s.hash) {
                        all_missing_chunks.insert(s.hash.clone(), meta.clone());
                    }
                }
            }

            total_files_to_update += 1;
            plans.push(FilePlan {
                entry: entry.clone(),
                local_chunks,
                missing_chunks: missing,
            });
        }
        depot_plans.push((depot_name, manifest, plans));
    }

    let total_download_bytes: u64 = all_missing_chunks
        .values()
        .map(|m| m.stored_size as u64)
        .sum();

    let downloaded_bytes = Arc::new(AtomicU64::new(0));
    let downloaded_chunks = Arc::new(AtomicU64::new(0));
    let start_time = Instant::now();
    let mut files_updated = 0usize;
    let mut files_removed = 0usize;

    // Process each depot: download needed chunks in bounded batches and assemble files immediately
    // (keeps peak extra disk space tiny instead of caching 30 GB at once!)
    for (depot_name, manifest, plans) in depot_plans {
        // Split small-file plans (share solid pack chunks) vs large-file plans (stream 1 file at a time)
        let (small_plans, large_plans): (Vec<FilePlan>, Vec<FilePlan>) = plans
            .into_iter()
            .partition(|p| p.entry.size < SMALL_FILE_THRESHOLD);

        // A) Small files: fetch their unique pack chunks concurrently, extract all small files, clean up
        if !small_plans.is_empty() {
            let mut needed_pack_chunks: BTreeMap<String, ChunkMeta> = BTreeMap::new();
            for p in &small_plans {
                for h in &p.missing_chunks {
                    if let Some(meta) = manifest.chunks.get(h) {
                        needed_pack_chunks.insert(h.clone(), meta.clone());
                    }
                }
            }

            let pack_vec: Vec<(String, ChunkMeta)> = needed_pack_chunks.into_iter().collect();
            let dl_results: Vec<Result<(String, Vec<u8>)>> = stream::iter(pack_vec)
                .map(|(hash, meta)| {
                    let client = client.clone();
                    let cdn = opts.cdn_url.clone();
                    let cancel = cancel.clone();
                    let dl_bytes = downloaded_bytes.clone();
                    let dl_chunks = downloaded_chunks.clone();
                    let emit = emit.clone();
                    let depot_label = depot_name.clone();
                    async move {
                        let raw =
                            download_chunk_with_retries(&client, &cdn, &hash, &meta, &cancel)
                                .await?;
                        let done_b = dl_bytes.fetch_add(meta.stored_size as u64, Ordering::Relaxed)
                            + meta.stored_size as u64;
                        dl_chunks.fetch_add(1, Ordering::Relaxed);
                        let elapsed = start_time.elapsed().as_secs_f64().max(0.1);
                        let bps = (done_b as f64 / elapsed) as u64;
                        let pct = if total_download_bytes > 0 {
                            (done_b as f64 / total_download_bytes as f64 * 100.0).min(100.0)
                        } else {
                            100.0
                        };
                        emit(ProgressEvent {
                            stage: "downloading".into(),
                            message: format!("Downloading {} bundle...", depot_label),
                            bytes_done: done_b,
                            bytes_total: total_download_bytes,
                            bytes_per_sec: bps,
                            files_done: files_updated,
                            files_total: total_files_to_update,
                            percent: pct,
                        });
                        Ok((hash, raw))
                    }
                })
                .buffer_unordered(DOWNLOAD_CONCURRENCY)
                .collect()
                .await;

            if cancel.load(Ordering::Relaxed) {
                return Ok(SyncResult {
                    cancelled: true,
                    build_id: pointer.build_id,
                    files_updated,
                    files_removed,
                    chunks_downloaded: downloaded_chunks.load(Ordering::Relaxed) as usize,
                    chunks_reused_locally,
                    bytes_downloaded: downloaded_bytes.load(Ordering::Relaxed),
                });
            }

            let mut chunk_store: HashMap<String, Vec<u8>> = HashMap::new();
            for r in dl_results {
                let (h, data) = r?;
                chunk_store.insert(h, data);
            }

            for plan in small_plans {
                let dest = target_path(game_dir, &plan.entry.path);
                if let Some(parent) = dest.parent() {
                    fs::create_dir_all(parent)?;
                }
                let tmp = dest.with_extension("skyhook_tmp");
                let mut out = File::create(&tmp)?;
                let mut hasher = blake3::Hasher::new();
                for slice in &plan.entry.slices {
                    let chunk_data = chunk_store
                        .get(&slice.hash)
                        .ok_or_else(|| anyhow!("missing pack chunk {}", slice.hash))?;
                    let start = slice.offset as usize;
                    let end = start + slice.len as usize;
                    let bytes = &chunk_data[start..end];
                    out.write_all(bytes)?;
                    hasher.update(bytes);
                }
                out.flush()?;
                drop(out);

                let actual_hash = hasher.finalize().to_hex().to_string();
                if actual_hash != plan.entry.blake3 {
                    let _ = fs::remove_file(&tmp);
                    anyhow::bail!(
                        "verification failed for {}: expected {}, got {}",
                        plan.entry.path,
                        plan.entry.blake3,
                        actual_hash
                    );
                }
                fs::rename(&tmp, &dest)?;
                state.files.insert(
                    plan.entry.path.clone(),
                    LocalFileRecord {
                        size: plan.entry.size,
                        mtime_secs: file_mtime_secs(&dest),
                        blake3: plan.entry.blake3.clone(),
                    },
                );
                files_updated += 1;
            }
        }

        // B) Large files: download missing chunks per file (concurrently) + splice with local reused chunks!
        let mut large_chunk_refs: HashMap<String, usize> = HashMap::new();
        for p in &large_plans {
            for h in &p.missing_chunks {
                *large_chunk_refs.entry(h.clone()).or_insert(0) += 1;
            }
        }

        for plan in large_plans {
            if cancel.load(Ordering::Relaxed) {
                return Ok(SyncResult {
                    cancelled: true,
                    build_id: pointer.build_id,
                    files_updated,
                    files_removed,
                    chunks_downloaded: downloaded_chunks.load(Ordering::Relaxed) as usize,
                    chunks_reused_locally,
                    bytes_downloaded: downloaded_bytes.load(Ordering::Relaxed),
                });
            }

            // Download missing chunks for this file concurrently to tmp_chunks_dir (resumable!)
            let missing_items: Vec<(String, ChunkMeta)> = plan
                .missing_chunks
                .iter()
                .filter_map(|h| manifest.chunks.get(h).map(|m| (h.clone(), m.clone())))
                .collect();

            let file_label = plan.entry.path.clone();
            let dl_res: Vec<Result<()>> = stream::iter(missing_items)
                .map(|(hash, meta)| {
                    let client = client.clone();
                    let cdn = opts.cdn_url.clone();
                    let cancel = cancel.clone();
                    let tmp_dir = tmp_chunks_dir.clone();
                    let dl_bytes = downloaded_bytes.clone();
                    let dl_chunks = downloaded_chunks.clone();
                    let emit = emit.clone();
                    let file_label = file_label.clone();
                    async move {
                        let cached_chunk = tmp_dir.join(&hash);
                        if cached_chunk.exists() {
                            if let Ok(raw) = fs::read(&cached_chunk) {
                                if blake3::hash(&raw).to_hex().as_str() == hash.as_str() {
                                    dl_bytes.fetch_add(meta.stored_size as u64, Ordering::Relaxed);
                                    return Ok(());
                                }
                            }
                        }

                        let raw =
                            download_chunk_with_retries(&client, &cdn, &hash, &meta, &cancel)
                                .await?;
                        let tmp_c = tmp_dir.join(format!("{}.part", hash));
                        fs::write(&tmp_c, &raw)?;
                        fs::rename(&tmp_c, &cached_chunk)?;

                        let done_b = dl_bytes.fetch_add(meta.stored_size as u64, Ordering::Relaxed)
                            + meta.stored_size as u64;
                        dl_chunks.fetch_add(1, Ordering::Relaxed);
                        let elapsed = start_time.elapsed().as_secs_f64().max(0.1);
                        let bps = (done_b as f64 / elapsed) as u64;
                        let pct = if total_download_bytes > 0 {
                            (done_b as f64 / total_download_bytes as f64 * 100.0).min(100.0)
                        } else {
                            100.0
                        };
                        emit(ProgressEvent {
                            stage: "downloading".into(),
                            message: format!("Downloading {}", file_label),
                            bytes_done: done_b,
                            bytes_total: total_download_bytes,
                            bytes_per_sec: bps,
                            files_done: files_updated,
                            files_total: total_files_to_update,
                            percent: pct,
                        });
                        Ok(())
                    }
                })
                .buffer_unordered(DOWNLOAD_CONCURRENCY)
                .collect()
                .await;

            for r in dl_res {
                r?;
            }

            // Assemble the patched file atomically
            let dest = target_path(game_dir, &plan.entry.path);
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            let tmp_file = dest.with_extension("skyhook_tmp");
            let mut old_file = if !plan.local_chunks.is_empty() && dest.exists() {
                Some(File::open(&dest)?)
            } else {
                None
            };

            let mut out = File::create(&tmp_file)?;
            let mut hasher = blake3::Hasher::new();

            for slice in &plan.entry.slices {
                if let Some(&(local_off, local_len)) = plan.local_chunks.get(&slice.hash) {
                    let src = old_file
                        .as_mut()
                        .ok_or_else(|| anyhow!("local source missing during patch"))?;
                    src.seek(SeekFrom::Start(local_off + slice.offset as u64))?;
                    let mut buf = vec![0u8; slice.len.min(local_len) as usize];
                    src.read_exact(&mut buf)?;
                    out.write_all(&buf)?;
                    hasher.update(&buf);
                } else {
                    let chunk_path = tmp_chunks_dir.join(&slice.hash);
                    let raw = fs::read(&chunk_path)
                        .with_context(|| format!("read temp chunk {}", slice.hash))?;
                    let start = slice.offset as usize;
                    let end = start + slice.len as usize;
                    let bytes = &raw[start..end];
                    out.write_all(bytes)?;
                    hasher.update(bytes);
                }
            }
            out.flush()?;
            drop(out);
            drop(old_file);

            let actual_hash = hasher.finalize().to_hex().to_string();
            if actual_hash != plan.entry.blake3 {
                let _ = fs::remove_file(&tmp_file);
                anyhow::bail!(
                    "patched file {} failed BLAKE3 check (expected {}, got {})",
                    plan.entry.path,
                    plan.entry.blake3,
                    actual_hash
                );
            }

            fs::rename(&tmp_file, &dest)?;

            // Clean up temp chunks once no remaining large file in this depot needs them
            for h in &plan.missing_chunks {
                if let Some(rem) = large_chunk_refs.get_mut(h) {
                    *rem = rem.saturating_sub(1);
                    if *rem == 0 {
                        let _ = fs::remove_file(tmp_chunks_dir.join(h));
                    }
                }
            }

            state.files.insert(
                plan.entry.path.clone(),
                LocalFileRecord {
                    size: plan.entry.size,
                    mtime_secs: file_mtime_secs(&dest),
                    blake3: plan.entry.blake3.clone(),
                },
            );
            files_updated += 1;
        }

        // Remove obsolete files previously owned by this depot (never touches user files)
        let new_file_set: HashSet<String> = manifest.files.iter().map(|f| f.path.clone()).collect();
        if let Some(prev_files) = state.depot_files.get(&depot_name) {
            for old_rel in prev_files {
                if !new_file_set.contains(old_rel) {
                    let old_path = target_path(game_dir, old_rel);
                    if old_path.exists() {
                        let _ = fs::remove_file(&old_path);
                        files_removed += 1;
                    }
                    state.files.remove(old_rel);
                }
            }
        }

        state
            .depot_builds
            .insert(depot_name.clone(), manifest.build_id.clone());
        state.depot_files.insert(
            depot_name.clone(),
            manifest.files.iter().map(|f| f.path.clone()).collect(),
        );
    }

    state.channel = pointer.channel.clone();
    state.build_id = pointer.build_id.clone();
    save_installed_state(game_dir, &state)?;

    // Best-effort cleanup of empty tmp_chunks folder
    let _ = fs::remove_dir(&tmp_chunks_dir);

    emit(ProgressEvent {
        stage: "done".into(),
        message: if files_updated == 0 && files_removed == 0 {
            "All files verified — up to date!".into()
        } else {
            format!(
                "Updated {} files ({} chunks downloaded, {} reused locally)",
                files_updated,
                downloaded_chunks.load(Ordering::Relaxed),
                chunks_reused_locally
            )
        },
        bytes_done: total_download_bytes,
        bytes_total: total_download_bytes,
        bytes_per_sec: 0,
        files_done: total_files_to_update,
        files_total: total_files_to_update,
        percent: 100.0,
    });

    Ok(SyncResult {
        cancelled: false,
        build_id: pointer.build_id,
        files_updated,
        files_removed,
        chunks_downloaded: downloaded_chunks.load(Ordering::Relaxed) as usize,
        chunks_reused_locally,
        bytes_downloaded: downloaded_bytes.load(Ordering::Relaxed),
    })
}

/// Convenience wrapper for full BLAKE3 Verify & Repair.
pub async fn verify_and_repair<F>(
    game_dir: &Path,
    cdn_url: &str,
    channel: &str,
    channel_password: &str,
    enabled_optional_depots: Vec<String>,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SyncResult>
where
    F: Fn(ProgressEvent) + Send + Sync + 'static,
{
    let opts = SyncOptions {
        cdn_url: cdn_url.to_string(),
        channel: channel.to_string(),
        channel_password: channel_password.to_string(),
        depots: Vec::new(),
        enabled_optional_depots,
        force_verify: true,
    };
    install_or_update(game_dir, &opts, cancel, on_progress).await
}

/// Remove all files owned by an optional depot (e.g. `hd-textures`) to reclaim disk space.
pub fn uninstall_optional_depot(game_dir: &Path, depot_name: &str) -> Result<usize> {
    let mut state = load_installed_state(game_dir);
    let mut removed = 0usize;

    if let Some(files) = state.depot_files.remove(depot_name) {
        for rel in files {
            let p = target_path(game_dir, &rel);
            if p.exists() && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
            state.files.remove(&rel);
        }
    }

    // Fallback cleanup if `hd-textures` was downloaded manually before state.json tracked it
    if depot_name == "hd-textures" {
        let paks_dir = game_dir.join("paks").join("Win64");
        if let Ok(entries) = fs::read_dir(&paks_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                    let lower = name.to_ascii_lowercase();
                    if lower.ends_with(".opt.starpak") && lower != "pc_fs.opt.starpak" {
                        if fs::remove_file(&p).is_ok() {
                            removed += 1;
                        }
                    }
                }
            }
        }
    }

    if depot_name == "dedicated" {
        for f in ["r5apex_ds.exe", "dedicated.dll"] {
            let p = game_dir.join(f);
            if p.exists() && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
        let srv_paks = game_dir.join("paks").join("Win64_server");
        if srv_paks.exists() {
            if let Ok(entries) = fs::read_dir(&srv_paks) {
                for entry in entries.flatten() {
                    if fs::remove_file(entry.path()).is_ok() {
                        removed += 1;
                    }
                }
            }
            let _ = fs::remove_dir(&srv_paks);
        }
    }

    state.depot_builds.remove(depot_name);
    save_installed_state(game_dir, &state)?;
    Ok(removed)
}

/// Download & verify the latest `launcher.exe` from the `"launcher"` depot to `dest_new_path`.
pub async fn download_launcher_update(
    cdn_url: &str,
    channel: &str,
    channel_password: Option<&str>,
    dest_new_path: &Path,
) -> Result<Option<String>> {
    let client = make_http_client()?;
    let pointer = fetch_channel_pointer(&client, cdn_url, channel, channel_password).await?;
    let Some(dref) = pointer.depots.get("launcher") else {
        return Ok(None);
    };
    let manifest =
        fetch_depot_manifest(&client, cdn_url, &dref.manifest_path, &dref.manifest_blake3).await?;
    let Some(entry) = manifest.files.first() else {
        return Ok(None);
    };

    let cancel = AtomicBool::new(false);
    let mut out = File::create(dest_new_path)?;
    let mut hasher = blake3::Hasher::new();

    for slice in &entry.slices {
        let meta = manifest
            .chunks
            .get(&slice.hash)
            .ok_or_else(|| anyhow!("missing launcher chunk meta {}", slice.hash))?;
        let raw = download_chunk_with_retries(&client, cdn_url, &slice.hash, meta, &cancel).await?;
        let start = slice.offset as usize;
        let end = start + slice.len as usize;
        out.write_all(&raw[start..end])?;
        hasher.update(&raw[start..end]);
    }
    out.flush()?;
    drop(out);

    let actual = hasher.finalize().to_hex().to_string();
    if actual != entry.blake3 {
        let _ = fs::remove_file(dest_new_path);
        anyhow::bail!("launcher.exe update failed BLAKE3 check");
    }

    Ok(Some(dref.build_id.clone()))
}
