pub mod chunker;
pub mod manifest;
pub mod patcher;

pub use chunker::{
    build_depot_manifest, collect_depot_files, hash_file_blake3, scan_local_file_chunks,
    ChunkOutput, DepotBuildResult, DepotRule,
};
pub use manifest::{
    chunk_remote_key, ChannelPointer, ChunkMeta, ChunkSlice, DepotManifest, DepotRef, FileEntry,
    InstalledState, LocalFileRecord, DEFAULT_CDN_URL, MANIFEST_SCHEMA_VERSION,
};
pub use patcher::{
    check_for_updates, install_or_update, verify_and_repair, DepotUpdateDetail, ProgressEvent,
    SyncOptions, SyncResult, UpdateCheckResult,
};
