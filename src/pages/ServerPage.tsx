import React from "react";
import { Copy } from "lucide-react";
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
    <section className="relative z-20 flex-1 min-h-0 apex-page-bg flex flex-col">
      <div className="flex-1 overflow-y-auto thin-scroll px-6 py-6 text-xs">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="space-y-1">
            <div className="apex-section-head flex items-center justify-between">
              <span>Dedicated Server (r5apex_ds.exe)</span>
              <span className="font-mono text-[11px] text-white/55 normal-case tracking-normal">
                Steam SDR
              </span>
            </div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Server Name
              </span>
              <input
                type="text"
                value={ds.serverName}
                onChange={(e) =>
                  onUpdateDedicated({ serverName: e.target.value })
                }
                className="apex-input w-80 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Description
              </span>
              <input
                type="text"
                value={ds.description}
                onChange={(e) =>
                  onUpdateDedicated({ description: e.target.value })
                }
                className="apex-input w-80 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Starting Map
              </span>
              <select
                value={ds.map}
                onChange={(e) => onUpdateDedicated({ map: e.target.value })}
                className="apex-input w-80 px-3 py-1.5 font-mono text-[11px]"
              >
                {maps.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Playlist
              </span>
              <select
                value={ds.playlist}
                onChange={(e) =>
                  onUpdateDedicated({ playlist: e.target.value })
                }
                className="apex-input w-80 px-3 py-1.5 font-mono text-[11px]"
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
            <div className="apex-section-head">Capacity &amp; Runtime</div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Max Players
              </span>
              <div className="flex items-center gap-3 w-80 shrink-0">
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
                  className="apex-range flex-1"
                />
                <span className="w-14 text-right font-mono text-xs text-white">
                  {ds.maxPlayers} / 60
                </span>
              </div>
            </div>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Visibility
              </span>
              <div className="flex w-80 shrink-0">
                {(["offline", "unlisted", "public"] as const).map((v, idx) => (
                  <button
                    key={v}
                    onClick={() => onUpdateDedicated({ visibility: v })}
                    className={`apex-btn flex-1 py-1.5 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer ${
                      idx > 0 ? "-ml-px" : ""
                    } ${ds.visibility === v ? "on" : ""}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() =>
                onUpdateDedicated({ autoRestart: !ds.autoRestart })
              }
              className="apex-row w-full text-left cursor-pointer"
            >
              <span className="text-[13px] text-white/90 font-medium">
                Auto-Restart on Crash
              </span>
              <span className={`apex-check ${ds.autoRestart ? "on" : ""}`} />
            </button>

            <button
              onClick={() => onUpdateDedicated({ ansiColor: !ds.ansiColor })}
              className="apex-row w-full text-left cursor-pointer"
            >
              <span className="text-[13px] text-white/90 font-medium">
                ANSI Color Console
              </span>
              <span className={`apex-check ${ds.ansiColor ? "on" : ""}`} />
            </button>

            <div className="apex-row">
              <span className="text-[13px] text-white/90 font-medium">
                Extra Arguments
              </span>
              <input
                type="text"
                value={ds.extraArgs}
                onChange={(e) =>
                  onUpdateDedicated({ extraArgs: e.target.value })
                }
                placeholder="+sv_cheats 1"
                className="apex-input w-80 px-3 py-1.5 font-mono text-[11px]"
              />
            </div>

            <div className="px-3.5 py-2.5 bg-black/45 border border-white/10 flex items-center justify-between gap-3">
              <code className="font-mono text-[11px] text-white/70 truncate select-text">
                {serverCliPreview}
              </code>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(serverCliPreview).catch(() => {});
                  onToast("Copied dedicated server CLI");
                }}
                className="apex-btn px-2.5 py-1 text-[11px] shrink-0 cursor-pointer flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="px-6 py-2.5 border-t border-white/12 bg-[rgba(10,11,15,0.86)] flex items-center justify-between text-xs shrink-0">
        <span className="text-white/60">
          Status:{" "}
          {status.serverRunning ? (
            <span className="text-[#4ade80] font-medium">
              Running (PID {status.serverPid})
            </span>
          ) : (
            <span className="text-white/85">Stopped</span>
          )}
        </span>

        {status.serverRunning ? (
          <button
            onClick={onStopServer}
            className="apex-cta px-5 py-1.5 text-[13px] cursor-pointer"
          >
            Stop Server
          </button>
        ) : (
          <button
            onClick={onStartServer}
            className="apex-cta px-5 py-1.5 text-[13px] cursor-pointer"
          >
            Start Server
          </button>
        )}
      </footer>
    </section>
  );
};
