import React, { useState } from "react";
import {
  Play,
  Settings,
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
}[] = [
  {
    id: "gamesdk",
    label: "HOST & CLIENT",
    sublabel: "STEAM SDR · LISTEN HOST",
    desc: "Play and host Steam SDR lobbies",
  },
  {
    id: "client",
    label: "CLIENT ONLY",
    sublabel: "LIGHTWEIGHT CLIENT",
    desc: "Join lobbies and dedicated servers",
  },
  {
    id: "range",
    label: "FIRING RANGE",
    sublabel: "CANYONLANDS STAGING",
    desc: "Load directly into Firing Range",
  },
  {
    id: "dedicated",
    label: "DEDICATED SERVER",
    sublabel: "R5APEX_DS",
    desc: "Run headless server over Steam SDR",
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
      ? "3440×1440"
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

  const branchTag =
    settings.updateChannel !== "live" || Boolean(settings.channelPassword)
      ? settings.updateChannel.toUpperCase()
      : null;

  return (
    <section
      className="relative z-20 flex-1 min-h-0 flex flex-col justify-end p-6 sm:p-7"
      onClick={() => modeMenuOpen && setModeMenuOpen(false)}
    >
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4">
        {/* BOTTOM-LEFT: Authentic Apex Lobby Stack (Quick Bar -> Mode Card -> READY Button) */}
        <div
          className="w-full sm:w-[292px] space-y-2 relative"
          onClick={(e) => e.stopPropagation()}
        >
          {hasLauncherUpdate && !syncing && (
            <button
              onClick={onSelfUpdate}
              className="apex-hud w-full px-3 py-1.5 flex items-center justify-between text-xs cursor-pointer hover:border-white transition"
            >
              <span className="font-apex tracking-wider uppercase text-white">
                Launcher Update Available
              </span>
              <span className="text-[11px] text-white/65">Restart</span>
            </button>
          )}

          {/* Top Bar (Echoes "[✓] FILL SQUAD" bar above the mode card) */}
          <button
            onClick={() => onNavigate("settings", "display")}
            className="apex-hud w-full px-3 py-1.5 flex items-center justify-between text-[11px] cursor-pointer hover:border-white/75 transition"
          >
            <span className="font-apex text-[12px] font-semibold tracking-[0.08em] uppercase text-white flex items-center gap-2">
              <span
                className="apex-check on"
                style={{ width: 14, height: 14, minWidth: 14, minHeight: 14 }}
              />
              {shortWin} · {shortRes}
            </span>
            <span className="text-[11px] text-white/65">{fpsShort}</span>
          </button>

          {/* Mode Selector Card (Echoes "TRIOS / BROKEN MOON" card with plain white gear) */}
          <div className="apex-hud px-3.5 py-3 flex items-end justify-between gap-2 min-h-[82px]">
            <button
              onClick={() => setModeMenuOpen((v) => !v)}
              className="flex-1 text-left cursor-pointer group"
            >
              <div className="flex items-center justify-between text-[10px] tracking-[0.1em] uppercase text-white/60 mb-3">
                <span>{branchTag ? `BRANCH · ${branchTag}` : "STEAM SDR"}</span>
                {updateInfo?.reachable && (
                  <span className="font-mono text-white/50">
                    {updateInfo.remoteBuild}
                  </span>
                )}
              </div>
              <div className="font-apex text-[22px] font-bold tracking-[0.04em] uppercase text-white leading-none group-hover:text-white/85 transition">
                {activeMode.label}
              </div>
              <div className="font-apex text-[11.5px] tracking-[0.08em] uppercase text-white/65 mt-1">
                {settings.launchMode === "dedicated"
                  ? settings.dedicated.map.toUpperCase()
                  : settings.autoLoadMap && settings.launchMode !== "range"
                  ? settings.bootMap.toUpperCase()
                  : activeMode.sublabel}
              </div>
            </button>

            <button
              onClick={() => onNavigate("settings", "display")}
              className="p-1 text-white/85 hover:text-white cursor-pointer transition shrink-0"
              title="Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>

          {/* Upward Mode Picker */}
          {modeMenuOpen && (
            <div className="apex-menu-pop absolute left-0 right-0 bottom-[164px] py-1 z-50">
              {MODE_OPTIONS.map((opt, idx) => (
                <React.Fragment key={opt.id}>
                  {idx === 3 && <div className="my-1 border-t border-white/10" />}
                  <button
                    onClick={() => {
                      onChangeMode(opt.id);
                      setModeMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left flex items-center justify-between cursor-pointer border-l-2 transition ${
                      settings.launchMode === opt.id
                        ? "bg-white/12 border-l-white text-white"
                        : "border-l-transparent text-white/75 hover:bg-white/[0.07] hover:text-white"
                    }`}
                  >
                    <div>
                      <div className="font-apex text-[14px] font-bold tracking-[0.06em] uppercase">
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-white/50">{opt.desc}</div>
                    </div>
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Primary READY / PLAY CTA */}
          {syncing ? (
            <button
              onClick={onCancelSync}
              className="apex-ready-btn w-full h-14 flex items-center justify-center cursor-pointer"
            >
              <span className="font-apex text-[22px] font-bold tracking-[0.14em] uppercase pb-1">
                CANCEL
              </span>
            </button>
          ) : isRunning ? (
            <button
              onClick={onStop}
              className="apex-ready-btn running w-full h-14 flex items-center justify-center cursor-pointer"
            >
              <span className="font-apex text-[22px] font-bold tracking-[0.14em] uppercase pb-1">
                STOP GAME
              </span>
            </button>
          ) : canInstallFromCdn ? (
            <button
              onClick={onSync}
              className="apex-ready-btn update w-full h-14 flex items-center justify-center cursor-pointer"
            >
              <span className="font-apex text-[21px] font-bold tracking-[0.12em] uppercase pb-1">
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
                className="apex-ready-btn update flex-1 h-14 flex items-center justify-center cursor-pointer"
              >
                <span className="font-apex text-[20px] font-bold tracking-[0.12em] uppercase pb-1">
                  UPDATE
                  {updateInfo && updateInfo.estimatedDownloadBytes > 0
                    ? ` · ${fmtSize(updateInfo.estimatedDownloadBytes)}`
                    : ""}
                </span>
              </button>
              <button
                onClick={onLaunch}
                disabled={launching}
                className="apex-tile-btn w-12 h-14 flex items-center justify-center cursor-pointer shrink-0"
                title="Play without updating"
              >
                <Play className="w-4 h-4 fill-current" />
              </button>
            </div>
          ) : (
            <button
              onClick={onLaunch}
              disabled={launching || !gameDirValid}
              className="apex-ready-btn w-full h-14 flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <span className="font-apex text-[24px] font-bold tracking-[0.16em] uppercase pb-1">
                {launching
                  ? "LAUNCHING"
                  : settings.launchMode === "dedicated"
                  ? "START SERVER"
                  : "PLAY"}
              </span>
            </button>
          )}
        </div>

        {/* BOTTOM-RIGHT: Only show progress/alert when active + 4 Clean Square Utility Tiles */}
        <div className="flex flex-col items-stretch sm:items-end gap-2.5 sm:w-[320px]">
          {syncing && syncProgress && (
            <div className="apex-hud w-full p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-white/90 truncate">{syncProgress.message}</span>
                <span className="font-mono text-white shrink-0">
                  {Math.round(syncProgress.percent)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/15 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(2, Math.min(100, syncProgress.percent))}%`,
                    background: "var(--action)",
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-white/55">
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
                    : syncProgress.stage}
                </span>
              </div>
            </div>
          )}

          {!syncing && !gameDirValid && !canInstallFromCdn && (
            <div className="apex-hud w-full px-3 py-2 border-l-2 border-l-[#f59e0b] text-xs text-white/80">
              No game install found in this folder.
            </div>
          )}

          {/* 4 Square Lobby Utility Icons (Matches Season 21 bottom-right cluster) */}
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => onNavigate("settings", "install")}
              className="apex-tile-btn w-10 h-10 flex items-center justify-center cursor-pointer"
              title="Game Files & Updates"
            >
              <HardDrive className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("server")}
              className="apex-tile-btn w-10 h-10 flex items-center justify-center cursor-pointer"
              title="Dedicated Server"
            >
              <Server className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("tools")}
              className="apex-tile-btn w-10 h-10 flex items-center justify-center cursor-pointer"
              title="Tools & Logs"
            >
              <Terminal className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate("settings", "display")}
              className="apex-tile-btn w-10 h-10 flex items-center justify-center cursor-pointer"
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
