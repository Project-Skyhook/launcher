import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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
  ProgressEvent,
  SteamUserInfo,
  SyncResult,
  UpdateCheckResult,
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
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<ProgressEvent | null>(null);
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

  // Subscribe to real-time depot sync progress events
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<ProgressEvent>("depot-progress", (evt) => {
      setSyncProgress(evt.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const refreshUpdates = useCallback(
    async (silent = true) => {
      if (!settings.cdnUrl.trim()) return;
      setCheckingUpdates(true);
      try {
        const res = await invoke<UpdateCheckResult>("check_updates", {
          gameDir: settings.gameDir,
          cdnUrl: settings.cdnUrl,
          channel: settings.updateChannel,
          channelPassword: settings.channelPassword ?? "",
          enabledOptionalDepots: settings.enabledOptionalDepots ?? [],
        });
        setUpdateInfo(res);
        if (!silent) {
          if (!res.reachable) {
            showToast("No published channel found yet on CDN");
          } else if (res.updateAvailable) {
            showToast(`Update available (${res.remoteBuild})`);
          } else {
            showToast(`Up to date (${res.remoteBuild})`);
          }
        }
      } catch (err) {
        if (!silent) showToast(String(err));
      } finally {
        setCheckingUpdates(false);
      }
    },
    [
      settings.gameDir,
      settings.cdnUrl,
      settings.updateChannel,
      settings.channelPassword,
      settings.enabledOptionalDepots,
      showToast,
    ]
  );

  // Auto-check updates when settings load or channel/dir/optional depots change
  useEffect(() => {
    if (!loaded) return;
    refreshUpdates(true);
  }, [
    loaded,
    settings.gameDir,
    settings.cdnUrl,
    settings.updateChannel,
    settings.channelPassword,
    settings.enabledOptionalDepots,
    refreshUpdates,
  ]);

  const handleSyncGame = useCallback(
    async (forceVerify: boolean) => {
      if (syncing) return;
      setSyncing(true);
      setSyncProgress({
        stage: forceVerify ? "verifying" : "checking",
        message: forceVerify ? "Starting file verification..." : "Checking build manifest...",
        bytesDone: 0,
        bytesTotal: 0,
        bytesPerSec: 0,
        filesDone: 0,
        filesTotal: 0,
        percent: 0,
      });
      try {
        const res = await invoke<SyncResult>("sync_game", {
          gameDir: settings.gameDir,
          cdnUrl: settings.cdnUrl,
          channel: settings.updateChannel,
          channelPassword: settings.channelPassword ?? "",
          enabledOptionalDepots: settings.enabledOptionalDepots ?? [],
          forceVerify,
        });
        if (res.cancelled) {
          showToast("Download cancelled (progress saved for resume)");
        } else if (res.filesUpdated === 0 && res.filesRemoved === 0) {
          showToast("All files verified — up to date");
        } else {
          showToast(
            `Updated ${res.filesUpdated} files (${res.chunksReusedLocally} chunks reused locally)`
          );
        }
        invoke<GameValidation>("validate_game_dir", { gameDir: settings.gameDir })
          .then(setValidation)
          .catch(() => {});
        await refreshUpdates(true);
      } catch (err) {
        showToast(String(err));
      } finally {
        setSyncing(false);
        setSyncProgress(null);
      }
    },
    [
      syncing,
      settings.gameDir,
      settings.cdnUrl,
      settings.updateChannel,
      settings.channelPassword,
      settings.enabledOptionalDepots,
      showToast,
      refreshUpdates,
    ]
  );

  const handleSelectChannel = useCallback((name: string, password: string) => {
    setSettings((prev) => ({
      ...prev,
      updateChannel: name,
      channelPassword: password,
    }));
  }, []);

  const handleUnlockPrivateChannel = useCallback(
    async (channel: string, password: string): Promise<boolean> => {
      const ch = channel.trim();
      const pw = password.trim();
      if (!ch || !pw) {
        showToast("Enter both a branch name and access code");
        return false;
      }
      try {
        const buildId = await invoke<string>("unlock_private_channel", {
          cdnUrl: settings.cdnUrl,
          channel: ch,
          password: pw,
        });
        setSettings((prev) => {
          const others = (prev.unlockedChannels ?? []).filter(
            (u) => u.name !== ch
          );
          return {
            ...prev,
            updateChannel: ch,
            channelPassword: pw,
            unlockedChannels: [...others, { name: ch, password: pw }],
          };
        });
        showToast(`Unlocked private branch "${ch}" (${buildId})`);
        return true;
      } catch (err) {
        showToast(String(err));
        return false;
      }
    },
    [settings.cdnUrl, showToast]
  );

  const handleRemovePrivateChannel = useCallback(
    (name: string) => {
      setSettings((prev) => {
        const nextUnlocked = (prev.unlockedChannels ?? []).filter(
          (u) => u.name !== name
        );
        const resetToLive =
          prev.updateChannel === name && Boolean(prev.channelPassword);
        return {
          ...prev,
          unlockedChannels: nextUnlocked,
          updateChannel: resetToLive ? "live" : prev.updateChannel,
          channelPassword: resetToLive ? "" : prev.channelPassword,
        };
      });
      showToast(`Removed private branch "${name}"`);
    },
    [showToast]
  );

  const handleToggleOptionalDepot = useCallback(
    (depot: string) => {
      setSettings((prev) => {
        const cur = prev.enabledOptionalDepots ?? [];
        const exists = cur.includes(depot);
        const next = exists ? cur.filter((d) => d !== depot) : [...cur, depot];
        return { ...prev, enabledOptionalDepots: next };
      });
    },
    []
  );

  const handleUninstallOptionalDepot = useCallback(
    async (depot: string) => {
      try {
        const count = await invoke<number>("uninstall_optional_depot", {
          gameDir: settings.gameDir,
          depot,
        });
        setSettings((prev) => ({
          ...prev,
          enabledOptionalDepots: (prev.enabledOptionalDepots ?? []).filter(
            (d) => d !== depot
          ),
        }));
        showToast(
          count > 0
            ? `Removed ${count} ${depot} file(s)`
            : `Disabled ${depot}`
        );
        await refreshUpdates(true);
      } catch (err) {
        showToast(String(err));
      }
    },
    [settings.gameDir, showToast, refreshUpdates]
  );

  const handleCancelSync = useCallback(() => {
    invoke("cancel_sync").catch(() => {});
  }, []);

  const handleSelfUpdateLauncher = useCallback(async () => {
    try {
      showToast("Downloading launcher update...");
      await invoke("self_update_launcher", {
        cdnUrl: settings.cdnUrl,
        channel: settings.updateChannel,
        channelPassword: settings.channelPassword ?? "",
      });
    } catch (err) {
      showToast(String(err));
    }
  }, [settings.cdnUrl, settings.updateChannel, settings.channelPassword, showToast]);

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
          gameDirValid={validation?.valid ?? false}
          updateInfo={updateInfo}
          syncing={syncing}
          syncProgress={syncProgress}
          onChangeMode={(mode: LaunchMode) => updateSettings({ launchMode: mode })}
          onLaunch={handleLaunch}
          onStop={handleStopGame}
          onSync={() => handleSyncGame(false)}
          onCancelSync={handleCancelSync}
          onSelfUpdate={handleSelfUpdateLauncher}
          onNavigate={handleNavigate}
        />
      )}

      {activeTab === "settings" && (
        <SettingsPage
          settings={settings}
          activePane={settingsPane}
          validation={validation}
          cliPreview={cliPreview}
          updateInfo={updateInfo}
          checkingUpdates={checkingUpdates}
          syncing={syncing}
          syncProgress={syncProgress}
          onChangePane={setSettingsPane}
          onUpdate={updateSettings}
          onCheckUpdates={() => refreshUpdates(false)}
          onSyncGame={handleSyncGame}
          onCancelSync={handleCancelSync}
          onSelfUpdate={handleSelfUpdateLauncher}
          onToggleOptionalDepot={handleToggleOptionalDepot}
          onUninstallOptionalDepot={handleUninstallOptionalDepot}
          onSelectChannel={handleSelectChannel}
          onUnlockPrivateChannel={handleUnlockPrivateChannel}
          onRemovePrivateChannel={handleRemovePrivateChannel}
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
        <div className="s21-pop fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 text-xs font-apex tracking-[0.12em] uppercase text-white">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
