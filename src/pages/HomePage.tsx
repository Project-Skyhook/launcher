import React, { useState } from "react";
import {
  ChevronUp,
  Play,
  Square,
  Settings,
  Download,
  X,
  RefreshCw,
  Server,
  Terminal,
  HardDrive,
} from "lucide-react";
import {
  LauncherSettings,
  LaunchMode,
  NavTab,
  ProcessStatus,
  ProgressEvent,
  UpdateCheckResult,
} from "../types";

function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

interface HomePageProps {
  settings: LauncherSettings;
  status: ProcessStatus;
  launching: boolean;
  gameDirValid: boolean;
  updateInfo: UpdateCheckResult | null;
  syncing: boolean;
  syncProgress: ProgressEvent | null;
  onChangeMode: (mode: LaunchMode) => void;
  onLaunch: () => void;
  onStop: () => void;
  onSync: () => void;
  onCancelSync: () => void;
  onSelfUpdate: () => void;
  onNavigate: (tab: NavTab, settingsPane?: string) => void;
}

const MODE_OPTIONS: {
  id: LaunchMode;
  label: string;
  sublabel: string;
  desc: string;
  tag: string;
}[] = [
  {
    id: "gamesdk",
    label: "HOST & CLIENT",
    sublabel: "STEAM SDR · LISTEN HOST",
    desc: "Full game + Steam SDR lobby hosting",
    tag: "GAMESDK",
  },
  {
    id: "client",
    label: "CLIENT ONLY",
    sublabel: "LIGHTWEIGHT RUNTIME",
    desc: "Join Steam SDR lobbies & dedicated servers",
    tag: "CLIENT",
  },
  {
    id: "range",
    label: "FIRING RANGE",
    sublabel: "CANYONLANDS STAGING",
    desc: "Skip lobby · instant practice load",
    tag: "INSTANT",
  },
  {
    id: "dedicated",
    label: "DEDICATED SERVER",
    sublabel: "HEADLESS R5APEX_DS",
    desc: "Standalone server routed over Steam SDR",
    tag: "DEDI",
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  settings,
  status,
  launching,
  gameDirValid,
  updateInfo,
  syncing,
  syncProgress,
  onChangeMode,
  onLaunch,
  onStop,
  onSync,
  onCancelSync,
  onSelfUpdate,
  onNavigate,
}) => {
  const [modeMenuOpen, setModeMenuOpen] = useState(false);

  const activeMode =
    MODE_OPTIONS.find((m) => m.id === settings.launchMode) ?? MODE_OPTIONS[0];

  const isRunning =
    settings.launchMode === "dedicated"
      ? status.serverRunning
      : status.gameRunning;

  const shortRes =
    settings.resolution === "1920x1080"
      ? "1080P"
      : settings.resolution === "2560x1440"
      ? "1440P"
      : settings.resolution === "3440x1440"
      ? "UWQHD"
      : settings.resolution === "1280x720"
      ? "720P"
      : "NATIVE";

  const shortWin =
    settings.windowMode === "borderless"
      ? "BORDERLESS"
      : settings.windowMode === "windowed"
      ? "WINDOWED"
      : "FULLSCREEN";

  const fpsShort = settings.fpsCap === 0 ? "UNCAPPED" : `${settings.fpsCap} FPS`;

  const canInstallFromCdn = !gameDirValid && Boolean(updateInfo?.reachable);
  const hasGameUpdate =
    gameDirValid && Boolean(updateInfo?.reachable && updateInfo?.updateAvailable);
  const hasLauncherUpdate = Boolean(
    updateInfo?.reachable && updateInfo?.launcherUpdateAvailable
  );

  const branchLabel =
    settings.updateChannel !== "live" || Boolean(settings.channelPassword)
      ? `${settings.updateChannel.toUpperCase()}${
          settings.channelPassword ? " · PRIVATE" : ""
        }`
      : "LIVE";

  return (
    <section
      className="relative z-20 flex-1 min-h-0 flex flex-col justify-end p-6 sm:p-7"
      onClick={() => modeMenuOpen && setModeMenuOpen(false)}
    >
      {/* Bottom Row: Season 21 Lobby Layout — Left Launch Stack + Right Status & Utility Tiles */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4">
        {/* BOTTOM-LEFT: Iconic Season 21 Tactical Stack (Quick Strip -> Mode Selector Card -> READY CTA) */}
        <div
          className="w-full sm:w-[318px] space-y-2 relative"
          onClick={(e) => e.stopPropagation()}
        >
          {hasLauncherUpdate && !syncing && (
            <button
              onClick={onSelfUpdate}
              className="s21-hud-box w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[var(--ac2)] transition"
            >
              <span className="font-apex text-xs tracking-wider uppercase text-white flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5" style={{ color: "var(--ac2)" }} />
                Launcher Update Ready
              </span>
              <span className="font-apex text-[10px] tracking-widest uppercase text-white/60">
                Restart
              </span>
            </button>
          )}

          {/* Top Compact Bar (echoes "[✓] FILL SQUAD" bar above the mode card) */}
          <button
            onClick={() => onNavigate("settings", "display")}
            className="s21-hud-box w-full px-3 py-1.5 flex items-center justify-between text-[11px] hover:border-white/40 cursor-pointer transition"
          >
            <span className="font-apex tracking-[0.12em] uppercase text-white/85 flex items-center gap-2">
              <span className="s21-check on" style={{ width: 14, height: 14, minWidth: 14, minHeight: 14 }} />
              {shortWin} · {shortRes}
            </span>
            <span className="font-mono text-[10px] text-white/55">{fpsShort}</span>
          </button>

          {/* Mode Selector Card (echoes Season 21 "TRIOS / BROKEN MOON" card + bottom-right gear) */}
          <div className="s21-hud-box p-3.5 relative overflow-hidden">
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "linear-gradient(125deg, rgba(var(--ac-rgb), 0.16) 0%, transparent 58%)",
              }}
            />
            <div className="relative flex items-start justify-between gap-2">
              <button
                onClick={() => setModeMenuOpen((v) => !v)}
                className="flex-1 text-left cursor-pointer group"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-white/55 mb-2">
                  <span className="uppercase tracking-wider">
                    STEAM SDR · {branchLabel}
                  </span>
                  <ChevronUp
                    className={`w-3.5 h-3.5 text-white/65 transition-transform ${
                      modeMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </div>
                <div className="font-apex text-xl font-bold tracking-[0.08em] uppercase text-white leading-none group-hover:text-[var(--ac2)] transition">
                  {activeMode.label}
                </div>
                <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60 mt-1">
                  {settings.launchMode === "dedicated"
                    ? settings.dedicated.map.toUpperCase()
                    : settings.autoLoadMap && settings.launchMode !== "range"
                    ? settings.bootMap.toUpperCase()
                    : activeMode.sublabel}
                </div>
              </button>

              <button
                onClick={() => onNavigate("settings", "display")}
                className="mt-5 w-8 h-8 rounded-[2px] bg-white/[0.06] hover:bg-white/[0.15] border border-white/15 hover:border-[var(--ac2)] flex items-center justify-center text-white/80 hover:text-white cursor-pointer transition shrink-0"
                title="Launch Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Upward-Opening Sharp Season 21 Mode Menu */}
          {modeMenuOpen && (
            <div className="s21-pop absolute left-0 right-0 bottom-[168px] p-1.5 space-y-1 z-50">
              <div className="px-2.5 py-1 font-apex text-[10px] tracking-[0.2em] uppercase text-white/45">
                Select Launch Mode
              </div>
              {MODE_OPTIONS.map((opt, idx) => (
                <React.Fragment key={opt.id}>
                  {idx === 3 && <div className="my-1 border-t border-white/10" />}
                  <button
                    onClick={() => {
                      onChangeMode(opt.id);
                      setModeMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer border border-transparent transition ${
                      settings.launchMode === opt.id ? "seg-on" : ""
                    }`}
                  >
                    <div>
                      <div className="font-apex text-sm font-bold tracking-[0.1em] uppercase text-white">
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-white/50">{opt.desc}</div>
                    </div>
                    <span className="text-[10px] font-mono text-white/45">
                      {opt.tag}
                    </span>
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Primary Action Button (Iconic Season 21 READY button with bright orange-red bottom bar) */}
          {syncing ? (
            <button
              onClick={onCancelSync}
              className="s21-ready-btn w-full h-14 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <X className="w-4 h-4 text-[#fda29b]" />
              <span className="font-apex text-xl font-bold tracking-[0.22em] uppercase">
                CANCEL SYNC
              </span>
            </button>
          ) : isRunning ? (
            <button
              onClick={onStop}
              className="s21-ready-btn running w-full h-14 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current text-[var(--ac2)]" />
              <span className="font-apex text-xl font-bold tracking-[0.2em] uppercase text-[var(--ac2)]">
                RUNNING · STOP
              </span>
            </button>
          ) : canInstallFromCdn ? (
            <button
              onClick={onSync}
              className="s21-ready-btn update w-full h-14 flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--ac2)]" />
              <span className="font-apex text-xl font-bold tracking-[0.18em] uppercase">
                INSTALL
                {updateInfo && updateInfo.estimatedDownloadBytes > 0
                  ? ` · ${fmtSize(updateInfo.estimatedDownloadBytes)}`
                  : ""}
              </span>
            </button>
          ) : hasGameUpdate ? (
            <div className="flex gap-1.5">
              <button
                onClick={onSync}
                className="s21-ready-btn update flex-1 h-14 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[var(--ac2)]" />
                <span className="font-apex text-xl font-bold tracking-[0.16em] uppercase">
                  UPDATE
                  {updateInfo && updateInfo.estimatedDownloadBytes > 0
                    ? ` · ${fmtSize(updateInfo.estimatedDownloadBytes)}`
                    : ""}
                </span>
              </button>
              <button
                onClick={onLaunch}
                disabled={launching}
                className="s21-util-btn w-12 h-14 flex items-center justify-center cursor-pointer shrink-0"
                title="Play local build without updating"
              >
                <Play className="w-4 h-4 fill-current" />
              </button>
            </div>
          ) : (
            <button
              onClick={onLaunch}
              disabled={launching || !gameDirValid}
              className="s21-ready-btn w-full h-14 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-current" />
              <span className="font-apex text-2xl font-bold tracking-[0.24em] uppercase">
                {launching
                  ? "LAUNCHING..."
                  : settings.launchMode === "dedicated"
                  ? "START SERVER"
                  : "PLAY"}
              </span>
            </button>
          )}
        </div>

        {/* BOTTOM-RIGHT: Live Download/Build Status + Season 21 Square Utility Icon Strip */}
        <div className="flex flex-col items-stretch sm:items-end gap-2.5 sm:w-[330px]">
          {syncing && syncProgress ? (
            <div className="s21-hud-box w-full p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-apex text-xs font-bold tracking-[0.14em] uppercase text-white truncate">
                  {syncProgress.message}
                </span>
                <span className="font-mono text-white font-semibold shrink-0">
                  {Math.round(syncProgress.percent)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${Math.max(2, Math.min(100, syncProgress.percent))}%`,
                    background:
                      "linear-gradient(90deg, var(--action) 0%, var(--ac2) 100%)",
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-white/55">
                <span>
                  {syncProgress.bytesTotal > 0
                    ? `${fmtSize(syncProgress.bytesDone)} / ${fmtSize(
                        syncProgress.bytesTotal
                      )}`
                    : `${syncProgress.filesDone} / ${syncProgress.filesTotal} files`}
                </span>
                <span>
                  {syncProgress.bytesPerSec > 0
                    ? `${fmtSize(syncProgress.bytesPerSec)}/s`
                    : syncProgress.stage.toUpperCase()}
                </span>
              </div>
            </div>
          ) : !gameDirValid && !canInstallFromCdn ? (
            <div className="s21-hud-box w-full px-3.5 py-2.5 border-l-2 border-l-[#f59e0b] text-[11px] text-[#fcd37a]">
              Game not installed in this folder — connect to download or place{" "}
              <span className="font-mono">launcher.exe</span> in your Skyhook folder.
            </div>
          ) : (
            <div className="s21-hud-box px-3.5 py-2 flex items-center justify-between gap-4 text-[11px]">
              <div>
                <div className="font-apex text-[10px] tracking-[0.2em] uppercase text-white/45">
                  Build Status
                </div>
                <div className="font-apex text-xs font-bold tracking-[0.1em] uppercase text-white mt-0.5">
                  {updateInfo?.reachable
                    ? !gameDirValid
                      ? `Ready to Install · ${updateInfo.remoteBuild}`
                      : updateInfo.updateAvailable
                      ? `Update Ready · ${updateInfo.remoteBuild}`
                      : `Up to Date · ${updateInfo.remoteBuild}`
                    : "Local Season 03 Build"}
                </div>
              </div>
              <span
                className="w-2 h-2 rotate-45 shrink-0"
                style={{
                  background: !gameDirValid
                    ? "#f59e0b"
                    : updateInfo?.updateAvailable
                    ? "var(--ac)"
                    : "var(--ac2)",
                }}
              />
            </div>
          )}

          {/* 4 Iconic Square Utility Buttons (bottom-right of Season 21 lobby) */}
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => onNavigate("settings", "install")}
              className="s21-util-btn w-11 h-11 flex items-center justify-center cursor-pointer"
              title="Game Files & Updates"
            >
              <HardDrive className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("server")}
              className="s21-util-btn w-11 h-11 flex items-center justify-center cursor-pointer"
              title="Dedicated Server"
            >
              <Server className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("tools")}
              className="s21-util-btn w-11 h-11 flex items-center justify-center cursor-pointer"
              title="Tools & SQC Compiler"
            >
              <Terminal className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("settings", "display")}
              className="s21-util-btn w-11 h-11 flex items-center justify-center cursor-pointer"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
