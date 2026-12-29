import { contextBridge, ipcRenderer } from 'electron';

export interface ElectronAppInfo {
  version: string;
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
  isPackaged: boolean;
  platform: string;
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  getAppInfo: (): Promise<ElectronAppInfo> => ipcRenderer.invoke('electron:get-app-info'),
  openDataFolder: (): Promise<string> => ipcRenderer.invoke('electron:open-data-folder'),
  openPhotosFolder: (): Promise<string> => ipcRenderer.invoke('electron:open-photos-folder'),
  getUpdateEnv: () => ipcRenderer.invoke('electron:update-get-env'),
  saveUpdateRepo: (repo: string) => ipcRenderer.invoke('electron:update-save-repo', repo),
  checkForUpdates: (repoOverride?: string) => ipcRenderer.invoke('electron:update-check', repoOverride),
  downloadAndApplyUpdate: () => ipcRenderer.invoke('electron:update-download-apply'),
  cancelUpdateDownload: () => ipcRenderer.invoke('electron:update-cancel'),
  openExternalGitHubUrl: (url: string) => ipcRenderer.invoke('electron:open-github-url', url),
  onUpdateProgress: (callback: (event: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on('electron:update-progress', listener);
    return () => {
      ipcRenderer.removeListener('electron:update-progress', listener);
    };
  },
});
