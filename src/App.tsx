import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import skyhookBg from "./assets/skyhook-bg.jpg";
import { TopBar } from "./components/TopBar";
import { HomePage } from "./pages/HomePage";
import { SettingsPage } from "./pages/SettingsPage";
import { ServerPage } from "./pages/ServerPage";
import { ToolsPage } from "./pages/ToolsPage";
import {
  DEFAULT_SETTINGS,
  DedicatedSettings,
  GameValidation,
  LauncherSettings,
  LaunchMode,
  NavTab,
  ProcessStatus,
  SteamUserInfo,
} from "./types";

export const App: React.FC = () => {
  const [settings, setSettings] = useState<LauncherSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [settingsPane, setSettingsPane] = useState<string>("display");
  const [validation, setValidation] = useState<GameValidation | null>(null);
  const [cliPreview, setCliPreview] = useState<string>("");
  const [serverCliPreview, setServerCliPreview] = useState<string>("");
  const [status, setStatus] = useState<ProcessStatus>({
    gameRunning: false,
    gamePid: null,
    serverRunning: false,
    serverPid: null,
  });
  const [steamInfo, setSteamInfo] = useState<SteamUserInfo>({
    detected: false,
    personaName: "Steam",
    steamId: "",
  });
  const [launching, setLaunching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Load saved settings & Steam user info on boot
  useEffect(() => {
    (async () => {
      try {
        const s = await invoke<LauncherSettings>("load_settings");
        setSettings(s);
      } catch {
        setSettings(DEFAULT_SETTINGS);
      } finally {
        setLoaded(true);
      }
      try {
        const st = await invoke<SteamUserInfo>("get_steam_info");
        setSteamInfo(st);
      } catch {
        // ignore
      }
    })();
  }, []);

  // Persist settings + refresh validation & CLI previews whenever settings change
  useEffect(() => {
    if (!loaded) return;
    invoke("save_settings", { settings }).catch(() => {});
    invoke<GameValidation>("validate_game_dir", { gameDir: settings.gameDir })
      .then(setValidation)
      .catch(() => {});
    invoke<string>("preview_command", { settings, dedicated: false })
      .then(setCliPreview)
      .catch(() => {});
    invoke<string>("preview_command", { settings, dedicated: true })
      .then(setServerCliPreview)
      .catch(() => {});
  }, [settings, loaded]);

  // Poll live game/server PIDs
  useEffect(() => {
    const tick = () => {
      invoke<ProcessStatus>("get_process_status")
        .then(setStatus)
        .catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 1500);
    return () => window.clearInterval(id);
  }, []);

  // Esc returns to Home
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeTab !== "home") setActiveTab("home");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab]);

  const updateSettings = useCallback((patch: Partial<LauncherSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateDedicated = useCallback((patch: Partial<DedicatedSettings>) => {
    setSettings((prev) => ({
      ...prev,
      dedicated: { ...prev.dedicated, ...patch },
    }));
  }, []);

  const handleLaunch = async () => {
    setLaunching(true);
    try {
      if (settings.launchMode === "dedicated") {
        const pid = await invoke<number>("launch_dedicated_server", {
          settings,
        });
        showToast(`Started Dedicated Server (PID ${pid})`);
      } else {
        const pid = await invoke<number>("launch_game", { settings });
        showToast(`Launched Skyhook (PID ${pid})`);
      }
      const st = await invoke<ProcessStatus>("get_process_status");
      setStatus(st);
    } catch (err) {
      showToast(String(err));
    } finally {
      setLaunching(false);
    }
  };

  const handleStopGame = async () => {
    try {
      if (settings.launchMode === "dedicated") {
        await invoke("stop_dedicated_server");
        showToast("Stopped Dedicated Server");
      } else {
        await invoke("stop_game");
        showToast("Stopped Skyhook");
      }
      const st = await invoke<ProcessStatus>("get_process_status");
      setStatus(st);
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleStartDedicated = async () => {
    try {
      const pid = await invoke<number>("launch_dedicated_server", { settings });
      showToast(`Started Dedicated Server (PID ${pid})`);
      setStatus(await invoke<ProcessStatus>("get_process_status"));
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleStopDedicated = async () => {
    try {
      await invoke("stop_dedicated_server");
      showToast("Stopped Dedicated Server");
      setStatus(await invoke<ProcessStatus>("get_process_status"));
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleOpenFolder = async (subpath: string) => {
    const target = subpath ? `${settings.gameDir}\\${subpath}` : settings.gameDir;
    try {
      await invoke("open_folder", { path: target });
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleNavigate = (tab: NavTab, pane?: string) => {
    if (pane) setSettingsPane(pane);
    setActiveTab(tab);
  };

  const isSubpage = activeTab !== "home";

  return (
    <div
      data-accent={settings.accent}
      className="relative w-full h-screen flex flex-col overflow-hidden bg-[#08090d] text-[#f2f4f8]"
    >
      {/* Full-Bleed Key Art Background */}
      <div
        className="absolute inset-0 pointer-events-none transition-all duration-300"
        style={{
          filter: isSubpage ? "blur(16px) brightness(0.45)" : "none",
          transform: isSubpage ? "scale(1.05)" : "scale(1)",
        }}
      >
        <img
          src={skyhookBg}
          alt="Skyhook"
          className="w-full h-full object-cover object-center"
          draggable={false}
        />
        {/* Clean Edge Vignette + Bottom Gradient Scrim for Crisp Dock & Header Contrast */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(7,8,13,0.58) 0%, rgba(7,8,13,0.06) 24%, rgba(7,8,13,0.10) 58%, rgba(7,8,13,0.88) 100%)",
          }}
        />
      </div>

      {/* Persistent Top Floating Bar */}
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        steamInfo={steamInfo}
        onToast={showToast}
      />

      {/* Active Page */}
      {activeTab === "home" && (
        <HomePage
          settings={settings}
          status={status}
          launching={launching}
          gameDirValid={validation?.valid ?? true}
          onChangeMode={(mode: LaunchMode) => updateSettings({ launchMode: mode })}
          onLaunch={handleLaunch}
          onStop={handleStopGame}
          onNavigate={handleNavigate}
        />
      )}

      {activeTab === "settings" && (
        <SettingsPage
          settings={settings}
          activePane={settingsPane}
          validation={validation}
          cliPreview={cliPreview}
          onChangePane={setSettingsPane}
          onUpdate={updateSettings}
          onReset={() => {
            setSettings({ ...DEFAULT_SETTINGS, gameDir: settings.gameDir });
            showToast("Settings reset to defaults");
          }}
          onOpenFolder={handleOpenFolder}
          onBackHome={() => setActiveTab("home")}
          onLaunch={handleLaunch}
          onToast={showToast}
        />
      )}

      {activeTab === "server" && (
        <ServerPage
          settings={settings}
          validation={validation}
          status={status}
          serverCliPreview={serverCliPreview}
          onUpdateDedicated={updateDedicated}
          onStartServer={handleStartDedicated}
          onStopServer={handleStopDedicated}
          onToast={showToast}
        />
      )}

      {activeTab === "tools" && (
        <ToolsPage
          gameDir={settings.gameDir}
          onOpenFolder={handleOpenFolder}
          onToast={showToast}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-xl text-xs font-medium shadow-2xl glass-pop text-white">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
