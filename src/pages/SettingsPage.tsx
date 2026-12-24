import React, { useState } from "react";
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

const ACCENTS: { id: AccentId; name: string; sub: string; primary: string; secondary: string }[] = [
  { id: "violet", name: "Upheaval", sub: "Season 21 · Magenta & Cyan", primary: "#b832e8", secondary: "#2dd4bf" },
  { id: "crimson", name: "Breakout", sub: "Season 20 · Crimson & Sky", primary: "#dc2626", secondary: "#38bdf8" },
  { id: "cyan", name: "Shockwave", sub: "Season 22 · Cyan & Violet", primary: "#06b6d4", secondary: "#c084fc" },
  { id: "amber", name: "Ember Gold", sub: "Apex Gold & Amber", primary: "#f59e0b", secondary: "#fde047" },
  { id: "mono", name: "Tactical Slate", sub: "Clean Monochrome", primary: "#e2e8f0", secondary: "#94a3b8" },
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
      className="panel-card px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-white/30 transition text-left"
    >
      <div className="min-w-0">
        <div className="font-apex text-[13px] font-semibold tracking-[0.06em] uppercase text-white">
          {title}
        </div>
        <div className="text-[11px] text-white/45 mt-0.5">{subtitle}</div>
      </div>
      <span className={`s21-check ${checked ? "on" : ""}`} />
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
    <section className="relative z-20 flex-1 min-h-0 s21-surface flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
        {/* Left Tactical Category Rail */}
        <aside
          className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-white/12 p-3.5 flex sm:flex-col justify-between gap-2"
          style={{ background: "rgba(8, 10, 16, 0.55)" }}
        >
          <div className="flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible text-xs">
            <div className="hidden sm:block px-3 pb-2 font-apex text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">
              Configuration
            </div>
            {PANES.map((p) => {
              const Icon = p.icon;
              const on = activePane === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => onChangePane(p.id)}
                  className={`px-3 py-2.5 text-left cursor-pointer border border-transparent whitespace-nowrap flex items-center gap-2.5 transition font-apex tracking-[0.1em] uppercase text-[13px] ${
                    on
                      ? "seg-on"
                      : "text-white/65 hover:text-white hover:bg-white/[0.06]"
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
              className="sub-btn w-full py-2 px-3 text-xs cursor-pointer flex items-center justify-center gap-1.5 font-apex tracking-[0.12em] uppercase"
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
                <div className="border-b border-white/12 pb-3">
                  <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
                    Display &amp; Video
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Configure window mode, resolution, frame cap, and HUD performance counters.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                    Window Mode
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["fullscreen", "borderless", "windowed"] as WindowMode[]).map(
                      (wm) => (
                        <button
                          key={wm}
                          onClick={() => onUpdate({ windowMode: wm })}
                          className={`sub-btn py-2.5 cursor-pointer font-apex tracking-[0.12em] uppercase ${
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
                    <div className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                      Resolution
                    </div>
                    <select
                      value={settings.resolution}
                      onChange={(e) => onUpdate({ resolution: e.target.value })}
                      className="field-inp w-full px-3.5 py-2.5 cursor-pointer"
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
                      <span className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                        Frame Rate Limit
                      </span>
                      <span
                        className="font-mono font-semibold"
                        style={{ color: "var(--ac2)" }}
                      >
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
                    <div className="flex justify-between text-[10px] text-white/40 font-mono">
                      <span>Unlimited</span>
                      <span>144</span>
                      <span>240</span>
                      <span>300</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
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
                <div className="border-b border-white/12 pb-3">
                  <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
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
                    <div className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                      Map
                    </div>
                    <select
                      value={settings.bootMap}
                      onChange={(e) => onUpdate({ bootMap: e.target.value })}
                      className="field-inp w-full px-3.5 py-2.5 font-mono text-[11px]"
                    >
                      {maps.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                      Playlist
                    </div>
                    <select
                      value={settings.bootPlaylist}
                      onChange={(e) =>
                        onUpdate({ bootPlaylist: e.target.value })
                      }
                      className="field-inp w-full px-3.5 py-2.5 font-mono text-[11px]"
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
                  <div className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                    Extra Launch Arguments
                  </div>
                  <input
                    type="text"
                    value={settings.extraArgs}
                    onChange={(e) => onUpdate({ extraArgs: e.target.value })}
                    placeholder="e.g. +sv_cheats 1 +togglebrowser"
                    className="field-inp w-full px-3.5 py-2.5 font-mono text-[11px]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span className="font-apex tracking-[0.14em] uppercase">
                      Effective Command Line
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(cliPreview).catch(() => {});
                        onToast("Copied command line");
                      }}
                      className="text-white/80 hover:text-[var(--ac2)] cursor-pointer flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy CLI
                    </button>
                  </div>
                  <div className="p-3.5 bg-black/55 border border-white/12 font-mono text-[11px] text-white/75 break-all select-text">
                    {cliPreview}
                  </div>
                </div>
              </div>
            )}

            {activePane === "developer" && (
              <div className="space-y-6">
                <div className="border-b border-white/12 pb-3">
                  <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
                    Console &amp; Developer Flags
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Control external debug console, developer mode, and multi-instance testing.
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                <div className="border-b border-white/12 pb-3">
                  <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
                    Game Installation &amp; Updates
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Manage your Skyhook install, depot branch, optional content, and BLAKE3 verification.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-apex text-xs tracking-[0.16em] uppercase text-white/65">
                      Install Directory
                    </span>
                    <span className="text-[10px] text-white/40 font-mono">
                      Bound to launcher.exe location
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={settings.gameDir}
                      readOnly
                      className="field-inp flex-1 px-3.5 py-2.5 font-mono text-[11px] opacity-85 select-all"
                    />
                    <button
                      onClick={() => onOpenFolder("")}
                      className="sub-btn px-4 cursor-pointer font-apex tracking-[0.12em] uppercase"
                    >
                      Open
                    </button>
                  </div>
                </div>

                {/* Updates & Depots Panel */}
                <div className="panel-card p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-apex text-sm font-bold tracking-[0.1em] uppercase text-white">
                        Depot Distribution (FastCDC + BLAKE3)
                      </div>
                      <div className="text-[11px] text-white/50 mt-0.5">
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
                            className={`sub-btn px-3 py-1.5 cursor-pointer font-apex tracking-[0.12em] uppercase text-[11px] ${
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
                            className={`sub-btn flex items-center text-[11px] overflow-hidden ${
                              active ? "seg-on" : ""
                            }`}
                          >
                            <button
                              onClick={() =>
                                onSelectChannel(u.name, u.password)
                              }
                              className="px-2.5 py-1.5 cursor-pointer flex items-center gap-1 font-apex tracking-[0.1em] uppercase"
                            >
                              <Lock className="w-2.5 h-2.5 opacity-80" />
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
                    <div className="flex items-center gap-1.5 text-[11px] text-white/50 shrink-0 font-apex tracking-[0.1em] uppercase">
                      <Lock className="w-3 h-3" />
                      <span>Private Branch</span>
                    </div>
                    <input
                      type="text"
                      value={privBranch}
                      onChange={(e) => setPrivBranch(e.target.value)}
                      placeholder="branch (e.g. dev)"
                      className="field-inp w-32 px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      type="password"
                      value={privCode}
                      onChange={(e) => setPrivCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleUnlockSubmit();
                      }}
                      placeholder="access code"
                      className="field-inp flex-1 min-w-[130px] px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <button
                      onClick={handleUnlockSubmit}
                      disabled={
                        unlocking || !privBranch.trim() || !privCode.trim()
                      }
                      className="sub-btn px-3 py-1.5 cursor-pointer font-apex tracking-[0.12em] uppercase text-[11px] disabled:opacity-40"
                    >
                      {unlocking ? "Checking..." : "Unlock"}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-apex text-[11px] tracking-[0.16em] uppercase text-white/50">
                      CDN Endpoint
                    </div>
                    <input
                      type="text"
                      value={settings.cdnUrl}
                      onChange={(e) => onUpdate({ cdnUrl: e.target.value })}
                      placeholder="https://skyhook.zeex64.com"
                      className="field-inp w-full px-3 py-2 font-mono text-[11px]"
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
                      <div className="w-full h-1.5 bg-white/10 overflow-hidden">
                        <div
                          className="h-full transition-all duration-200"
                          style={{
                            width: `${Math.max(
                              2,
                              Math.min(100, syncProgress.percent)
                            )}%`,
                            background:
                              "linear-gradient(90deg, var(--action) 0%, var(--ac2) 100%)",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={onCheckUpdates}
                      disabled={checkingUpdates || syncing}
                      className="sub-btn px-3.5 py-2 cursor-pointer flex items-center gap-1.5 font-apex tracking-[0.1em] uppercase disabled:opacity-50"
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
                            className="play-btn px-4 py-2 cursor-pointer font-bold flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updateInfo.isInstalled
                              ? "Install Update"
                              : "Install Game"}
                          </button>
                        )}
                        <button
                          onClick={() => onSyncGame(true)}
                          disabled={!updateInfo?.reachable}
                          className="sub-btn px-3.5 py-2 cursor-pointer flex items-center gap-1.5 font-apex tracking-[0.1em] uppercase disabled:opacity-40"
                          title="Scan every file's BLAKE3 hash and re-download only missing or corrupted chunks"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify &amp; Repair
                        </button>
                        {updateInfo?.reachable &&
                          updateInfo.launcherUpdateAvailable && (
                            <button
                              onClick={onSelfUpdate}
                              className="sub-btn px-3.5 py-2 cursor-pointer text-white font-apex tracking-[0.1em] uppercase"
                            >
                              Update Launcher
                            </button>
                          )}
                      </>
                    ) : (
                      <button
                        onClick={onCancelSync}
                        className="sub-btn px-3.5 py-2 cursor-pointer text-[#fda29b] font-apex tracking-[0.1em] uppercase"
                      >
                        Cancel Sync
                      </button>
                    )}
                  </div>

                  {updateInfo?.reachable && updateInfo.depots.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <div className="font-apex text-[11px] tracking-[0.16em] uppercase text-white/45">
                          Required Depots
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          {updateInfo.depots
                            .filter((d) => !d.optional)
                            .map((d) => (
                              <div
                                key={d.depot}
                                className="px-3 py-2 bg-black/45 border border-white/12 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-mono font-semibold text-white">
                                    {d.depot}
                                  </div>
                                  <div className="text-[10px] text-white/45 truncate">
                                    {d.fileCount} files ·{" "}
                                    {fmtSize(d.compressedSize)}
                                  </div>
                                </div>
                                <span
                                  className="font-apex text-[11px] tracking-wider uppercase font-semibold shrink-0"
                                  style={{
                                    color: d.needsUpdate
                                      ? "#fcd37a"
                                      : "var(--ac2)",
                                  }}
                                >
                                  {d.needsUpdate ? "Update" : "Current"}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>

                      {updateInfo.depots.some((d) => d.optional) && (
                        <div className="space-y-1.5">
                          <div className="font-apex text-[11px] tracking-[0.16em] uppercase text-white/45">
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
                                    className="px-3.5 py-2.5 bg-black/45 border border-white/12 hover:border-white/25 transition flex items-center justify-between gap-3"
                                  >
                                    <button
                                      onClick={() =>
                                        !syncing && onToggleOptionalDepot(d.depot)
                                      }
                                      disabled={syncing}
                                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-40"
                                    >
                                      <span
                                        className={`s21-check ${
                                          enabled ? "on" : ""
                                        }`}
                                      />
                                      <div className="min-w-0">
                                        <div className="font-apex text-[13px] font-semibold tracking-[0.06em] uppercase text-white flex items-center gap-2">
                                          <span>{label}</span>
                                          <span className="font-mono text-[10px] text-white/50">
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
                                    </button>
                                    {d.installed && !syncing && (
                                      <button
                                        onClick={() =>
                                          onUninstallOptionalDepot(d.depot)
                                        }
                                        className="sub-btn px-2.5 py-1 text-[10px] text-[#fda29b] cursor-pointer font-apex tracking-[0.1em] uppercase shrink-0"
                                      >
                                        Remove
                                      </button>
                                    )}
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
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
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
                        className="panel-card px-3.5 py-2 flex items-center justify-between"
                      >
                        <span className="font-mono text-white/85">
                          {name as string}
                        </span>
                        <span
                          className="font-apex tracking-wider uppercase font-semibold"
                          style={{ color: ok ? "var(--ac2)" : "#fda29b" }}
                        >
                          {ok ? "Found" : "Missing"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => onOpenFolder("")}
                    className="sub-btn px-4 py-2 cursor-pointer font-apex tracking-[0.1em] uppercase"
                  >
                    Open Game Folder
                  </button>
                  <button
                    onClick={() => onOpenFolder("platform\\cfg\\system")}
                    className="sub-btn px-4 py-2 cursor-pointer font-apex tracking-[0.1em] uppercase"
                  >
                    Open System Configs
                  </button>
                </div>
              </div>
            )}

            {activePane === "appearance" && (
              <div className="space-y-6">
                <div className="border-b border-white/12 pb-3">
                  <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
                    Season Theme Accent
                  </h2>
                  <p className="text-xs text-white/50 mt-0.5">
                    Pick your Apex season color theme across tabs, badges, and highlights.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ACCENTS.map((ac) => {
                    const active = settings.accent === ac.id;
                    return (
                      <button
                        key={ac.id}
                        onClick={() => onUpdate({ accent: ac.id })}
                        className={`panel-card px-4 py-3 flex items-center justify-between cursor-pointer transition text-left ${
                          active ? "seg-on" : "hover:border-white/30"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex items-center -space-x-1">
                            <span
                              className="w-3.5 h-3.5 rotate-45 border border-black/40"
                              style={{ background: ac.primary }}
                            />
                            <span
                              className="w-3.5 h-3.5 rotate-45 border border-black/40"
                              style={{ background: ac.secondary }}
                            />
                          </div>
                          <div>
                            <div className="font-apex text-sm font-bold tracking-[0.1em] uppercase text-white">
                              {ac.name}
                            </div>
                            <div className="text-[10px] text-white/45">
                              {ac.sub}
                            </div>
                          </div>
                        </div>
                        {active && (
                          <span className="font-apex text-[10px] tracking-[0.16em] uppercase text-[var(--ac2)]">
                            Active
                          </span>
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

      {/* Bottom Action Footer */}
      <div
        className="px-6 py-3 border-t border-white/12 flex items-center justify-between text-xs shrink-0"
        style={{ background: "rgba(8, 10, 16, 0.72)" }}
      >
        <span className="text-white/45 font-apex tracking-[0.12em] uppercase text-[11px]">
          Settings saved locally
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={onBackHome}
            className="sub-btn px-4 py-1.5 cursor-pointer font-apex tracking-[0.12em] uppercase"
          >
            Back to Play
          </button>
          <button
            onClick={() => {
              onBackHome();
              onLaunch();
            }}
            className="play-btn px-5 py-1.5 font-bold cursor-pointer"
          >
            Play Now
          </button>
        </div>
      </div>
    </section>
  );
};
