export type LaunchMode = "gamesdk" | "client" | "range" | "dedicated";
export type WindowMode = "fullscreen" | "borderless" | "windowed";
export type AccentId = "violet" | "crimson" | "mono" | "amber" | "cyan";
export type NavTab = "home" | "settings" | "server" | "tools";
export type UpdateChannel = string;

export interface UnlockedChannel {
  name: string;
  password: string;
}

export interface DedicatedSettings {
  serverName: string;
  description: string;
  map: string;
  playlist: string;
  maxPlayers: number;
  visibility: "offline" | "unlisted" | "public";
  autoRestart: boolean;
  ansiColor: boolean;
  extraArgs: string;
}

export interface LauncherSettings {
  gameDir: string;
  updateChannel: UpdateChannel;
  channelPassword: string;
  unlockedChannels: UnlockedChannel[];
  cdnUrl: string;
  enabledOptionalDepots: string[];
  launchMode: LaunchMode;
  accent: AccentId;
  windowMode: WindowMode;
  resolution: string;
  fpsCap: number;
  skipIntro: boolean;
  highPriority: boolean;
  showFps: boolean;
  showPos: boolean;
  externalConsole: boolean;
  devMode: boolean;
  devSdk: boolean;
  multipleInstances: boolean;
  offlineMode: boolean;
  autoLoadMap: boolean;
  bootMap: string;
  bootPlaylist: string;
  extraArgs: string;
  dedicated: DedicatedSettings;
}

export interface GameValidation {
  valid: boolean;
  hasR5apex: boolean;
  hasR5apexDs: boolean;
  hasGamesdk: boolean;
  hasClientDll: boolean;
  hasDedicatedDll: boolean;
  hasSteamApi: boolean;
  installedMaps: string[];
  playlists: string[];
}

export interface ProcessStatus {
  gameRunning: boolean;
  gamePid: number | null;
  serverRunning: boolean;
  serverPid: number | null;
}

export interface SteamUserInfo {
  detected: boolean;
  personaName: string;
  steamId: string;
}

export interface SqcResult {
  ok: boolean;
  exitCode: number;
  output: string;
}

export interface SessionLogSummary {
  found: boolean;
  folder: string;
  summary: string;
}

export interface DepotUpdateDetail {
  depot: string;
  localBuild: string;
  remoteBuild: string;
  needsUpdate: boolean;
  optional: boolean;
  installed: boolean;
  totalSize: number;
  compressedSize: number;
  fileCount: number;
}

export interface UpdateCheckResult {
  reachable: boolean;
  error: string | null;
  channel: string;
  localBuild: string;
  remoteBuild: string;
  releaseNotes: string;
  isInstalled: boolean;
  updateAvailable: boolean;
  launcherUpdateAvailable: boolean;
  estimatedDownloadBytes: number;
  depots: DepotUpdateDetail[];
}

export interface ProgressEvent {
  stage: string;
  message: string;
  bytesDone: number;
  bytesTotal: number;
  bytesPerSec: number;
  filesDone: number;
  filesTotal: number;
  percent: number;
}

export interface SyncResult {
  cancelled: boolean;
  buildId: string;
  filesUpdated: number;
  filesRemoved: number;
  chunksDownloaded: number;
  chunksReusedLocally: number;
  bytesDownloaded: number;
}

export const DEFAULT_SETTINGS: LauncherSettings = {
  gameDir: "F:\\ApexSeason3\\game",
  updateChannel: "live",
  channelPassword: "",
  unlockedChannels: [],
  cdnUrl: "https://skyhook.zeex64.com",
  enabledOptionalDepots: [],
  launchMode: "gamesdk",
  accent: "violet",
  windowMode: "borderless",
  resolution: "1920x1080",
  fpsCap: 144,
  skipIntro: true,
  highPriority: false,
  showFps: false,
  showPos: false,
  externalConsole: false,
  devMode: false,
  devSdk: false,
  multipleInstances: false,
  offlineMode: false,
  autoLoadMap: false,
  bootMap: "mp_rr_olympus",
  bootPlaylist: "survival_dev",
  extraArgs: "",
  dedicated: {
    serverName: "Skyhook Dedicated Server",
    description: "Season 3 Classic · Routed via Steam SDR",
    map: "mp_rr_olympus",
    playlist: "survival_dev",
    maxPlayers: 60,
    visibility: "public",
    autoRestart: true,
    ansiColor: true,
    extraArgs: "",
  },
};
