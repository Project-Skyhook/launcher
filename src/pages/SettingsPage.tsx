import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Monitor,
  Play,
  Terminal,
  FolderOpen,
  Palette,
  Copy,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  Download,
  Lock,
  X,
} from "lucide-react";
import {
  AccentId,
  GameValidation,
  LauncherSettings,
  ProgressEvent,
  UpdateCheckResult,
  WindowMode,
} from "../types";

function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

interface SettingsPageProps {
  settings: LauncherSettings;
  activePane: string;
  validation: GameValidation | null;
  cliPreview: string;
  updateInfo: UpdateCheckResult | null;
  checkingUpdates: boolean;
  syncing: boolean;
  syncProgress: ProgressEvent | null;
  onChangePane: (pane: string) => void;
  onUpdate: (patch: Partial<LauncherSettings>) => void;
  onCheckUpdates: () => void;
  onSyncGame: (forceVerify: boolean) => void;
  onCancelSync: () => void;
  onSelfUpdate: () => void;
  onToggleOptionalDepot: (depot: string) => void;
  onUninstallOptionalDepot: (depot: string) => void;
  onSelectChannel: (channel: string, password: string) => void;
  onUnlockPrivateChannel: (channel: string, password: string) => Promise<boolean>;
  onRemovePrivateChannel: (channel: string) => void;
  onReset: () => void;
  onOpenFolder: (subpath: string) => void;
  onBackHome: () => void;
  onLaunch: () => void;
  onToast: (msg: string) => void;
}

const ACCENTS: { id: AccentId; name: string; color: string }[] = [
  { id: "violet", name: "Rift Violet", color: "#a855f7" },
  { id: "crimson", name: "Apex Crimson", color: "#e53e3e" },
  { id: "mono", name: "Monochrome", color: "#f3f5fa" },
  { id: "amber", name: "Ember Gold", color: "#f09a2b" },
  { id: "cyan", name: "Phase Cyan", color: "#2cd4bf" },
];

const PANES = [
  { id: "display", label: "Display & Video", icon: Monitor },
  { id: "launch", label: "Launch & Map", icon: Play },
  { id: "developer", label: "Console & Dev", icon: Terminal },
  { id: "install", label: "Game Files", icon: FolderOpen },
  { id: "appearance", label: "Appearance", icon: Palette },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  activePane,
  validation,
  cliPreview,
  updateInfo,
  checkingUpdates,
  syncing,
  syncProgress,
  onChangePane,
  onUpdate,
  onCheckUpdates,
  onSyncGame,
  onCancelSync,
  onSelfUpdate,
  onToggleOptionalDepot,
  onUninstallOptionalDepot,
  onSelectChannel,
  onUnlockPrivateChannel,
  onRemovePrivateChannel,
  onReset,
  onOpenFolder,
  onBackHome,
  onLaunch,
  onToast,
}) => {
  const [privBranch, setPrivBranch] = useState("");
  const [privCode, setPrivCode] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const handleUnlockSubmit = async () => {
    if (unlocking) return;
    setUnlocking(true);
    try {
      const ok = await onUnlockPrivateChannel(privBranch, privCode);
      if (ok) {
        setPrivBranch("");
        setPrivCode("");
      }
    } finally {
      setUnlocking(false);
    }
  };
  const handleBrowseDir = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select Skyhook Season 3 Game Directory (containing r5apex.exe)",
        defaultPath: settings.gameDir,
      });
      if (typeof selected === "string" && selected.length > 0) {
        onUpdate({ gameDir: selected });
        onToast("Updated game directory");
      }
    } catch {
      onToast("Folder dialog cancelled");
    }
  };

  const ToggleRow = ({
    title,
    subtitle,
    checked,
    onToggle,
  }: {
    title: string;
    subtitle: string;
    checked: boolean;
    onToggle: () => void;
  }) => (
    <button
      onClick={onToggle}
      className="panel-card rounded-xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-white/20 transition text-left"
    >
      <div>
        <div className="font-medium text-white">{title}</div>
        <div className="text-[11px] text-white/45 mt-0.5">{subtitle}</div>
      </div>
      <span className={`sw ${checked ? "on" : ""}`} />
    </button>
  );

  const maps = validation?.installedMaps ?? [
    "mp_rr_olympus",
    "mp_rr_desertlands_mu2",
    "mp_rr_canyonlands_mu1",
    "mp_rr_canyonlands_staging",
  ];
  const playlists = validation?.playlists ?? [
    "survival_dev",
    "survival_duos",
    "survival_solos",
    "custom_tdm",
    "survival_firingrange",
  ];

  return (
    <section className="relative z-20 flex-1 min-h-0 page-surface border-t border-white/10 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
        {/* Left Category Rail */}
        <aside
          className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-white/10 p-4 flex sm:flex-col justify-between gap-2"
          style={{ background: "rgba(0, 0, 0, 0.24)" }}
        >
          <div className="flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible text-xs">
            <div className="hidden sm:block px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">
              Launch Settings
            </div>
            {PANES.map((p) => {
              const Icon = p.icon;
              const on = activePane === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => onChangePane(p.id)}
                  className={`px-3 py-2.5 rounded-xl text-left cursor-pointer border border-transparent whitespace-nowrap flex items-center gap-2.5 transition ${
                    on
                      ? "seg-on"
                      : "text-white/65 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-85" />
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block pt-3 border-t border-white/10">
            <button
              onClick={onReset}
              className="sub-btn w-full py-2 px-3 rounded-xl text-xs cursor-pointer flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Defaults
            </button>
          </div>
        </aside>

        {/* Right Full-Space Content */}
        <div className="flex-1 overflow-y-auto thin-scroll p-6 sm:p-8 text-xs">
          <div className="max-w-2xl space-y-6">
            {activePane === "display" && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">Display &amp; Video</h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Configure window mode, resolution, frame cap, and performance overlays.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-white/65 font-medium">Window Mode</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(["fullscreen", "borderless", "windowed"] as WindowMode[]).map(
                      (wm) => (
                        <button
                          key={wm}
                          onClick={() => onUpdate({ windowMode: wm })}
                          className={`sub-btn py-2.5 rounded-xl cursor-pointer capitalize ${
                            settings.windowMode === wm ? "seg-on" : ""
                          }`}
                        >
                          {wm}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-white/65 font-medium">Resolution</div>
                    <select
                      value={settings.resolution}
                      onChange={(e) => onUpdate({ resolution: e.target.value })}
                      className="field-inp w-full rounded-xl px-3.5 py-2.5 cursor-pointer"
                    >
                      <option value="Native">Monitor Native</option>
                      <option value="1920x1080">1920 × 1080 (16:9)</option>
                      <option value="2560x1440">2560 × 1440 (16:9)</option>
                      <option value="3440x1440">3440 × 1440 (21:9)</option>
                      <option value="1280x720">1280 × 720 (Windowed Dev)</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-white/65 font-medium">Frame Rate Limit</span>
                      <span className="font-mono font-semibold text-white">
                        {settings.fpsCap === 0 ? "Unlimited" : `${settings.fpsCap} FPS`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={12}
                      value={settings.fpsCap}
                      onChange={(e) =>
                        onUpdate({ fpsCap: parseInt(e.target.value, 10) })
                      }
                      className="gd-range w-full mt-2.5"
                    />
                    <div className="flex justify-between text-[10px] text-white/35 font-mono">
                      <span>Unlimited</span>
                      <span>144</span>
                      <span>240</span>
                      <span>300</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <ToggleRow
                    title="Skip Intro Videos"
                    subtitle="-novid"
                    checked={settings.skipIntro}
                    onToggle={() => onUpdate({ skipIntro: !settings.skipIntro })}
                  />
                  <ToggleRow
                    title="High Process Priority"
                    subtitle="-high"
                    checked={settings.highPriority}
                    onToggle={() =>
                      onUpdate({ highPriority: !settings.highPriority })
                    }
                  />
                  <ToggleRow
                    title="Show FPS Counter"
                    subtitle="+cl_showfps 1"
                    checked={settings.showFps}
                    onToggle={() => onUpdate({ showFps: !settings.showFps })}
                  />
                  <ToggleRow
                    title="Show Position & Velocity"
                    subtitle="+cl_showpos 1"
                    checked={settings.showPos}
                    onToggle={() => onUpdate({ showPos: !settings.showPos })}
                  />
                </div>
              </div>
            )}

            {activePane === "launch" && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Launch &amp; Direct Map Boot
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Optionally bypass the lobby or append custom command-line arguments.
                  </p>
                </div>

                <ToggleRow
                  title="Auto-Load Map on Startup"
                  subtitle="Skip the lobby screen and immediately load the selected map & playlist"
                  checked={settings.autoLoadMap}
                  onToggle={() =>
                    onUpdate({ autoLoadMap: !settings.autoLoadMap })
                  }
                />

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity ${
                    settings.autoLoadMap ? "" : "opacity-40 pointer-events-none"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="text-white/65 font-medium">Map</div>
                    <select
                      value={settings.bootMap}
                      onChange={(e) => onUpdate({ bootMap: e.target.value })}
                      className="field-inp w-full rounded-xl px-3.5 py-2.5 font-mono text-[11px]"
                    >
                      {maps.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-white/65 font-medium">Playlist</div>
                    <select
                      value={settings.bootPlaylist}
                      onChange={(e) =>
                        onUpdate({ bootPlaylist: e.target.value })
                      }
                      className="field-inp w-full rounded-xl px-3.5 py-2.5 font-mono text-[11px]"
                    >
                      {playlists.map((pl) => (
                        <option key={pl} value={pl}>
                          {pl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-white/65 font-medium">
                    Extra Launch Arguments
                  </div>
                  <input
                    type="text"
                    value={settings.extraArgs}
                    onChange={(e) => onUpdate({ extraArgs: e.target.value })}
                    placeholder="e.g. +sv_cheats 1 +togglebrowser"
                    className="field-inp w-full rounded-xl px-3.5 py-2.5 font-mono text-[11px]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-white/45">
                    <span>Effective Command Line</span>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(cliPreview).catch(() => {});
                        onToast("Copied command line");
                      }}
                      className="text-white/80 hover:text-white cursor-pointer flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy CLI
                    </button>
                  </div>
                  <div className="rounded-xl p-3.5 bg-black/45 border border-white/10 font-mono text-[11px] text-white/75 break-all select-text">
                    {cliPreview}
                  </div>
                </div>
              </div>
            )}

            {activePane === "developer" && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Console &amp; Developer Flags
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Control the SDK overlay, external debug console, and multi-instance testing.
                  </p>
                </div>

                <ToggleRow
                  title="External Console"
                  subtitle="-wconsole · Open a separate Windows console window alongside the game"
                  checked={settings.externalConsole}
                  onToggle={() =>
                    onUpdate({ externalConsole: !settings.externalConsole })
                  }
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ToggleRow
                    title="Developer Mode"
                    subtitle="-dev (uses startup_dev.cfg)"
                    checked={settings.devMode}
                    onToggle={() => onUpdate({ devMode: !settings.devMode })}
                  />
                  <ToggleRow
                    title="SDK Dev Mode"
                    subtitle="-devsdk"
                    checked={settings.devSdk}
                    onToggle={() => onUpdate({ devSdk: !settings.devSdk })}
                  />
                  <ToggleRow
                    title="Allow Multiple Instances"
                    subtitle="-multiple"
                    checked={settings.multipleInstances}
                    onToggle={() =>
                      onUpdate({
                        multipleInstances: !settings.multipleInstances,
                      })
                    }
                  />
                  <ToggleRow
                    title="Offline Mode"
                    subtitle="-offline"
                    checked={settings.offlineMode}
                    onToggle={() =>
                      onUpdate({ offlineMode: !settings.offlineMode })
                    }
                  />
                </div>
              </div>
            )}

            {activePane === "install" && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Game Installation &amp; Updates
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Manage your Season 3 directory, Cloudflare R2 depot channel, delta updates, and BLAKE3 verification.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-white/65 font-medium">Install Directory</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={settings.gameDir}
                      onChange={(e) => onUpdate({ gameDir: e.target.value })}
                      className="field-inp flex-1 rounded-xl px-3.5 py-2.5 font-mono text-[11px]"
                    />
                    <button
                      onClick={handleBrowseDir}
                      className="sub-btn px-4 rounded-xl cursor-pointer font-medium"
                    >
                      Browse
                    </button>
                  </div>
                </div>

                {/* Updates & Depots Panel */}
                <div className="panel-card rounded-2xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">
                        Depot Distribution (FastCDC + BLAKE3)
                      </div>
                      <div className="text-[11px] text-white/45 mt-0.5">
                        {updateInfo?.reachable
                          ? `Channel "${updateInfo.channel}" · Remote build ${updateInfo.remoteBuild}${
                              updateInfo.localBuild
                                ? ` · Installed ${updateInfo.localBuild}`
                                : ""
                            }`
                          : "Ready — publish a build with skyhook-publish to enable auto-updates."}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["live", "beta"] as const).map((ch) => {
                        const active =
                          settings.updateChannel === ch &&
                          !(settings.channelPassword ?? "");
                        return (
                          <button
                            key={ch}
                            onClick={() => onSelectChannel(ch, "")}
                            className={`sub-btn px-3 py-1.5 rounded-lg cursor-pointer capitalize text-[11px] ${
                              active ? "seg-on" : ""
                            }`}
                          >
                            {ch}
                          </button>
                        );
                      })}
                      {(settings.unlockedChannels ?? []).map((u) => {
                        const active =
                          settings.updateChannel === u.name &&
                          settings.channelPassword === u.password;
                        return (
                          <div
                            key={u.name}
                            className={`sub-btn rounded-lg flex items-center text-[11px] overflow-hidden ${
                              active ? "seg-on" : ""
                            }`}
                          >
                            <button
                              onClick={() =>
                                onSelectChannel(u.name, u.password)
                              }
                              className="px-2.5 py-1.5 cursor-pointer flex items-center gap-1"
                            >
                              <Lock className="w-2.5 h-2.5 opacity-75" />
                              <span>{u.name}</span>
                            </button>
                            <button
                              onClick={() => onRemovePrivateChannel(u.name)}
                              className="px-1.5 py-1.5 hover:bg-white/10 text-white/50 hover:text-white cursor-pointer"
                              title={`Remove private branch "${u.name}"`}
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Private Beta Access Code Unlock Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-white/45 shrink-0">
                      <Lock className="w-3 h-3" />
                      <span>Private branch:</span>
                    </div>
                    <input
                      type="text"
                      value={privBranch}
                      onChange={(e) => setPrivBranch(e.target.value)}
                      placeholder="branch (e.g. dev)"
                      className="field-inp w-32 rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      type="password"
                      value={privCode}
                      onChange={(e) => setPrivCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleUnlockSubmit();
                      }}
                      placeholder="access code"
                      className="field-inp flex-1 min-w-[130px] rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <button
                      onClick={handleUnlockSubmit}
                      disabled={unlocking || !privBranch.trim() || !privCode.trim()}
                      className="sub-btn px-3 py-1.5 rounded-lg cursor-pointer text-[11px] font-medium disabled:opacity-40"
                    >
                      {unlocking ? "Checking..." : "Unlock"}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] text-white/50">CDN Endpoint</div>
                    <input
                      type="text"
                      value={settings.cdnUrl}
                      onChange={(e) => onUpdate({ cdnUrl: e.target.value })}
                      placeholder="https://skyhook.zeex64.com"
                      className="field-inp w-full rounded-xl px-3 py-2 font-mono text-[11px]"
                    />
                  </div>

                  {syncing && syncProgress && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-white/90 truncate pr-2">
                          {syncProgress.message}
                        </span>
                        <span className="font-mono text-white/75 shrink-0">
                          {syncProgress.bytesPerSec > 0
                            ? `${fmtSize(syncProgress.bytesPerSec)}/s · `
                            : ""}
                          {Math.round(syncProgress.percent)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.max(
                              2,
                              Math.min(100, syncProgress.percent)
                            )}%`,
                            background: "var(--ac)",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={onCheckUpdates}
                      disabled={checkingUpdates || syncing}
                      className="sub-btn px-3.5 py-2 rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          checkingUpdates ? "animate-spin" : ""
                        }`}
                      />
                      {checkingUpdates ? "Checking..." : "Check for Updates"}
                    </button>

                    {!syncing ? (
                      <>
                        {updateInfo?.reachable && updateInfo.updateAvailable && (
                          <button
                            onClick={() => onSyncGame(false)}
                            className="play-btn px-3.5 py-2 rounded-xl cursor-pointer font-semibold flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updateInfo.isInstalled ? "Install Update" : "Install Game"}
                          </button>
                        )}
                        <button
                          onClick={() => onSyncGame(true)}
                          disabled={!updateInfo?.reachable}
                          className="sub-btn px-3.5 py-2 rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-40"
                          title="Scan every file's BLAKE3 hash and re-download only missing or corrupted chunks"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify &amp; Repair Files
                        </button>
                        {updateInfo?.reachable &&
                          updateInfo.launcherUpdateAvailable && (
                            <button
                              onClick={onSelfUpdate}
                              className="sub-btn px-3.5 py-2 rounded-xl cursor-pointer text-white"
                            >
                              Update Launcher
                            </button>
                          )}
                      </>
                    ) : (
                      <button
                        onClick={onCancelSync}
                        className="sub-btn px-3.5 py-2 rounded-xl cursor-pointer text-[#fda29b]"
                      >
                        Cancel Sync
                      </button>
                    )}
                  </div>

                  {updateInfo?.reachable && updateInfo.depots.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-white/45">Required Depots</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          {updateInfo.depots
                            .filter((d) => !d.optional)
                            .map((d) => (
                              <div
                                key={d.depot}
                                className="rounded-xl px-3 py-2 bg-black/35 border border-white/10 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-mono font-semibold text-white">
                                    {d.depot}
                                  </div>
                                  <div className="text-[10px] text-white/45 truncate">
                                    {d.fileCount} files · {fmtSize(d.compressedSize)}
                                  </div>
                                </div>
                                <span
                                  className="text-[10px] font-medium shrink-0"
                                  style={{
                                    color: d.needsUpdate ? "#fcd37a" : "#6ce9a6",
                                  }}
                                >
                                  {d.needsUpdate ? "Update ready" : "Current ✓"}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>

                      {updateInfo.depots.some((d) => d.optional) && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] text-white/45">
                            Optional Content
                          </div>
                          <div className="space-y-2 text-[11px]">
                            {updateInfo.depots
                              .filter((d) => d.optional)
                              .map((d) => {
                                const enabled = (
                                  settings.enabledOptionalDepots ?? []
                                ).includes(d.depot);
                                const label =
                                  d.depot === "hd-textures"
                                    ? "HD Texture Pack"
                                    : d.depot === "dedicated"
                                    ? "Dedicated Server"
                                    : d.depot;
                                return (
                                  <div
                                    key={d.depot}
                                    className="rounded-xl px-3.5 py-2.5 bg-black/35 border border-white/10 flex items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-white flex items-center gap-2">
                                        <span>{label}</span>
                                        <span className="font-mono text-[10px] text-white/45">
                                          +{fmtSize(d.compressedSize)}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-white/45 mt-0.5">
                                        {d.installed
                                          ? enabled && d.needsUpdate
                                            ? "Installed · Update available"
                                            : "Installed"
                                          : enabled
                                          ? "Enabled · Click Install Update to download"
                                          : "Not installed (optional)"}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {d.installed && !syncing && (
                                        <button
                                          onClick={() =>
                                            onUninstallOptionalDepot(d.depot)
                                          }
                                          className="sub-btn px-2.5 py-1 rounded-lg text-[10px] text-[#fda29b] cursor-pointer"
                                        >
                                          Remove
                                        </button>
                                      )}
                                      <button
                                        onClick={() =>
                                          onToggleOptionalDepot(d.depot)
                                        }
                                        disabled={syncing}
                                        className="cursor-pointer disabled:opacity-40"
                                        title={`Enable or disable ${label}`}
                                      >
                                        <span
                                          className={`sw ${enabled ? "on" : ""}`}
                                        />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {validation && (
                  <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                    {[
                      ["r5apex.exe", validation.hasR5apex],
                      ["r5apex_ds.exe", validation.hasR5apexDs],
                      ["gamesdk.dll", validation.hasGamesdk],
                      ["client.dll", validation.hasClientDll],
                      ["dedicated.dll", validation.hasDedicatedDll],
                      ["steam_api64.dll", validation.hasSteamApi],
                    ].map(([name, ok]) => (
                      <div
                        key={name as string}
                        className="panel-card rounded-xl px-3.5 py-2.5 flex items-center justify-between"
                      >
                        <span className="font-mono text-white/85">
                          {name as string}
                        </span>
                        <span
                          className="font-medium"
                          style={{ color: ok ? "#6ce9a6" : "#fda29b" }}
                        >
                          {ok ? "Found ✓" : "Missing"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={() => onOpenFolder("")}
                    className="sub-btn px-4 py-2 rounded-xl cursor-pointer"
                  >
                    Open Game Folder
                  </button>
                  <button
                    onClick={() => onOpenFolder("platform\\cfg\\system")}
                    className="sub-btn px-4 py-2 rounded-xl cursor-pointer"
                  >
                    Open System Configs
                  </button>
                </div>
              </div>
            )}

            {activePane === "appearance" && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-white">Appearance</h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Pick the accent highlight color for buttons, sliders, and active controls.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ACCENTS.map((ac) => {
                    const active = settings.accent === ac.id;
                    return (
                      <button
                        key={ac.id}
                        onClick={() => onUpdate({ accent: ac.id })}
                        className={`panel-card rounded-xl px-4 py-3 flex items-center justify-between cursor-pointer transition ${
                          active ? "seg-on" : "hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="w-4 h-4 rounded-full"
                            style={{ background: ac.color }}
                          />
                          <span className="font-medium text-white">
                            {ac.name}
                          </span>
                        </div>
                        {active && (
                          <span className="text-[11px] text-white/80">Active</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Bottom Footer */}
      <div
        className="px-6 py-3 border-t border-white/10 flex items-center justify-between text-xs shrink-0"
        style={{ background: "rgba(0, 0, 0, 0.28)" }}
      >
        <span className="text-white/45">Settings auto-saved locally</span>
        <div className="flex items-center gap-2">
          <button
            onClick={onBackHome}
            className="sub-btn px-4 py-1.5 rounded-lg cursor-pointer"
          >
            Back to Home
          </button>
          <button
            onClick={() => {
              onBackHome();
              onLaunch();
            }}
            className="play-btn px-4 py-1.5 rounded-lg font-bold cursor-pointer"
          >
            Play Now
          </button>
        </div>
      </div>
    </section>
  );
};
