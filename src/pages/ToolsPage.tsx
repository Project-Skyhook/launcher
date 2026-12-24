import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, Copy, RefreshCw, Play } from "lucide-react";
import { SessionLogSummary, SqcResult } from "../types";

interface ToolsPageProps {
  gameDir: string;
  onOpenFolder: (subpath: string) => void;
  onToast: (msg: string) => void;
}

export const ToolsPage: React.FC<ToolsPageProps> = ({
  gameDir,
  onOpenFolder,
  onToast,
}) => {
  const [logSummary, setLogSummary] = useState<SessionLogSummary | null>(null);
  const [outputText, setOutputText] = useState<string>("Loading latest session log...");
  const [outputTitle, setOutputTitle] = useState<string>("Latest Session Log");
  const [runningSqc, setRunningSqc] = useState(false);

  const loadLatestLog = async () => {
    try {
      const res = await invoke<SessionLogSummary>("get_latest_session_log", {
        gameDir,
      });
      setLogSummary(res);
      setOutputTitle("Latest Session Log");
      setOutputText(res.summary);
    } catch (err) {
      setOutputText(String(err));
    }
  };

  useEffect(() => {
    loadLatestLog();
  }, [gameDir]);

  const handleRunSqc = async () => {
    setRunningSqc(true);
    setOutputTitle("skyhook-sqc (3-VM Compile)");
    setOutputText("Compiling SERVER, CLIENT, and UI VMs...");
    try {
      const res = await invoke<SqcResult>("run_sqc_check", { gameDir });
      setOutputText(res.output || "(no output)");
      onToast(
        res.ok
          ? "skyhook-sqc: PASS (0 errors)"
          : `skyhook-sqc: failed (exit ${res.exitCode})`
      );
    } catch (err) {
      setOutputText(String(err));
      onToast("skyhook-sqc not found");
    } finally {
      setRunningSqc(false);
    }
  };

  return (
    <section className="relative z-20 flex-1 min-h-0 s21-surface flex flex-col">
      <div className="flex-1 overflow-y-auto thin-scroll p-6 sm:p-8 text-xs">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="border-b border-white/12 pb-3">
            <h2 className="font-apex text-2xl font-bold tracking-[0.1em] uppercase text-white">
              Tools &amp; Diagnostics
            </h2>
            <p className="text-xs text-white/50 mt-0.5">
              Quick directory shortcuts, offline 3-VM script verification, and recent session logs.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Quick Folders */}
            <div className="md:col-span-4 panel-card p-5 space-y-3">
              <div className="font-apex text-sm tracking-[0.14em] uppercase font-bold text-white pb-2 border-b border-white/10">
                Quick Directories
              </div>
              <div className="space-y-2">
                {[
                  ["Game Folder", ""],
                  ["VScripts", "platform\\scripts\\vscripts"],
                  ["System Configs", "platform\\cfg\\system"],
                  ["Session Logs", "platform\\logs"],
                ].map(([label, sub]) => (
                  <button
                    key={label}
                    onClick={() => onOpenFolder(sub)}
                    className="sub-btn w-full py-2.5 px-3.5 text-left cursor-pointer flex items-center justify-between font-apex tracking-[0.1em] uppercase"
                  >
                    <span>{label}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-white/45" />
                  </button>
                ))}
              </div>
            </div>

            {/* Right: SQC + Output Viewer */}
            <div className="md:col-span-8 flex flex-col gap-5">
              <div className="panel-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-md">
                  <div className="flex items-center gap-2">
                    <span className="font-apex text-sm font-bold tracking-[0.1em] uppercase text-white">
                      Skyhook SQC · 3-VM Compiler
                    </span>
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] border"
                      style={{
                        background: "rgba(45, 212, 191, 0.12)",
                        borderColor: "rgba(45, 212, 191, 0.38)",
                        color: "var(--ac2)",
                      }}
                    >
                      ~0.6s
                    </span>
                  </div>
                  <p className="text-[11px] text-white/50">
                    Validate SERVER, CLIENT, and UI Squirrel scripts with full type checking before launching.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={loadLatestLog}
                    className="sub-btn px-3 py-2 cursor-pointer flex items-center gap-1.5 font-apex tracking-[0.1em] uppercase"
                    title="Reload latest session log"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Logs
                  </button>
                  <button
                    onClick={handleRunSqc}
                    disabled={runningSqc}
                    className="play-btn px-4 py-2 font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {runningSqc ? "Checking..." : "Run Check"}
                  </button>
                </div>
              </div>

              <div className="panel-card p-5 flex-1 flex flex-col gap-3 min-h-[220px]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-apex text-sm tracking-[0.12em] uppercase font-bold text-white">
                      {outputTitle}
                    </span>
                    {logSummary?.found && outputTitle === "Latest Session Log" && (
                      <span className="text-[10px] font-mono text-white/35 truncate max-w-[220px]">
                        {logSummary.folder.split("\\").pop()}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(outputText).catch(() => {});
                      onToast("Copied output to clipboard");
                    }}
                    className="text-white/60 hover:text-[var(--ac2)] cursor-pointer text-[11px] flex items-center gap-1 font-apex tracking-[0.1em] uppercase"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                </div>
                <pre className="flex-1 p-3.5 bg-black/55 border border-white/12 font-mono text-[11px] text-white/75 leading-relaxed overflow-auto thin-scroll m-0 whitespace-pre-wrap select-text">
                  {outputText}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
