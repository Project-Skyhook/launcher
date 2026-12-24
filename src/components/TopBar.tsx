import React, { useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X, Copy, Check } from "lucide-react";
import { NavTab, SteamUserInfo } from "../types";

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  steamInfo: SteamUserInfo;
  onToast: (msg: string) => void;
}

const TABS: { id: NavTab; label: string }[] = [
  { id: "home", label: "Play" },
  { id: "settings", label: "Settings" },
  { id: "server", label: "Server" },
  { id: "tools", label: "Tools" },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  steamInfo,
  onToast,
}) => {
  const [steamPopOpen, setSteamPopOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const appWindow = getCurrentWindow();

  const initial = (steamInfo.personaName || "S").charAt(0).toUpperCase();

  const handleCopyId = () => {
    if (!steamInfo.steamId) return;
    navigator.clipboard?.writeText(steamInfo.steamId).catch(() => {});
    setCopied(true);
    onToast(`Copied SteamID (${steamInfo.steamId})`);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <header
      data-tauri-drag-region
      className="s21-topbar relative z-30 h-14 px-4 flex items-center justify-between gap-3 shrink-0"
    >
      {/* Left: Season 21 Upheaval Diamond Crest + Brand Title */}
      <button
        onClick={() => onSelectTab("home")}
        className="flex items-center gap-3.5 cursor-pointer group pl-1"
      >
        <div className="relative w-9 h-9 flex items-center justify-center shrink-0">
          <div
            className="absolute inset-1 rotate-45 transition-transform duration-200 group-hover:scale-105"
            style={{
              background:
                "linear-gradient(135deg, rgba(16,20,30,0.96) 0%, rgba(var(--ac-rgb),0.45) 100%)",
              border: "1.5px solid var(--ac2)",
              boxShadow: "0 0 14px rgba(var(--ac2-rgb), 0.35)",
            }}
          />
          <svg
            className="relative z-10 w-4 h-4 text-white"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2.5L4 19.5h3.8l4.2-9.2 4.2 9.2H20L12 2.5zm0 11.4l-2 4.2h4l-2-4.2z" />
          </svg>
        </div>

        <div className="text-left leading-none">
          <div className="font-apex text-[10px] font-semibold tracking-[0.26em] uppercase text-white/60">
            Season 03
          </div>
          <div
            className="font-apex text-lg font-bold tracking-[0.14em] uppercase mt-0.5 leading-none"
            style={{ color: "var(--ac2)" }}
          >
            SKYHOOK
          </div>
        </div>
      </button>

      {/* Center: Season 21 Full-Height Sharp Navigation Tabs */}
      <nav className="h-full flex items-stretch">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSteamPopOpen(false);
              onSelectTab(t.id);
            }}
            className={`s21-nav-tab ${activeTab === t.id ? "active" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Right: Compact Steam HUD Strip + Sharp Window Controls */}
      <div className="flex items-center gap-2 text-xs relative">
        <button
          onClick={() => setSteamPopOpen((v) => !v)}
          className="h-8 px-2.5 flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.10] border border-white/15 hover:border-white/30 rounded-[2px] cursor-pointer transition"
        >
          <span
            className="w-4 h-4 rounded-[1px] text-[10px] font-bold flex items-center justify-center text-[#090b10]"
            style={{ background: "var(--ac2)" }}
          >
            {initial}
          </span>
          <span className="hidden sm:inline font-apex tracking-wider uppercase text-white/90 max-w-[110px] truncate text-[12px]">
            {steamInfo.personaName}
          </span>
          <span
            className="w-1.5 h-1.5 rotate-45"
            style={{
              background: steamInfo.detected ? "#2dd4bf" : "#f59e0b",
            }}
          />
        </button>

        {steamPopOpen && (
          <div className="s21-pop absolute right-24 top-11 w-64 p-3.5 text-xs space-y-2.5 z-50">
            <div className="flex items-center justify-between">
              <div className="font-apex text-sm tracking-wider uppercase font-bold text-white">
                {steamInfo.detected ? "Steam Ready" : "Steam Offline"}
              </div>
              <span
                className="text-[10px] font-mono uppercase px-1.5 py-0.5 border"
                style={{
                  color: steamInfo.detected ? "#2dd4bf" : "#fcd37a",
                  borderColor: steamInfo.detected
                    ? "rgba(45,212,191,0.4)"
                    : "rgba(252,211,122,0.4)",
                }}
              >
                {steamInfo.detected ? "SDR Auto" : "Offline"}
              </span>
            </div>
            {steamInfo.steamId ? (
              <div className="text-[11px] text-white/60 font-mono">
                ID: {steamInfo.steamId}
              </div>
            ) : (
              <div className="text-[11px] text-white/50">
                Start Steam to enable SDR matchmaking and Steam lobbies.
              </div>
            )}
            <div className="flex gap-1.5 pt-1">
              {steamInfo.steamId && (
                <button
                  onClick={handleCopyId}
                  className="sub-btn flex-1 py-1.5 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? "Copied" : "Copy SteamID"}
                </button>
              )}
              <button
                onClick={() => setSteamPopOpen(false)}
                className="sub-btn px-3 py-1.5 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        <div className="w-px h-5 bg-white/15 mx-0.5" />

        <div className="flex items-center gap-0.5 text-white/60">
          <button
            onClick={() => appWindow.minimize()}
            className="w-7 h-7 rounded-[2px] hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => appWindow.toggleMaximize()}
            className="w-7 h-7 rounded-[2px] hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => appWindow.close()}
            className="w-7 h-7 rounded-[2px] hover:bg-[#dc2626] hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
