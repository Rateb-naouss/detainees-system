export interface ElectronAppInfo {
  version: string;
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
  isPackaged: boolean;
  platform: string;
}

export interface BuildMeta {
  version: string;
  repo: string;
  commitSha: string;
  shortSha: string;
  branch: string;
  tagName: string;
  isTag: boolean;
  builtAt: string;
}

export interface UpdateAssetInfo {
  fileName: string;
  size: number;
  sha256: string;
  downloadUrl?: string;
}

export interface UpdateManifest {
  schemaVersion: number;
  version: string;
  commitSha: string;
  shortSha: string;
  branch: string;
  repo: string;
  releaseTag: string;
  builtAt: string;
  notes: string;
  setup: UpdateAssetInfo | null;
  portable: UpdateAssetInfo | null;
}

export interface UpdateCheckResult {
  success: boolean;
  hasUpdate: boolean;
  repo: string;
  current: BuildMeta;
  latest?: UpdateManifest;
  assetKind?: 'setup' | 'portable';
  downloadUrl?: string;
  releasePageUrl?: string;
  reason?: string;
  error?: string;
  checkedAt: string;
}

export interface UpdateProgressEvent {
  stage: 'checking' | 'downloading' | 'verifying' | 'backing_up' | 'installing' | 'done' | 'error' | 'cancelled';
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message: string;
}

export interface UpdateEnvironmentInfo {
  mode: 'nsis' | 'portable' | 'dev';
  canSelfUpdate: boolean;
  repo: string;
  current: BuildMeta;
  targetPath: string;
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  getAppInfo: () => Promise<ElectronAppInfo>;
  openDataFolder: () => Promise<string>;
  openPhotosFolder: () => Promise<string>;
  getUpdateEnv: () => Promise<UpdateEnvironmentInfo>;
  saveUpdateRepo: (repo: string) => Promise<{ success: boolean; repo: string; error?: string }>;
  checkForUpdates: (repoOverride?: string) => Promise<UpdateCheckResult>;
  downloadAndApplyUpdate: () => Promise<{ success: boolean; error?: string; cancelled?: boolean }>;
  cancelUpdateDownload: () => Promise<void>;
  openExternalGitHubUrl: (url: string) => Promise<boolean>;
  onUpdateProgress: (callback: (event: UpdateProgressEvent) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
