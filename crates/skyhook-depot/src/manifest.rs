use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

pub const MANIFEST_SCHEMA_VERSION: u32 = 1;
pub const DEFAULT_CDN_URL: &str = "https://skyhook.zeex64.com";

/// Pointer stored at `<cdn>/channels/<channel>.json` (uncached).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelPointer {
    pub schema_version: u32,
    pub channel: String,
    pub build_id: String,
    pub updated_at: String,
    #[serde(default)]
    pub notes: String,
    pub depots: BTreeMap<String, DepotRef>,
}

/// Reference to a single immutable depot manifest.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepotRef {
    pub build_id: String,
    pub manifest_path: String,
    pub manifest_blake3: String,
    pub total_size: u64,
    pub compressed_size: u64,
    pub file_count: u64,
    pub chunk_count: u64,
    #[serde(default)]
    pub optional: bool,
}

/// Immutable per-depot manifest stored at `<cdn>/manifests/<depot>-<build_id>.json.zst`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepotManifest {
    pub schema_version: u32,
    pub depot: String,
    pub build_id: String,
    pub created_at: String,
    pub chunks: BTreeMap<String, ChunkMeta>,
    pub files: Vec<FileEntry>,
}

/// Metadata for one content-addressed chunk in R2 (`chunks/<prefix>/<hash>`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkMeta {
    pub raw_size: u32,
    pub stored_size: u32,
    pub compressed: bool,
}

/// File entry in a depot manifest.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    /// Forward-slash relative path inside the game directory.
    pub path: String,
    pub size: u64,
    pub blake3: String,
    pub slices: Vec<ChunkSlice>,
}

/// A slice referencing bytes inside a content-addressed chunk.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkSlice {
    pub hash: String,
    pub offset: u32,
    pub len: u32,
}

/// Local installed state stored at `<game_dir>/.skyhook/state.json`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledState {
    pub channel: String,
    pub build_id: String,
    /// Installed build_id per depot name.
    #[serde(default)]
    pub depot_builds: BTreeMap<String, String>,
    /// Files owned by each depot (so removed files can be cleaned safely without touching user data).
    #[serde(default)]
    pub depot_files: BTreeMap<String, Vec<String>>,
    /// Fast stat cache for previously verified files (`rel_path -> LocalFileRecord`).
    #[serde(default)]
    pub files: BTreeMap<String, LocalFileRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFileRecord {
    pub size: u64,
    pub mtime_secs: u64,
    pub blake3: String,
}

pub fn chunk_remote_key(hash: &str) -> String {
    let prefix = if hash.len() >= 2 { &hash[..2] } else { "00" };
    format!("chunks/{}/{}", prefix, hash)
}

pub fn channel_remote_key(channel: &str, password: Option<&str>) -> String {
    let ch = channel.trim();
    match password.map(str::trim).filter(|p| !p.is_empty()) {
        Some(pw) => {
            let input = format!("skyhook-channel:{}:{}", ch, pw);
            let hash = blake3::hash(input.as_bytes()).to_hex().to_string();
            format!("channels/p-{}.json", hash)
        }
        None => format!("channels/{}.json", ch),
    }
}

pub fn manifest_remote_key(depot: &str, build_id: &str) -> String {
    format!("manifests/{}-{}.json.zst", depot, build_id)
}

pub fn state_dir(game_dir: &Path) -> PathBuf {
    game_dir.join(".skyhook")
}

pub fn state_file_path(game_dir: &Path) -> PathBuf {
    state_dir(game_dir).join("state.json")
}

pub fn load_installed_state(game_dir: &Path) -> InstalledState {
    let p = state_file_path(game_dir);
    fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_installed_state(game_dir: &Path, state: &InstalledState) -> Result<()> {
    let dir = state_dir(game_dir);
    fs::create_dir_all(&dir)?;
    let tmp = dir.join("state.json.tmp");
    let final_path = state_file_path(game_dir);
    let json = serde_json::to_string_pretty(state)?;
    fs::write(&tmp, json)?;
    fs::rename(&tmp, &final_path)?;
    Ok(())
}

pub fn encode_manifest_zst(manifest: &DepotManifest) -> Result<(Vec<u8>, String)> {
    let raw = serde_json::to_vec(manifest)?;
    let compressed = zstd::bulk::compress(&raw, 6).context("zstd compress manifest")?;
    let hash = blake3::hash(&compressed).to_hex().to_string();
    Ok((compressed, hash))
}

pub fn decode_manifest_zst(bytes: &[u8]) -> Result<DepotManifest> {
    let raw = zstd::stream::decode_all(bytes).context("zstd decompress manifest")?;
    let manifest: DepotManifest = serde_json::from_slice(&raw).context("parse depot manifest")?;
    Ok(manifest)
}

pub fn file_mtime_secs(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
