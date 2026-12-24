import React from "react";
import { Copy, Play, Square } from "lucide-react";
import {
  DedicatedSettings,
  GameValidation,
  LauncherSettings,
  ProcessStatus,
} from "../types";

interface ServerPageProps {
  settings: LauncherSettings;
  validation: GameValidation | null;
  status: ProcessStatus;
  serverCliPreview: string;
  onUpdateDedicated: (patch: Partial<DedicatedSettings>) => void;
  onStartServer: () => void;
  onStopServer: () => void;
  onToast: (msg: string) => void;
}

export const ServerPage: React.FC<ServerPageProps> = ({
  settings,
  validation,
  status,
  serverCliPreview,
  onUpdateDedicated,
  onStartServer,
  onStopServer,
  onToast,
}) => {
  const ds = settings.dedicated;
  const maps = validation?.installedMaps ?? [
    "mp_rr_olympus",
    "mp_rr_desertlands_mu2",
    "mp_rr_canyonlands_mu1",
  ];
  const playlists = validation?.playlists ?? [
    "survival_dev",
    "survival_duos",
    "survival_solos",
    "custom_tdm",
  ];

  return (
    <section className="relative z-20 flex-1 min-h-0 s21-surface flex flex-col">
      <div className="flex-1 overflow-y-auto thin-scroll p-6 sm:p-8 text-xs">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-3">
            <div>
              <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
                Dedicated Server{" "}
                <span className="font-mono text-sm text-white/55 font-normal">
                  r5apex_ds.exe
                </span>
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Configure and run a headless Skyhook server routed automatically over Steam SDR.
              </p>
            </div>
            <span
              className="px-3 py-1 font-apex text-[11px] tracking-[0.14em] uppercase font-semibold border"
              style={{
                background: "rgba(45, 212, 191, 0.12)",
                borderColor: "rgba(45, 212, 191, 0.45)",
                color: "var(--ac2)",
              }}
            >
              Steam SDR Automatic · No Port Forwarding
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Left Column: Identity & Rotation */}
            <div className="md:col-span-7 panel-card p-5 space-y-4">
              <div className="font-apex text-sm tracking-[0.14em] uppercase font-bold text-white pb-2 border-b border-white/10">
                Server Identity &amp; Rotation
              </div>

              <div className="space-y-1.5">
                <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                  Server Name
                </div>
                <input
                  type="text"
                  value={ds.serverName}
                  onChange={(e) =>
                    onUpdateDedicated({ serverName: e.target.value })
                  }
                  className="field-inp w-full px-3.5 py-2.5"
                />
              </div>

              <div className="space-y-1.5">
                <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                  Description
                </div>
                <input
                  type="text"
                  value={ds.description}
                  onChange={(e) =>
                    onUpdateDedicated({ description: e.target.value })
                  }
                  className="field-inp w-full px-3.5 py-2.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                    Starting Map
                  </div>
                  <select
                    value={ds.map}
                    onChange={(e) => onUpdateDedicated({ map: e.target.value })}
                    className="field-inp w-full px-3 py-2.5 font-mono text-[11px]"
                  >
                    {maps.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                    Playlist
                  </div>
                  <select
                    value={ds.playlist}
                    onChange={(e) =>
                      onUpdateDedicated({ playlist: e.target.value })
                    }
                    className="field-inp w-full px-3 py-2.5 font-mono text-[11px]"
                  >
                    {playlists.map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                  Extra Server Arguments
                </div>
                <input
                  type="text"
                  value={ds.extraArgs}
                  onChange={(e) =>
                    onUpdateDedicated({ extraArgs: e.target.value })
                  }
                  placeholder="e.g. +sv_cheats 1"
                  className="field-inp w-full px-3.5 py-2 font-mono text-[11px]"
                />
              </div>
            </div>

            {/* Right Column: Capacity, Visibility & Process Options */}
            <div className="md:col-span-5 panel-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="font-apex text-sm tracking-[0.14em] uppercase font-bold text-white pb-2 border-b border-white/10">
                  Capacity &amp; Runtime
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                      Max Players
                    </span>
                    <span
                      className="font-mono font-semibold"
                      style={{ color: "var(--ac2)" }}
                    >
                      {ds.maxPlayers} / 60
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={60}
                    value={ds.maxPlayers}
                    onChange={(e) =>
                      onUpdateDedicated({
                        maxPlayers: parseInt(e.target.value, 10),
                      })
                    }
                    className="gd-range w-full"
                  />
                </div>

                <div className="space-y-2">
                  <div className="font-apex text-[11px] tracking-[0.14em] uppercase text-white/60">
                    Visibility
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["offline", "unlisted", "public"] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => onUpdateDedicated({ visibility: v })}
                        className={`sub-btn py-2 cursor-pointer font-apex tracking-[0.12em] uppercase ${
                          ds.visibility === v ? "seg-on" : ""
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    onClick={() =>
                      onUpdateDedicated({ autoRestart: !ds.autoRestart })
                    }
                    className="w-full field-inp px-3.5 py-2.5 flex items-center justify-between cursor-pointer hover:border-white/30"
                  >
                    <span className="font-apex tracking-[0.08em] uppercase">
                      Auto-Restart on Crash
                    </span>
                    <span
                      className={`s21-check ${ds.autoRestart ? "on" : ""}`}
                    />
                  </button>
                  <button
                    onClick={() =>
                      onUpdateDedicated({ ansiColor: !ds.ansiColor })
                    }
                    className="w-full field-inp px-3.5 py-2.5 flex items-center justify-between cursor-pointer hover:border-white/30"
                  >
                    <span className="font-apex tracking-[0.08em] uppercase">
                      ANSI Color Console
                    </span>
                    <span
                      className={`s21-check ${ds.ansiColor ? "on" : ""}`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="panel-card px-4 py-3 flex items-center justify-between gap-3">
            <code className="font-mono text-[11px] text-white/70 truncate select-text">
              {serverCliPreview}
            </code>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(serverCliPreview).catch(() => {});
                onToast("Copied dedicated server CLI");
              }}
              className="sub-btn px-3 py-1 text-[11px] shrink-0 cursor-pointer flex items-center gap-1 font-apex tracking-[0.1em] uppercase"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
        </div>
      </div>

      {/* Footer Action Bar */}
      <div
        className="px-6 py-3 border-t border-white/12 flex items-center justify-between text-xs shrink-0"
        style={{ background: "rgba(8, 10, 16, 0.72)" }}
      >
        <span className="font-apex tracking-[0.14em] uppercase text-white/55">
          Status:{" "}
          {status.serverRunning ? (
            <span className="font-bold" style={{ color: "var(--ac2)" }}>
              Running (PID {status.serverPid})
            </span>
          ) : (
            <span className="text-white/85 font-semibold">Idle</span>
          )}
        </span>

        {status.serverRunning ? (
          <button
            onClick={onStopServer}
            className="px-5 py-2 font-apex tracking-[0.14em] uppercase font-bold cursor-pointer flex items-center gap-2 text-white border border-white/25"
            style={{ background: "#b92b27" }}
          >
            <Square className="w-3 h-3 fill-current" />
            Stop Dedicated Server
          </button>
        ) : (
          <button
            onClick={onStartServer}
            className="play-btn px-6 py-2 font-bold cursor-pointer flex items-center gap-2"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start Dedicated Server
          </button>
        )}
      </div>
    </section>
  );
};
