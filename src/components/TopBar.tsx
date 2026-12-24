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
      className="apex-topbar relative z-30 h-12 px-4 flex items-center justify-between gap-3 shrink-0"
    >
      {/* Left: Flat Apex-style Season Emblem + Title */}
      <button
        onClick={() => onSelectTab("home")}
        className="flex items-center gap-3 cursor-pointer group"
      >
        <svg
          className="w-8 h-8 shrink-0"
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points="18,2 34,18 18,34 2,18"
            fill="rgba(18, 20, 26, 0.92)"
            stroke="var(--ac-bar)"
            strokeWidth="1.5"
          />
          <path
            d="M18 9L11 24.5h3.4l3.6-8 3.6 8H25L18 9zm0 10.2l-1.8 3.8h3.6L18 19.2z"
            fill="#ffffff"
          />
        </svg>

        <div className="text-left leading-none">
          <div className="font-apex text-[10px] font-semibold tracking-[0.18em] uppercase text-white/65">
            Season 03
          </div>
          <div
            className="font-apex text-[17px] font-bold tracking-[0.09em] uppercase leading-tight"
            style={{ color: "var(--ac-text)" }}
          >
            SKYHOOK
          </div>
        </div>
      </button>

      {/* Center: Clean Apex Navigation Tabs */}
      <nav className="h-full flex items-stretch">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSteamPopOpen(false);
              onSelectTab(t.id);
            }}
            className={`apex-nav-tab ${activeTab === t.id ? "active" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Right: Minimal Steam Readout + Flat Window Controls */}
      <div className="flex items-center gap-3 text-xs relative">
        <button
          onClick={() => setSteamPopOpen((v) => !v)}
          className="flex items-center gap-2 px-1.5 py-1 hover:bg-white/10 cursor-pointer transition"
          title="Steam Account"
        >
          <span
            className="w-2 h-2 shrink-0"
            style={{
              background: steamInfo.detected ? "#4ade80" : "#f59e0b",
            }}
          />
          <span className="hidden sm:inline text-[12px] text-white/85 font-medium max-w-[120px] truncate">
            {steamInfo.personaName}
          </span>
        </button>

        {steamPopOpen && (
          <div className="apex-menu-pop absolute right-24 top-10 w-64 p-3.5 text-xs space-y-2.5 z-50">
            <div className="flex items-center justify-between">
              <div className="font-apex text-sm tracking-wider uppercase font-bold text-white">
                {steamInfo.detected ? "Steam Connected" : "Steam Offline"}
              </div>
              <span className="text-[11px] text-white/55">
                {steamInfo.detected ? "SDR Ready" : "Not running"}
              </span>
            </div>
            {steamInfo.steamId ? (
              <div className="text-[11px] text-white/65 font-mono">
                {steamInfo.steamId}
              </div>
            ) : (
              <div className="text-[11px] text-white/55">
                Start Steam for SDR lobbies and multiplayer.
              </div>
            )}
            <div className="flex gap-1.5 pt-1">
              {steamInfo.steamId && (
                <button
                  onClick={handleCopyId}
                  className="apex-btn flex-1 py-1.5 cursor-pointer flex items-center justify-center gap-1.5"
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
                className="apex-btn px-3 py-1.5 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        <div className="w-px h-4 bg-white/15" />

        <div className="flex items-center text-white/65">
          <button
            onClick={() => appWindow.minimize()}
            className="w-7 h-7 hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => appWindow.toggleMaximize()}
            className="w-7 h-7 hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => appWindow.close()}
            className="w-7 h-7 hover:bg-[#da2e26] hover:text-white flex items-center justify-center cursor-pointer transition"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
