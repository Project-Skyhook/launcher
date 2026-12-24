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
    <section className="relative z-20 flex-1 min-h-0 page-surface border-t border-white/10 flex flex-col">
      <div className="flex-1 overflow-y-auto thin-scroll p-6 sm:p-8 text-xs">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">
                Dedicated Server (<span className="font-mono text-base">r5apex_ds.exe</span>)
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Configure and run a headless Skyhook server routed automatically over Steam SDR.
              </p>
            </div>
            <span
              className="px-3 py-1 rounded-full text-[11px] font-medium border"
              style={{
                background: "rgba(50, 213, 131, 0.12)",
                borderColor: "rgba(50, 213, 131, 0.35)",
                color: "#6ce9a6",
              }}
            >
              Steam SDR Automatic · No Port Forwarding
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Left Column: Identity & Rotation */}
            <div className="md:col-span-7 panel-card rounded-2xl p-5 space-y-4">
              <div className="text-xs font-semibold text-white/85 pb-2.5 border-b border-white/10">
                Server Identity &amp; Rotation
              </div>

              <div className="space-y-1.5">
                <div className="text-white/60 font-medium">Server Name</div>
                <input
                  type="text"
                  value={ds.serverName}
                  onChange={(e) =>
                    onUpdateDedicated({ serverName: e.target.value })
                  }
                  className="field-inp w-full rounded-xl px-3.5 py-2.5"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-white/60 font-medium">Description</div>
                <input
                  type="text"
                  value={ds.description}
                  onChange={(e) =>
                    onUpdateDedicated({ description: e.target.value })
                  }
                  className="field-inp w-full rounded-xl px-3.5 py-2.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="text-white/60 font-medium">Starting Map</div>
                  <select
                    value={ds.map}
                    onChange={(e) => onUpdateDedicated({ map: e.target.value })}
                    className="field-inp w-full rounded-xl px-3 py-2.5 font-mono text-[11px]"
                  >
                    {maps.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <div className="text-white/60 font-medium">Playlist</div>
                  <select
                    value={ds.playlist}
                    onChange={(e) =>
                      onUpdateDedicated({ playlist: e.target.value })
                    }
                    className="field-inp w-full rounded-xl px-3 py-2.5 font-mono text-[11px]"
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
                <div className="text-white/60 font-medium">
                  Extra Server Arguments
                </div>
                <input
                  type="text"
                  value={ds.extraArgs}
                  onChange={(e) =>
                    onUpdateDedicated({ extraArgs: e.target.value })
                  }
                  placeholder="e.g. +sv_cheats 1"
                  className="field-inp w-full rounded-xl px-3.5 py-2 font-mono text-[11px]"
                />
              </div>
            </div>

            {/* Right Column: Capacity, Visibility & Process Options */}
            <div className="md:col-span-5 panel-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="text-xs font-semibold text-white/85 pb-2.5 border-b border-white/10">
                  Capacity &amp; Runtime
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-white/60 font-medium">
                      Max Players
                    </span>
                    <span className="font-mono font-semibold text-white">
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
                  <div className="text-white/60 font-medium">Visibility</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["offline", "unlisted", "public"] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => onUpdateDedicated({ visibility: v })}
                        className={`sub-btn py-2 rounded-xl cursor-pointer capitalize ${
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
                    className="w-full field-inp rounded-xl px-3.5 py-2.5 flex items-center justify-between cursor-pointer"
                  >
                    <span>Auto-Restart on Crash</span>
                    <span className={`sw ${ds.autoRestart ? "on" : ""}`} />
                  </button>
                  <button
                    onClick={() =>
                      onUpdateDedicated({ ansiColor: !ds.ansiColor })
                    }
                    className="w-full field-inp rounded-xl px-3.5 py-2.5 flex items-center justify-between cursor-pointer"
                  >
                    <span>ANSI Color Console</span>
                    <span className={`sw ${ds.ansiColor ? "on" : ""}`} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="panel-card rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <code className="font-mono text-[11px] text-white/65 truncate select-text">
              {serverCliPreview}
            </code>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(serverCliPreview).catch(() => {});
                onToast("Copied dedicated server CLI");
              }}
              className="sub-btn px-3 py-1 rounded-lg text-[11px] shrink-0 cursor-pointer flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
        </div>
      </div>

      {/* Footer Action Bar */}
      <div
        className="px-6 py-3 border-t border-white/10 flex items-center justify-between text-xs shrink-0"
        style={{ background: "rgba(0, 0, 0, 0.28)" }}
      >
        <span className="text-white/50">
          Status:{" "}
          {status.serverRunning ? (
            <span className="text-[#6ce9a6] font-semibold">
              Running (PID {status.serverPid})
            </span>
          ) : (
            <span className="text-white/80 font-medium">Idle</span>
          )}
        </span>

        {status.serverRunning ? (
          <button
            onClick={onStopServer}
            className="px-5 py-2 rounded-xl font-bold cursor-pointer flex items-center gap-2 text-white"
            style={{
              background: "#b92b27",
              border: "1px solid rgba(255,255,255,0.14)",
            }}
          >
            <Square className="w-3 h-3 fill-current" />
            Stop Dedicated Server
          </button>
        ) : (
          <button
            onClick={onStartServer}
            className="play-btn px-6 py-2 rounded-xl font-bold cursor-pointer flex items-center gap-2"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start Dedicated Server
          </button>
        )}
      </div>
    </section>
  );
};
