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
  getCollectorStatus: () => ipcRenderer.invoke('collector:status'),
  pauseCollector: (minutes: number) =>
    ipcRenderer.invoke('collector:pause', minutes),
  resumeCollector: () => ipcRenderer.invoke('collector:resume'),
  addWhitelistDir: (dir?: string) =>
    ipcRenderer.invoke('collector:add-dir', dir),
  removeWhitelistDir: (dir: string) =>
    ipcRenderer.invoke('collector:remove-dir', dir),
  listCaptures: (limit?: number) =>
    ipcRenderer.invoke('collector:list-captures', { limit }),
  deleteCapturesLastHour: () =>
    ipcRenderer.invoke('collector:delete-last-hour'),
  addBookmark: () => ipcRenderer.invoke('collector:bookmark'),
  searchRecall: (query) => ipcRenderer.invoke('recall:search', query),
  listTimeSlices: (options) =>
    ipcRenderer.invoke('recall:list-slices', options ?? {}),
  getSliceContext: (sliceId) =>
    ipcRenderer.invoke('recall:slice-context', sliceId),
  aggregateRecallNow: () => ipcRenderer.invoke('recall:aggregate-now'),
  captureScreenshot: (filePath) =>
    ipcRenderer.invoke('recall:capture-screenshot', { filePath }),
  listScreenshots: (limit) =>
    ipcRenderer.invoke('recall:list-screenshots', limit),
};

contextBridge.exposeInMainWorld('chronolens', bridge);
