import React, { useState } from "react";
import {
  ChevronUp,
  Play,
  Square,
  Settings,
  Layers,
  Download,
  X,
  RefreshCw,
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
  desc: string;
  tag: string;
}[] = [
  {
    id: "gamesdk",
    label: "Host & Client",
    desc: "Full game + Steam SDR hosting",
    tag: "gamesdk",
  },
  {
    id: "client",
    label: "Client Only",
    desc: "Lightweight player runtime",
    tag: "client",
  },
  {
    id: "range",
    label: "Firing Range",
    desc: "Skip menu · instant practice",
    tag: "instant",
  },
  {
    id: "dedicated",
    label: "Dedicated Server",
    desc: "Headless r5apex_ds.exe host",
    tag: "dedi",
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
      ? "1080p"
      : settings.resolution === "2560x1440"
      ? "1440p"
      : settings.resolution === "3440x1440"
      ? "UWQHD"
      : settings.resolution === "1280x720"
      ? "720p"
      : "Native";

  const shortWin =
    settings.windowMode === "borderless"
      ? "Borderless"
      : settings.windowMode === "windowed"
      ? "Windowed"
      : "Fullscreen";

  const fpsShort = settings.fpsCap === 0 ? "Uncapped" : `${settings.fpsCap}`;
  const startLabel =
    settings.launchMode === "range"
      ? "Firing Range"
      : settings.launchMode === "dedicated"
      ? settings.dedicated.map
      : settings.autoLoadMap
      ? settings.bootMap
      : "Main Lobby";

  const canInstallFromCdn = !gameDirValid && Boolean(updateInfo?.reachable);
  const hasGameUpdate =
    gameDirValid && Boolean(updateInfo?.reachable && updateInfo?.updateAvailable);
  const hasLauncherUpdate = Boolean(
    updateInfo?.reachable && updateInfo?.launcherUpdateAvailable
  );

  return (
    <section
      className="relative z-20 flex-1 min-h-0 flex flex-col justify-end"
      onClick={() => modeMenuOpen && setModeMenuOpen(false)}
    >
      {/* Tasteful Hero Branding Positioned Above the Dark Foreground (keeps center Rift art completely unobstructed!) */}
      <div className="px-6 pb-5 text-center space-y-2">
        {hasLauncherUpdate && !syncing && (
          <div className="flex justify-center pb-1">
            <button
              onClick={onSelfUpdate}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium glass-pill text-white hover:bg-white/15 cursor-pointer transition"
            >
              <RefreshCw className="w-3 h-3" style={{ color: "var(--ac)" }} />
              <span>Launcher update ready — click to update &amp; restart</span>
            </button>
          </div>
        )}
        <div
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-semibold tracking-[0.24em] uppercase glass-pill pointer-events-none"
          style={{ color: "var(--ac)" }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: "var(--ac)" }}
          />
          Season 03 · Steam SDR
          {(settings.updateChannel !== "live" || Boolean(settings.channelPassword)) && (
            <span className="text-white/70">
              · {settings.updateChannel}
              {settings.channelPassword ? " (private)" : ""}
            </span>
          )}
        </div>
        <h1
          className="text-5xl sm:text-6xl font-black tracking-tight text-white leading-none pointer-events-none"
          style={{ textShadow: "0 10px 36px rgba(0,0,0,0.85)" }}
        >
          SKYHOOK
        </h1>
        {!gameDirValid && !canInstallFromCdn && (
          <div className="text-xs text-[#fcd37a] font-medium pointer-events-none">
            Game not installed in this folder — connect to download or place launcher.exe in your Skyhook folder.
          </div>
        )}
      </div>

      {/* Bottom Floating Glass Launch Dock */}
      <div className="pb-6 px-5 flex flex-col items-center gap-2 shrink-0">
        {/* Live Download / Patch / Verify Strip (only visible while syncing) */}
        {syncing && syncProgress && (
          <div className="glass-dock rounded-2xl px-4 py-2.5 w-full max-w-[690px] space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-white/90 font-medium truncate pr-3">
                {syncProgress.message}
              </span>
              <span className="font-mono text-white/70 shrink-0 flex items-center gap-2.5">
                {syncProgress.bytesPerSec > 0 && (
                  <span>{fmtSize(syncProgress.bytesPerSec)}/s</span>
                )}
                {syncProgress.bytesTotal > 0 && (
                  <span>
                    {fmtSize(syncProgress.bytesDone)} /{" "}
                    {fmtSize(syncProgress.bytesTotal)}
                  </span>
                )}
                <span className="text-white font-semibold">
                  {Math.round(syncProgress.percent)}%
                </span>
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.max(2, Math.min(100, syncProgress.percent))}%`,
                  background: "var(--ac)",
                }}
              />
            </div>
          </div>
        )}

        <div
          className="glass-dock rounded-2xl p-2 pl-4 flex items-center justify-between gap-3 w-full max-w-[690px] relative"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Left Cluster: Mode Menu + Video + Start Quick-Jump Pills */}
          <div className="flex items-center gap-3 text-xs min-w-0">
            <button
              onClick={() => setModeMenuOpen((v) => !v)}
              className="flex items-center gap-2.5 py-1.5 px-2.5 -ml-1.5 rounded-xl hover:bg-white/10 cursor-pointer transition text-left"
            >
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: "var(--ac-soft)",
                  border: "1px solid var(--ac-border)",
                  color: "var(--ac)",
                }}
              >
                <Layers className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-white/45 leading-none">
                  Launch Mode
                </div>
                <div className="font-semibold text-white flex items-center gap-1 mt-0.5 leading-tight">
                  <span>{activeMode.label}</span>
                  <ChevronUp
                    className={`w-3.5 h-3.5 text-white/55 transition-transform ${
                      modeMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </div>
            </button>

            <div className="hidden sm:block w-px h-7 bg-white/10" />

            <button
              onClick={() => onNavigate("settings", "display")}
              className="hidden sm:block text-left py-1 px-2 rounded-lg hover:bg-white/5 cursor-pointer transition"
            >
              <div className="text-[10px] uppercase tracking-wider text-white/45 leading-none">
                Video
              </div>
              <div className="font-medium text-white/90 mt-0.5 leading-tight">
                {shortWin} · {shortRes} · {fpsShort}
              </div>
            </button>

            <div className="hidden md:block w-px h-7 bg-white/10" />

            <button
              onClick={() =>
                onNavigate(
                  settings.launchMode === "dedicated" ? "server" : "settings",
                  "launch"
                )
              }
              className="hidden md:block text-left py-1 px-2 rounded-lg hover:bg-white/5 cursor-pointer transition max-w-[145px]"
            >
              <div className="text-[10px] uppercase tracking-wider text-white/45 leading-none">
                Start
              </div>
              <div className="font-medium text-white/90 mt-0.5 leading-tight truncate">
                {startLabel}
              </div>
            </button>
          </div>

          {/* Right Cluster: Settings Gear + Play/Update/Install/Stop CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate("settings", "display")}
              className="sub-btn w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer"
              title="Launch Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {syncing ? (
              <button
                onClick={onCancelSync}
                className="sub-btn h-10 px-5 rounded-xl text-xs font-bold tracking-[0.12em] uppercase flex items-center gap-2 cursor-pointer text-[#fda29b] border-[#fda29b]/35"
              >
                <X className="w-3.5 h-3.5" />
                <span>CANCEL</span>
              </button>
            ) : isRunning ? (
              <button
                onClick={onStop}
                className="h-10 px-6 rounded-xl text-xs font-extrabold tracking-[0.14em] uppercase flex items-center gap-2 cursor-pointer border transition"
                style={{
                  background: "rgba(50, 213, 131, 0.16)",
                  borderColor: "rgba(50, 213, 131, 0.45)",
                  color: "#6ce9a6",
                }}
              >
                <Square className="w-3 h-3 fill-current" />
                <span>RUNNING · STOP</span>
              </button>
            ) : canInstallFromCdn ? (
              <button
                onClick={onSync}
                className="play-btn h-10 px-6 rounded-xl text-xs font-extrabold tracking-[0.14em] uppercase flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  INSTALL
                  {updateInfo && updateInfo.estimatedDownloadBytes > 0
                    ? ` · ${fmtSize(updateInfo.estimatedDownloadBytes)}`
                    : ""}
                </span>
              </button>
            ) : hasGameUpdate ? (
              <>
                <button
                  onClick={onLaunch}
                  disabled={launching}
                  className="sub-btn w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer"
                  title="Play current local build without updating"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>
                <button
                  onClick={onSync}
                  className="play-btn h-10 px-6 rounded-xl text-xs font-extrabold tracking-[0.14em] uppercase flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    UPDATE
                    {updateInfo && updateInfo.estimatedDownloadBytes > 0
                      ? ` · ${fmtSize(updateInfo.estimatedDownloadBytes)}`
                      : ""}
                  </span>
                </button>
              </>
            ) : (
              <button
                onClick={onLaunch}
                disabled={launching}
                className="play-btn h-10 px-7 rounded-xl text-xs font-extrabold tracking-[0.16em] uppercase flex items-center gap-2 cursor-pointer disabled:opacity-70"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>
                  {launching
                    ? "LAUNCHING..."
                    : settings.launchMode === "dedicated"
                    ? "START"
                    : "PLAY"}
                </span>
              </button>
            )}
          </div>

          {/* Upward-Opening Mode Popover */}
          {modeMenuOpen && (
            <div className="absolute left-2 bottom-[68px] w-72 glass-pop rounded-2xl p-1.5 text-xs space-y-0.5 z-50">
              {MODE_OPTIONS.map((opt, idx) => (
                <React.Fragment key={opt.id}>
                  {idx === 3 && <div className="my-1 border-t border-white/10" />}
                  <button
                    onClick={() => {
                      onChangeMode(opt.id);
                      setModeMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl text-left hover:bg-white/10 flex items-center justify-between cursor-pointer border border-transparent ${
                      settings.launchMode === opt.id ? "seg-on" : ""
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-white">{opt.label}</div>
                      <div className="text-[11px] text-white/45">{opt.desc}</div>
                    </div>
                    <span className="text-[10px] font-mono text-white/45">
                      {opt.tag}
                    </span>
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
