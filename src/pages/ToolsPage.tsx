import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, Copy, RefreshCw } from "lucide-react";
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
    setOutputTitle("skyhook-sqc");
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
    <section className="relative z-20 flex-1 min-h-0 apex-page-bg flex flex-col">
      <div className="flex-1 overflow-y-auto thin-scroll px-6 py-6 text-xs">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="space-y-1">
            <div className="apex-section-head">Folders</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              {[
                ["Game Root", ""],
                ["VScripts", "platform\\scripts\\vscripts"],
                ["System Cfg", "platform\\cfg\\system"],
                ["Logs", "platform\\logs"],
              ].map(([label, sub]) => (
                <button
                  key={label}
                  onClick={() => onOpenFolder(sub)}
                  className="apex-btn py-2 px-3 text-left cursor-pointer flex items-center justify-between text-xs"
                >
                  <span>{label}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-white/45" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="apex-section-head">Script Compiler</div>
            <div className="apex-row">
              <div>
                <div className="text-[13px] text-white/95 font-medium">
                  skyhook-sqc (3-VM Compile Check)
                </div>
                <div className="text-[11px] text-white/45">
                  Compile SERVER, CLIENT, and UI Squirrel scripts offline
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={loadLatestLog}
                  className="apex-btn px-3 py-1.5 text-[11px] font-apex tracking-[0.1em] uppercase cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" />
                  Logs
                </button>
                <button
                  onClick={handleRunSqc}
                  disabled={runningSqc}
                  className="apex-cta px-4 py-1.5 text-[12px] cursor-pointer disabled:opacity-50"
                >
                  {runningSqc ? "Checking..." : "Run Check"}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="apex-section-head flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span>{outputTitle}</span>
                {logSummary?.found && outputTitle === "Latest Session Log" && (
                  <span className="font-mono text-[10px] text-white/40 normal-case tracking-normal">
                    {logSummary.folder.split("\\").pop()}
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(outputText).catch(() => {});
                  onToast("Copied output");
                }}
                className="text-white/60 hover:text-white cursor-pointer text-[11px] flex items-center gap-1 normal-case tracking-normal"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>
            <pre className="min-h-[240px] max-h-[340px] p-3.5 bg-black/55 border border-white/12 font-mono text-[11px] text-white/75 leading-relaxed overflow-auto thin-scroll m-0 whitespace-pre-wrap select-text">
              {outputText}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
};
