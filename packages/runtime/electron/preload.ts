import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';

export interface InstallOptions {
  installPath: string;
  shortcuts: { desktop: boolean; startMenu: boolean };
}

export interface InstallProgressEvent {
  phase: 'extract' | 'shortcuts' | 'registry' | 'cleanup' | 'done' | 'error';
  /** 0..100 */
  percent: number;
  message?: string;
  error?: string;
}

contextBridge.exposeInMainWorld('paindaAPI', {
  getConfig: () => ipcRenderer.invoke('painda:get-config'),
  readAsset: (name: 'license' | 'privacy') => ipcRenderer.invoke('painda:read-asset', name),
  getLaunchMode: () => ipcRenderer.invoke('painda:get-launch-mode'),
  readLogoDataUrl: () => ipcRenderer.invoke('painda:read-logo'),
  resolveInstallPath: (p: string) => ipcRenderer.invoke('painda:resolve-path', p),
  chooseInstallPath: (defaultPath: string) => ipcRenderer.invoke('painda:choose-install-path', defaultPath),
  install: (opts: InstallOptions) => ipcRenderer.invoke('painda:install', opts),
  launchApp: (exePath: string) => ipcRenderer.invoke('painda:launch-app', exePath),
  openUrl: (url: string) => ipcRenderer.invoke('painda:open-url', url),
  checkInstalled: (installPath: string) => ipcRenderer.invoke('painda:check-installed', installPath),
  uninstall: (installPath: string) => ipcRenderer.invoke('painda:uninstall', installPath),
  cancel: () => ipcRenderer.invoke('painda:cancel'),
  minimize: () => ipcRenderer.invoke('painda:minimize'),
  close: () => ipcRenderer.invoke('painda:close'),

  onProgress: (cb: (p: InstallProgressEvent) => void) => {
    const handler = (_: IpcRendererEvent, p: InstallProgressEvent) => cb(p);
    ipcRenderer.on('painda:install-progress', handler);
    return () => ipcRenderer.removeListener('painda:install-progress', handler);
  },
});
