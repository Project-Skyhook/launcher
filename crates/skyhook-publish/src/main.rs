mod r2;

use anyhow::{Context, Result};
use chrono::Utc;
use clap::{Parser, Subcommand};
use r2::R2Client;
use serde::Deserialize;
use skyhook_depot::manifest::{
    channel_remote_key, chunk_remote_key, decode_manifest_zst, encode_manifest_zst,
    manifest_remote_key, ChannelPointer, ChunkMeta, DepotRef, MANIFEST_SCHEMA_VERSION,
};
use skyhook_depot::{build_depot_manifest, ChunkOutput, DepotRule};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{mpsc, Semaphore};

const CACHE_IMMUTABLE: &str = "public, max-age=31536000, immutable";
const CACHE_NOCACHE: &str = "no-cache, no-store, must-revalidate";

#[derive(Debug, Deserialize)]
struct PublishConfig {
    endpoint: String,
    bucket: String,
    public_url: String,
    game_dir: String,
    #[serde(default)]
    depots: Vec<DepotRule>,
}

#[derive(Parser)]
#[command(
    name = "skyhook-publish",
    about = "SteamPipe-style FastCDC depot publisher for Project Skyhook on Cloudflare R2"
)]
struct Cli {
    /// Path to skyhook-publish.toml
    #[arg(short, long, default_value = "skyhook-publish.toml")]
    config: PathBuf,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Chunk, deduplicate, and publish one or more depots to a channel
    Push {
        /// Comma-separated depot names (e.g. "sdk,scripts") or use --all
        #[arg(long)]
        depots: Option<String>,

        /// Publish all configured depots
        #[arg(long)]
        all: bool,

        /// Target channel (e.g. live, beta)
        #[arg(long, default_value = "live")]
        channel: String,

        /// Optional custom build ID (defaults to UTC timestamp YYYYMMDD-HHMMSS)
        #[arg(long)]
        build: Option<String>,

        /// Optional release notes shown in launcher
        #[arg(long, default_value = "")]
        notes: String,

        /// Override game directory from config
        #[arg(long)]
        game_dir: Option<PathBuf>,

        /// Scan & chunk locally without uploading anything to R2
        #[arg(long)]
        dry_run: bool,

        /// Concurrent chunk uploads
        #[arg(long, default_value_t = 16)]
        concurrency: usize,
    },

    /// Instantly promote a channel (e.g. beta -> live) with zero re-uploading
    Promote {
        #[arg(long, default_value = "beta")]
        from: String,

        #[arg(long, default_value = "live")]
        to: String,

        #[arg(long)]
        notes: Option<String>,
    },

    /// Instantly roll back a depot on a channel to a previous build ID
    Rollback {
        #[arg(long, default_value = "live")]
        channel: String,

        #[arg(long)]
        depot: String,

        #[arg(long)]
        build: String,
    },

    /// Show current builds on a channel
    Status {
        #[arg(long, default_value = "live")]
        channel: String,
    },

    /// List available immutable manifest builds stored in R2 for a depot
    ListBuilds {
        #[arg(long)]
        depot: String,
    },
}

fn fmt_bytes(b: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = 1024.0 * 1024.0;
    const GB: f64 = 1024.0 * 1024.0 * 1024.0;
    let bf = b as f64;
    if bf >= GB {
        format!("{:.2} GB", bf / GB)
    } else if bf >= MB {
        format!("{:.2} MB", bf / MB)
    } else if bf >= KB {
        format!("{:.1} KB", bf / KB)
    } else {
        format!("{} B", b)
    }
}

fn load_config(path: &Path) -> Result<PublishConfig> {
    let resolved = if path.exists() {
        path.to_path_buf()
    } else if let Ok(exe) = std::env::current_exe() {
        let beside = exe
            .parent()
            .unwrap_or(Path::new("."))
            .join("skyhook-publish.toml");
        if beside.exists() {
            beside
        } else {
            path.to_path_buf()
        }
    } else {
        path.to_path_buf()
    };

    let raw = fs::read_to_string(&resolved)
        .with_context(|| format!("failed to read config {}", resolved.display()))?;
    let cfg: PublishConfig = toml::from_str(&raw)?;
    Ok(cfg)
}

fn make_r2(cfg: &PublishConfig) -> Result<R2Client> {
    let _ = dotenvy::dotenv();
    let access_key = std::env::var("R2_ACCESS_KEY_ID")
        .context("Missing R2_ACCESS_KEY_ID env var (set in .env or environment)")?;
    let secret_key = std::env::var("R2_SECRET_ACCESS_KEY")
        .context("Missing R2_SECRET_ACCESS_KEY env var (set in .env or environment)")?;
    R2Client::new(&cfg.endpoint, &cfg.bucket, &access_key, &secret_key)
}

fn local_meta_cache_path(game_dir: &Path) -> PathBuf {
    game_dir.join(".skyhook").join("publish_chunk_cache.json")
}

fn load_local_chunk_cache(game_dir: &Path) -> HashMap<String, ChunkMeta> {
    fs::read_to_string(local_meta_cache_path(game_dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_local_chunk_cache(game_dir: &Path, cache: &HashMap<String, ChunkMeta>) {
    let p = local_meta_cache_path(game_dir);
    if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(cache) {
        let _ = fs::write(p, json);
    }
}

async fn load_existing_channel(r2: &R2Client, channel: &str) -> Result<Option<ChannelPointer>> {
    let key = channel_remote_key(channel);
    let Some(bytes) = r2.get_object(&key).await? else {
        return Ok(None);
    };
    let ptr: ChannelPointer = serde_json::from_slice(&bytes)?;
    Ok(Some(ptr))
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    let cfg = load_config(&cli.config)?;

    match cli.command {
        Commands::Push {
            depots,
            all,
            channel,
            build,
            notes,
            game_dir,
            dry_run,
            concurrency,
        } => {
            let root = game_dir.unwrap_or_else(|| PathBuf::from(&cfg.game_dir));
            let build_id = build.unwrap_or_else(|| Utc::now().format("%Y%m%d-%H%M%S").to_string());
            let created_at = Utc::now().to_rfc3339();

            let selected_rules: Vec<DepotRule> = if all {
                cfg.depots.clone()
            } else if let Some(list) = depots {
                let names: HashSet<String> = list
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                cfg.depots
                    .iter()
                    .filter(|d| names.contains(&d.name))
                    .cloned()
                    .collect()
            } else {
                anyhow::bail!("Specify --depots <name1,name2> or --all");
            };

            if selected_rules.is_empty() {
                anyhow::bail!("No matching depots found in skyhook-publish.toml");
            }

            println!(
                "Skyhook Publisher · build {} · channel '{}' · {}",
                build_id,
                channel,
                if dry_run { "DRY RUN" } else { &cfg.public_url }
            );
            println!("Source: {}", root.display());

            let r2 = if dry_run {
                None
            } else {
                Some(make_r2(&cfg)?)
            };

            // Seed known chunk metadata from local cache + existing remote channel manifests
            let mut known_chunk_meta = load_local_chunk_cache(&root);
            let mut remote_chunk_hashes: HashSet<String> = HashSet::new();
            let mut existing_channel = None;

            if let Some(ref client) = r2 {
                println!("Listing existing chunks in R2 bucket '{}'...", cfg.bucket);
                let keys = client.list_keys("chunks/").await?;
                for k in keys {
                    if let Some(hash) = k.rsplit('/').next() {
                        if hash.len() == 64 {
                            remote_chunk_hashes.insert(hash.to_string());
                        }
                    }
                }
                println!("  -> {} chunks already in R2", remote_chunk_hashes.len());

                if let Ok(Some(ch)) = load_existing_channel(client, &channel).await {
                    for (dname, dref) in &ch.depots {
                        if let Ok(Some(mbytes)) = client.get_object(&dref.manifest_path).await {
                            if let Ok(m) = decode_manifest_zst(&mbytes) {
                                for (h, meta) in m.chunks {
                                    known_chunk_meta.insert(h, meta);
                                }
                            }
                        }
                        let _ = dname;
                    }
                    existing_channel = Some(ch);
                }

                // Only treat a chunk as known-skip if it ACTUALLY exists in R2 right now!
                known_chunk_meta.retain(|h, _| remote_chunk_hashes.contains(h));
            } else {
                known_chunk_meta.clear();
            }

            let mut updated_depots: BTreeMap<String, DepotRef> = existing_channel
                .map(|c| c.depots)
                .unwrap_or_default();

            for rule in &selected_rules {
                let t0 = Instant::now();
                println!("\n=== Depot: {} ===", rule.name);

                let uploaded_chunks = Arc::new(AtomicU64::new(0));
                let uploaded_bytes = Arc::new(AtomicU64::new(0));
                let reused_chunks = Arc::new(AtomicU64::new(0));

                // Spawn bounded async uploader pipeline so RAM stays flat even on 30 GB base depot
                let (tx, mut rx) = mpsc::channel::<ChunkOutput>(concurrency * 2);
                let uploader_handle = if let Some(client) = r2.clone() {
                    let remote_set = remote_chunk_hashes.clone();
                    let up_c = uploaded_chunks.clone();
                    let up_b = uploaded_bytes.clone();
                    let re_c = reused_chunks.clone();
                    let depot_label = rule.name.clone();
                    Some(tokio::spawn(async move {
                        let sem = Arc::new(Semaphore::new(concurrency));
                        let mut join_set = tokio::task::JoinSet::new();
                        let start = Instant::now();

                        while let Some(chunk) = rx.recv().await {
                            if remote_set.contains(&chunk.hash) {
                                re_c.fetch_add(1, Ordering::Relaxed);
                                continue;
                            }
                            let permit = sem.clone().acquire_owned().await?;
                            let c = client.clone();
                            let up_c = up_c.clone();
                            let up_b = up_b.clone();
                            let depot_label = depot_label.clone();
                            join_set.spawn(async move {
                                let _permit = permit;
                                let key = chunk_remote_key(&chunk.hash);
                                let sz = chunk.payload.len() as u64;
                                c.put_object(
                                    &key,
                                    chunk.payload,
                                    "application/octet-stream",
                                    CACHE_IMMUTABLE,
                                )
                                .await?;
                                let cnt = up_c.fetch_add(1, Ordering::Relaxed) + 1;
                                let tot = up_b.fetch_add(sz, Ordering::Relaxed) + sz;
                                if cnt % 25 == 0 {
                                    let secs = start.elapsed().as_secs_f64().max(0.1);
                                    println!(
                                        "  [{}] uploaded {} chunks ({}) · {}/s",
                                        depot_label,
                                        cnt,
                                        fmt_bytes(tot),
                                        fmt_bytes((tot as f64 / secs) as u64)
                                    );
                                }
                                Ok::<String, anyhow::Error>(chunk.hash)
                            });
                        }

                        let mut newly_uploaded = Vec::new();
                        while let Some(res) = join_set.join_next().await {
                            newly_uploaded.push(res??);
                        }
                        Ok::<Vec<String>, anyhow::Error>(newly_uploaded)
                    }))
                } else {
                    // Dry-run drains channel without uploading
                    Some(tokio::spawn(async move {
                        while let Some(chunk) = rx.recv().await {
                            uploaded_chunks.fetch_add(1, Ordering::Relaxed);
                            uploaded_bytes
                                .fetch_add(chunk.payload.len() as u64, Ordering::Relaxed);
                        }
                        Ok::<Vec<String>, anyhow::Error>(Vec::new())
                    }))
                };

                // Run FastCDC chunking on blocking thread pool while uploading concurrently!
                let root_clone = root.clone();
                let rule_clone = rule.clone();
                let build_clone = build_id.clone();
                let created_clone = created_at.clone();
                let known_clone = known_chunk_meta.clone();

                let build_res = tokio::task::spawn_blocking(move || {
                    build_depot_manifest(
                        &root_clone,
                        &rule_clone,
                        &build_clone,
                        &created_clone,
                        &known_clone,
                        move |chunk| {
                            tx.blocking_send(chunk)
                                .map_err(|_| anyhow::anyhow!("uploader channel closed"))?;
                            Ok(())
                        },
                        |rel, done, total| {
                            if done == 0 || done % 250 == 0 || done + 1 == total {
                                println!("  scanning [{}/{}] {}", done + 1, total, rel);
                            }
                        },
                    )
                })
                .await??;

                // Wait for all uploads of this depot to finish
                if let Some(handle) = uploader_handle {
                    let newly_uploaded = handle.await??;
                    for h in newly_uploaded {
                        remote_chunk_hashes.insert(h);
                    }
                }

                // Update local chunk metadata cache
                for (h, meta) in &build_res.manifest.chunks {
                    known_chunk_meta.insert(h.clone(), meta.clone());
                }

                let (manifest_zst, manifest_hash) = encode_manifest_zst(&build_res.manifest)?;
                let manifest_path = manifest_remote_key(&rule.name, &build_id);

                if let Some(ref client) = r2 {
                    client
                        .put_object(
                            &manifest_path,
                            manifest_zst.clone(),
                            "application/zstd",
                            CACHE_IMMUTABLE,
                        )
                        .await?;
                }

                let depot_ref = DepotRef {
                    build_id: build_id.clone(),
                    manifest_path: manifest_path.clone(),
                    manifest_blake3: manifest_hash,
                    total_size: build_res.total_raw_bytes,
                    compressed_size: build_res.total_stored_bytes,
                    file_count: build_res.manifest.files.len() as u64,
                    chunk_count: build_res.manifest.chunks.len() as u64,
                };
                updated_depots.insert(rule.name.clone(), depot_ref);

                let secs = t0.elapsed().as_secs_f64();
                let skipped = build_res
                    .manifest
                    .chunks
                    .len()
                    .saturating_sub(build_res.new_chunks_emitted as usize);
                println!(
                    "  Done in {:.1}s: {} files · {} raw -> {} stored · {} chunks ({} new, {} reused) · manifest {}",
                    secs,
                    build_res.manifest.files.len(),
                    fmt_bytes(build_res.total_raw_bytes),
                    fmt_bytes(build_res.total_stored_bytes),
                    build_res.manifest.chunks.len(),
                    build_res.new_chunks_emitted,
                    skipped,
                    fmt_bytes(manifest_zst.len() as u64),
                );
            }

            if !dry_run {
                save_local_chunk_cache(&root, &known_chunk_meta);

                let pointer = ChannelPointer {
                    schema_version: MANIFEST_SCHEMA_VERSION,
                    channel: channel.clone(),
                    build_id: build_id.clone(),
                    updated_at: Utc::now().to_rfc3339(),
                    notes,
                    depots: updated_depots,
                };
                let pointer_json = serde_json::to_vec_pretty(&pointer)?;
                let ch_key = channel_remote_key(&channel);
                r2.as_ref()
                    .unwrap()
                    .put_object(&ch_key, pointer_json, "application/json", CACHE_NOCACHE)
                    .await?;

                println!(
                    "\nPublished build {} -> {}/{}",
                    build_id,
                    cfg.public_url.trim_end_matches('/'),
                    ch_key
                );
            } else {
                println!("\nDry run complete — no changes uploaded.");
            }
        }

        Commands::Promote { from, to, notes } => {
            let r2 = make_r2(&cfg)?;
            let mut ptr = load_existing_channel(&r2, &from)
                .await?
                .with_context(|| format!("Source channel '{}' does not exist", from))?;
            ptr.channel = to.clone();
            ptr.updated_at = Utc::now().to_rfc3339();
            if let Some(n) = notes {
                ptr.notes = n;
            }
            let json = serde_json::to_vec_pretty(&ptr)?;
            let ch_key = channel_remote_key(&to);
            r2.put_object(&ch_key, json, "application/json", CACHE_NOCACHE)
                .await?;
            println!(
                "Promoted '{}' -> '{}' (build {}, 0 bytes re-uploaded)",
                from, to, ptr.build_id
            );
        }

        Commands::Rollback {
            channel,
            depot,
            build,
        } => {
            let r2 = make_r2(&cfg)?;
            let mut ptr = load_existing_channel(&r2, &channel)
                .await?
                .with_context(|| format!("Channel '{}' does not exist", channel))?;
            let mpath = manifest_remote_key(&depot, &build);
            let mbytes = r2
                .get_object(&mpath)
                .await?
                .with_context(|| format!("Manifest '{}' not found in R2", mpath))?;
            let mhash = blake3::hash(&mbytes).to_hex().to_string();
            let manifest = decode_manifest_zst(&mbytes)?;

            let total_size: u64 = manifest.files.iter().map(|f| f.size).sum();
            let compressed_size: u64 = manifest.chunks.values().map(|c| c.stored_size as u64).sum();

            ptr.depots.insert(
                depot.clone(),
                DepotRef {
                    build_id: build.clone(),
                    manifest_path: mpath,
                    manifest_blake3: mhash,
                    total_size,
                    compressed_size,
                    file_count: manifest.files.len() as u64,
                    chunk_count: manifest.chunks.len() as u64,
                },
            );
            ptr.updated_at = Utc::now().to_rfc3339();
            ptr.notes = format!("Rolled back {} to {}", depot, build);

            let json = serde_json::to_vec_pretty(&ptr)?;
            r2.put_object(
                &channel_remote_key(&channel),
                json,
                "application/json",
                CACHE_NOCACHE,
            )
            .await?;
            println!(
                "Rolled back depot '{}' on '{}' -> build {} (instant, 0 bytes uploaded)",
                depot, channel, build
            );
        }

        Commands::Status { channel } => {
            let r2 = make_r2(&cfg)?;
            let Some(ptr) = load_existing_channel(&r2, &channel).await? else {
                println!("Channel '{}' has not been published yet.", channel);
                return Ok(());
            };
            println!(
                "Channel: {} · Build: {} · Updated: {}",
                ptr.channel, ptr.build_id, ptr.updated_at
            );
            if !ptr.notes.is_empty() {
                println!("Notes:   {}", ptr.notes);
            }
            println!("\n{:<12} {:<18} {:>8} {:>10} {:>10} {:>8}", "DEPOT", "BUILD", "FILES", "RAW", "STORED", "CHUNKS");
            for (name, d) in &ptr.depots {
                println!(
                    "{:<12} {:<18} {:>8} {:>10} {:>10} {:>8}",
                    name,
                    d.build_id,
                    d.file_count,
                    fmt_bytes(d.total_size),
                    fmt_bytes(d.compressed_size),
                    d.chunk_count
                );
            }
        }

        Commands::ListBuilds { depot } => {
            let r2 = make_r2(&cfg)?;
            let prefix = format!("manifests/{}-", depot);
            let mut keys = r2.list_keys(&prefix).await?;
            keys.sort();
            if keys.is_empty() {
                println!("No builds found for depot '{}'.", depot);
            } else {
                println!("Stored builds for depot '{}':", depot);
                for k in keys {
                    if let Some(rest) = k.strip_prefix(&prefix).and_then(|s| s.strip_suffix(".json.zst")) {
                        println!("  {}", rest);
                    }
                }
            }
        }
    }

    Ok(())
}
