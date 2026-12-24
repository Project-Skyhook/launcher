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
  { id: "home", label: "Home" },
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

  const isSubpage = activeTab !== "home";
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
      className="relative z-30 h-16 px-5 flex items-center justify-between gap-3 shrink-0 transition-colors duration-200"
      style={{
        background: isSubpage ? "rgba(9, 10, 16, 0.86)" : "transparent",
      }}
    >
      {/* Left: Brand Emblem */}
      <button
        onClick={() => onSelectTab("home")}
        className="flex items-center gap-2.5 cursor-pointer group"
      >
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center transition-transform group-hover:scale-105"
          style={{
            background: "var(--ac)",
            color: "var(--ac-fg)",
            boxShadow: "0 4px 16px var(--ac-glow)",
          }}
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L4.5 7.2v9.6L12 22l7.5-5.2V7.2L12 2zm0 3.3l4.6 3.2v7L12 18.7l-4.6-3.2v-7L12 5.3z" />
            <path d="M12 8.4l2.4 1.7v3.8L12 15.6l-2.4-1.7v-3.8L12 8.4z" />
          </svg>
        </div>
        <div className="text-left leading-none">
          <div className="text-xs font-extrabold tracking-[0.22em] uppercase text-white">
            Skyhook
          </div>
          <div className="text-[10px] tracking-widest uppercase text-white/45 mt-0.5">
            Season 03
          </div>
        </div>
      </button>

      {/* Center: Floating Glass Pill Nav */}
      <nav className="glass-pill rounded-full p-1 flex items-center gap-0.5 text-xs">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSteamPopOpen(false);
              onSelectTab(t.id);
            }}
            className={`nav-pill-btn px-4 py-1.5 rounded-full font-medium cursor-pointer ${
              activeTab === t.id ? "active" : ""
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Right: Steam Identity Pill + Frameless Window Controls */}
      <div className="flex items-center gap-2 text-xs relative">
        <button
          onClick={() => setSteamPopOpen((v) => !v)}
          className="glass-pill rounded-full pl-1.5 pr-3 py-1 flex items-center gap-2 hover:bg-white/10 cursor-pointer transition"
        >
          <span className="w-5 h-5 rounded-full bg-white/15 text-[10px] font-bold flex items-center justify-center text-white">
            {initial}
          </span>
          <span className="hidden sm:inline font-medium text-white/90 max-w-[110px] truncate">
            {steamInfo.personaName}
          </span>
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{
              background: steamInfo.detected ? "#32d583" : "#f5b942",
            }}
          />
        </button>

        {steamPopOpen && (
          <div className="absolute right-20 top-11 w-64 glass-pop rounded-xl p-3.5 text-xs space-y-2.5 z-50">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-white">
                {steamInfo.detected ? "Steam Ready" : "Steam Not Detected"}
              </div>
              <span
                className="text-[11px] font-mono"
                style={{ color: steamInfo.detected ? "#6ce9a6" : "#fcd37a" }}
              >
                {steamInfo.detected ? "SDR Auto" : "Offline"}
              </span>
            </div>
            {steamInfo.steamId ? (
              <div className="text-[11px] text-white/55 font-mono">
                ID: {steamInfo.steamId}
              </div>
            ) : (
              <div className="text-[11px] text-white/45">
                Start Steam to enable SDR matchmaking and Steam lobbies.
              </div>
            )}
            <div className="flex gap-1.5 pt-1">
              {steamInfo.steamId && (
                <button
                  onClick={handleCopyId}
                  className="sub-btn flex-1 py-1.5 rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy SteamID"}
                </button>
              )}
              <button
                onClick={() => setSteamPopOpen(false)}
                className="sub-btn px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-0.5 text-white/55">
          <button
            onClick={() => appWindow.minimize()}
            className="w-7 h-7 rounded-full hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => appWindow.toggleMaximize()}
            className="w-7 h-7 rounded-full hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => appWindow.close()}
            className="w-7 h-7 rounded-full hover:bg-[#e53e3e] hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
