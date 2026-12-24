import React, { useState } from "react";
import { Copy, Lock, RefreshCw, X } from "lucide-react";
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

const ACCENTS: { id: AccentId; name: string; swatch: string; bar: string }[] = [
  { id: "violet", name: "Upheaval", swatch: "#8b2fc9", bar: "#3ecfb2" },
  { id: "crimson", name: "Breakout", swatch: "#b91c1c", bar: "#e5e7eb" },
  { id: "cyan", name: "Shockwave", swatch: "#0e7490", bar: "#67e8f9" },
  { id: "amber", name: "Gold", swatch: "#b45309", bar: "#fbbf24" },
  { id: "mono", name: "Slate", swatch: "#4b5563", bar: "#ffffff" },
];

const SUBTABS = [
  { id: "display", label: "Video" },
  { id: "launch", label: "Launch" },
  { id: "developer", label: "Developer" },
  { id: "install", label: "Game Files" },
  { id: "appearance", label: "Theme" },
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

  /* Clean horizontal Apex settings row with Off/On toggle */
  const BoolRow = ({
    label,
    hint,
    value,
    onChange,
  }: {
    label: string;
    hint?: string;
    value: boolean;
    onChange: (next: boolean) => void;
  }) => (
    <div className="apex-row">
      <div className="flex items-baseline gap-2.5 min-w-0">
        <span className="text-[13px] text-white/90 font-medium">{label}</span>
        {hint && (
          <span className="text-[11px] font-mono text-white/40 truncate">
            {hint}
          </span>
        )}
      </div>
      <div className="flex shrink-0 w-36">
        <button
          onClick={() => onChange(false)}
          className={`apex-btn flex-1 py-1 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer ${
            !value ? "on" : ""
          }`}
        >
          Off
        </button>
        <button
          onClick={() => onChange(true)}
          className={`apex-btn flex-1 py-1 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer -ml-px ${
            value ? "on" : ""
          }`}
        >
          On
        </button>
      </div>
    </div>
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
    <section className="relative z-20 flex-1 min-h-0 apex-page-bg flex flex-col">
      {/* Apex Centered Angled Sub-Tab Bar */}
      <div className="flex justify-center shrink-0">
        <div className="apex-subbar">
          {SUBTABS.map((t) => (
            <button
              key={t.id}
              onClick={() => onChangePane(t.id)}
              className={`apex-subtab ${activePane === t.id ? "active" : ""}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto thin-scroll px-6 py-6 text-xs">
        <div className="max-w-3xl mx-auto space-y-6">
          {activePane === "display" && (
            <>
              <div className="space-y-1">
                <div className="apex-section-head">Display</div>
                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium">
                    Display Mode
                  </span>
                  <div className="flex w-72 shrink-0">
                    {(["fullscreen", "borderless", "windowed"] as WindowMode[]).map(
                      (wm, idx) => (
                        <button
                          key={wm}
                          onClick={() => onUpdate({ windowMode: wm })}
                          className={`apex-btn flex-1 py-1.5 text-[11px] font-apex tracking-[0.09em] uppercase cursor-pointer ${
                            idx > 0 ? "-ml-px" : ""
                          } ${settings.windowMode === wm ? "on" : ""}`}
                        >
                          {wm}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium">
                    Resolution
                  </span>
                  <select
                    value={settings.resolution}
                    onChange={(e) => onUpdate({ resolution: e.target.value })}
                    className="apex-input w-72 px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <option value="Native">Native</option>
                    <option value="1920x1080">1920 × 1080 (16:9)</option>
                    <option value="2560x1440">2560 × 1440 (16:9)</option>
                    <option value="3440x1440">3440 × 1440 (21:9)</option>
                    <option value="1280x720">1280 × 720</option>
                  </select>
                </div>

                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium">
                    Frame Rate Limit
                  </span>
                  <div className="flex items-center gap-3 w-72 shrink-0">
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={12}
                      value={settings.fpsCap}
                      onChange={(e) =>
                        onUpdate({ fpsCap: parseInt(e.target.value, 10) })
                      }
                      className="apex-range flex-1"
                    />
                    <span className="w-16 text-right font-mono text-xs text-white">
                      {settings.fpsCap === 0 ? "Uncapped" : settings.fpsCap}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="apex-section-head">Startup &amp; HUD</div>
                <BoolRow
                  label="Skip Intro Videos"
                  hint="-novid"
                  value={settings.skipIntro}
                  onChange={(v) => onUpdate({ skipIntro: v })}
                />
                <BoolRow
                  label="High Process Priority"
                  hint="-high"
                  value={settings.highPriority}
                  onChange={(v) => onUpdate({ highPriority: v })}
                />
                <BoolRow
                  label="Show FPS Counter"
                  hint="+cl_showfps 1"
                  value={settings.showFps}
                  onChange={(v) => onUpdate({ showFps: v })}
                />
                <BoolRow
                  label="Show Position & Velocity"
                  hint="+cl_showpos 1"
                  value={settings.showPos}
                  onChange={(v) => onUpdate({ showPos: v })}
                />
              </div>
            </>
          )}

          {activePane === "launch" && (
            <>
              <div className="space-y-1">
                <div className="apex-section-head">Direct Map Boot</div>
                <BoolRow
                  label="Auto-Load Map on Startup"
                  hint="Skip lobby"
                  value={settings.autoLoadMap}
                  onChange={(v) => onUpdate({ autoLoadMap: v })}
                />
                <div
                  className={`apex-row ${
                    settings.autoLoadMap ? "" : "opacity-40 pointer-events-none"
                  }`}
                >
                  <span className="text-[13px] text-white/90 font-medium">Map</span>
                  <select
                    value={settings.bootMap}
                    onChange={(e) => onUpdate({ bootMap: e.target.value })}
                    className="apex-input w-72 px-3 py-1.5 font-mono text-[11px]"
                  >
                    {maps.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  className={`apex-row ${
                    settings.autoLoadMap ? "" : "opacity-40 pointer-events-none"
                  }`}
                >
                  <span className="text-[13px] text-white/90 font-medium">
                    Playlist
                  </span>
                  <select
                    value={settings.bootPlaylist}
                    onChange={(e) => onUpdate({ bootPlaylist: e.target.value })}
                    className="apex-input w-72 px-3 py-1.5 font-mono text-[11px]"
                  >
                    {playlists.map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <div className="apex-section-head">Command Line</div>
                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium">
                    Extra Arguments
                  </span>
                  <input
                    type="text"
                    value={settings.extraArgs}
                    onChange={(e) => onUpdate({ extraArgs: e.target.value })}
                    placeholder="+sv_cheats 1 +togglebrowser"
                    className="apex-input w-80 px-3 py-1.5 font-mono text-[11px]"
                  />
                </div>
                <div className="px-3.5 py-2.5 bg-black/45 border border-white/10 flex items-center justify-between gap-3">
                  <code className="font-mono text-[11px] text-white/70 break-all select-text">
                    {cliPreview}
                  </code>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(cliPreview).catch(() => {});
                      onToast("Copied command line");
                    }}
                    className="apex-btn px-2.5 py-1 shrink-0 cursor-pointer flex items-center gap-1 text-[11px]"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                </div>
              </div>
            </>
          )}

          {activePane === "developer" && (
            <div className="space-y-1">
              <div className="apex-section-head">Console &amp; Developer Flags</div>
              <BoolRow
                label="External Console"
                hint="-wconsole"
                value={settings.externalConsole}
                onChange={(v) => onUpdate({ externalConsole: v })}
              />
              <BoolRow
                label="Developer Mode"
                hint="-dev (startup_dev.cfg)"
                value={settings.devMode}
                onChange={(v) => onUpdate({ devMode: v })}
              />
              <BoolRow
                label="SDK Dev Mode"
                hint="-devsdk"
                value={settings.devSdk}
                onChange={(v) => onUpdate({ devSdk: v })}
              />
              <BoolRow
                label="Allow Multiple Instances"
                hint="-multiple"
                value={settings.multipleInstances}
                onChange={(v) => onUpdate({ multipleInstances: v })}
              />
              <BoolRow
                label="Offline Mode"
                hint="-offline"
                value={settings.offlineMode}
                onChange={(v) => onUpdate({ offlineMode: v })}
              />
            </div>
          )}

          {activePane === "install" && (
            <>
              <div className="space-y-1">
                <div className="apex-section-head">Installation</div>
                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium shrink-0">
                    Game Folder
                  </span>
                  <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
                    <input
                      type="text"
                      value={settings.gameDir}
                      readOnly
                      className="apex-input flex-1 px-2.5 py-1 font-mono text-[11px] text-white/75 select-all"
                    />
                    <button
                      onClick={() => onOpenFolder("")}
                      className="apex-btn px-3 py-1 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                </div>
                <div className="apex-row">
                  <span className="text-[13px] text-white/90 font-medium shrink-0">
                    CDN Endpoint
                  </span>
                  <input
                    type="text"
                    value={settings.cdnUrl}
                    onChange={(e) => onUpdate({ cdnUrl: e.target.value })}
                    placeholder="https://skyhook.zeex64.com"
                    className="apex-input w-full max-w-md px-2.5 py-1 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="apex-section-head flex items-center justify-between">
                  <span>Branch &amp; Updates</span>
                  {updateInfo?.reachable && (
                    <span className="font-mono text-[11px] text-white/60 normal-case tracking-normal">
                      {updateInfo.channel} · {updateInfo.remoteBuild}
                    </span>
                  )}
                </div>

                <div className="apex-row flex-wrap">
                  <span className="text-[13px] text-white/90 font-medium">
                    Active Branch
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(["live", "beta"] as const).map((ch) => {
                      const active =
                        settings.updateChannel === ch &&
                        !(settings.channelPassword ?? "");
                      return (
                        <button
                          key={ch}
                          onClick={() => onSelectChannel(ch, "")}
                          className={`apex-btn px-3 py-1 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer ${
                            active ? "on" : ""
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
                          className={`apex-btn flex items-center text-[11px] ${
                            active ? "on" : ""
                          }`}
                        >
                          <button
                            onClick={() => onSelectChannel(u.name, u.password)}
                            className="px-2.5 py-1 cursor-pointer flex items-center gap-1 font-apex tracking-[0.08em] uppercase"
                          >
                            <Lock className="w-2.5 h-2.5" />
                            <span>{u.name}</span>
                          </button>
                          <button
                            onClick={() => onRemovePrivateChannel(u.name)}
                            className="px-1.5 py-1 opacity-60 hover:opacity-100 cursor-pointer"
                            title={`Remove "${u.name}"`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="apex-row flex-wrap">
                  <span className="text-[13px] text-white/90 font-medium">
                    Private Branch Code
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-md justify-end">
                    <input
                      type="text"
                      value={privBranch}
                      onChange={(e) => setPrivBranch(e.target.value)}
                      placeholder="branch"
                      className="apex-input w-28 px-2.5 py-1 font-mono text-[11px]"
                    />
                    <input
                      type="password"
                      value={privCode}
                      onChange={(e) => setPrivCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleUnlockSubmit();
                      }}
                      placeholder="access code"
                      className="apex-input flex-1 min-w-[110px] px-2.5 py-1 font-mono text-[11px]"
                    />
                    <button
                      onClick={handleUnlockSubmit}
                      disabled={
                        unlocking || !privBranch.trim() || !privCode.trim()
                      }
                      className="apex-btn px-3 py-1 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer disabled:opacity-40"
                    >
                      {unlocking ? "..." : "Unlock"}
                    </button>
                  </div>
                </div>

                {syncing && syncProgress && (
                  <div className="px-3.5 py-2.5 bg-black/45 border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-white/90 truncate pr-2">
                        {syncProgress.message}
                      </span>
                      <span className="font-mono text-white/80 shrink-0">
                        {syncProgress.bytesPerSec > 0
                          ? `${fmtSize(syncProgress.bytesPerSec)}/s · `
                          : ""}
                        {Math.round(syncProgress.percent)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-white/15 overflow-hidden">
                      <div
                        className="h-full transition-all duration-150"
                        style={{
                          width: `${Math.max(
                            2,
                            Math.min(100, syncProgress.percent)
                          )}%`,
                          background: "var(--action)",
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    onClick={onCheckUpdates}
                    disabled={checkingUpdates || syncing}
                    className="apex-btn px-3.5 py-1.5 text-[12px] font-apex tracking-[0.1em] uppercase cursor-pointer flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        checkingUpdates ? "animate-spin" : ""
                      }`}
                    />
                    {checkingUpdates ? "Checking" : "Check Updates"}
                  </button>

                  {!syncing ? (
                    <>
                      {updateInfo?.reachable && updateInfo.updateAvailable && (
                        <button
                          onClick={() => onSyncGame(false)}
                          className="apex-cta px-4 py-1.5 text-[12px] cursor-pointer"
                        >
                          {updateInfo.isInstalled
                            ? "Install Update"
                            : "Install Game"}
                        </button>
                      )}
                      <button
                        onClick={() => onSyncGame(true)}
                        disabled={!updateInfo?.reachable}
                        className="apex-btn px-3.5 py-1.5 text-[12px] font-apex tracking-[0.1em] uppercase cursor-pointer disabled:opacity-40"
                      >
                        Verify Files
                      </button>
                      {updateInfo?.reachable &&
                        updateInfo.launcherUpdateAvailable && (
                          <button
                            onClick={onSelfUpdate}
                            className="apex-btn px-3.5 py-1.5 text-[12px] font-apex tracking-[0.1em] uppercase cursor-pointer"
                          >
                            Update Launcher
                          </button>
                        )}
                    </>
                  ) : (
                    <button
                      onClick={onCancelSync}
                      className="apex-btn px-3.5 py-1.5 text-[12px] font-apex tracking-[0.1em] uppercase cursor-pointer text-[#fca5a5]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              {updateInfo?.reachable && updateInfo.depots.some((d) => d.optional) && (
                <div className="space-y-1">
                  <div className="apex-section-head">Optional Content</div>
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
                        <div key={d.depot} className="apex-row">
                          <button
                            onClick={() =>
                              !syncing && onToggleOptionalDepot(d.depot)
                            }
                            disabled={syncing}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer disabled:opacity-40"
                          >
                            <span className={`apex-check ${enabled ? "on" : ""}`} />
                            <div className="min-w-0">
                              <div className="text-[13px] text-white/95 font-medium flex items-center gap-2">
                                <span>{label}</span>
                                <span className="font-mono text-[11px] text-white/45">
                                  {fmtSize(d.compressedSize)}
                                </span>
                              </div>
                              <div className="text-[11px] text-white/45">
                                {d.installed
                                  ? enabled && d.needsUpdate
                                    ? "Installed · update available"
                                    : "Installed"
                                  : enabled
                                  ? "Selected · click Install Update to download"
                                  : "Not installed"}
                              </div>
                            </div>
                          </button>
                          {d.installed && !syncing && (
                            <button
                              onClick={() => onUninstallOptionalDepot(d.depot)}
                              className="apex-btn px-2.5 py-1 text-[11px] font-apex tracking-[0.08em] uppercase text-[#fca5a5] cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {updateInfo?.reachable && updateInfo.depots.length > 0 && (
                <div className="space-y-1">
                  <div className="apex-section-head">Depots</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                    {updateInfo.depots
                      .filter((d) => !d.optional)
                      .map((d) => (
                        <div
                          key={d.depot}
                          className="px-3 py-2 bg-[rgba(22,24,31,0.72)] border border-white/[0.06] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] text-white font-medium">
                              {d.depot}
                            </div>
                            <div className="text-[10px] text-white/45">
                              {fmtSize(d.compressedSize)}
                            </div>
                          </div>
                          <span
                            className="text-[10px] font-apex tracking-wider uppercase"
                            style={{
                              color: d.needsUpdate ? "#fbbf24" : "#4ade80",
                            }}
                          >
                            {d.needsUpdate ? "Update" : "OK"}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activePane === "appearance" && (
            <div className="space-y-1">
              <div className="apex-section-head">Season Accent</div>
              {ACCENTS.map((a) => {
                const active = settings.accent === a.id;
                return (
                  <button
                    key={a.id}
                    onClick={() => onUpdate({ accent: a.id })}
                    className={`apex-row w-full text-left cursor-pointer ${
                      active ? "!border-l-white !bg-white/[0.12]" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-5 h-5 shrink-0 border border-white/30"
                        style={{
                          background: `linear-gradient(135deg, ${a.swatch} 55%, ${a.bar} 55%)`,
                        }}
                      />
                      <span className="text-[13px] text-white font-medium">
                        {a.name}
                      </span>
                    </div>
                    <span className={`apex-check ${active ? "on" : ""}`} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Apex-style Minimal Bottom Keybind Footer */}
      <footer className="px-6 py-2.5 border-t border-white/12 bg-[rgba(10,11,15,0.86)] flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackHome}
            className="flex items-center gap-2 text-white/80 hover:text-white cursor-pointer transition"
          >
            <span className="apex-keycap">ESC</span>
            <span>Back</span>
          </button>
          <button
            onClick={onReset}
            className="text-white/55 hover:text-white cursor-pointer transition"
          >
            Reset to Defaults
          </button>
        </div>

        <button
          onClick={onLaunch}
          disabled={!validation?.valid}
          className="apex-cta px-5 py-1.5 text-[13px] cursor-pointer disabled:opacity-40"
        >
          Play
        </button>
      </footer>
    </section>
  );
};
