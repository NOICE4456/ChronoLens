import { contextBridge, ipcRenderer } from 'electron';
import type { ChronolensBridge, OpenDirKind } from '../src/types/bridge';
import type { PersistedState } from '../src/types/chronolens';

const bridge: ChronolensBridge = {
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state: PersistedState) => ipcRenderer.invoke('state:save', state),
  saveStateSync: (state: PersistedState) =>
    ipcRenderer.sendSync('state:save-sync', state),
  search: (query, options) =>
    ipcRenderer.invoke('search:query', { query, caseId: options?.caseId }),
  createBackup: () => ipcRenderer.invoke('db:backup'),
  saveExport: (input) => ipcRenderer.invoke('export:save', input),
  openDir: (kind: OpenDirKind) => ipcRenderer.invoke('app:open-dir', kind),
};

contextBridge.exposeInMainWorld('chronolens', bridge);
