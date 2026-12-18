import type { PersistedState } from './chronolens';
import type {
  BookmarkResult,
  CaptureRecord,
  CollectorConfig,
  CollectorDeleteResult,
  CollectorListResult,
  CollectorStatus,
} from './capture';
import type {
  CaptureScreenshotResult,
  RecallAggregateResult,
  RecallEntityType,
  RecallHit,
  RecallListSlicesOptions,
  RecallSearchQuery,
  RecallSearchResponse,
  ScreenshotOcrStatus,
  ScreenshotRecord,
  SliceContextResponse,
  TimeSliceRecord,
} from './recall';

export type OpenDirKind = 'data' | 'backups' | 'exports' | 'attachments' | 'logs';

export interface AppPaths {
  dataDir: string;
  dbPath: string;
  backupsDir: string;
  exportsDir: string;
  attachmentsDir: string;
  logsDir: string;
  logPath: string;
}

export interface MigrationInfo {
  version: number;
  name: string;
  appliedAt: string;
}

export interface DatabaseInfo {
  path: string;
  sizeBytes: number;
  walSizeBytes: number;
  journalMode: string;
  sqliteVersion: string;
  fts5: boolean;
  migrations: MigrationInfo[];
}

export interface AppCounts {
  cases: number;
  slices: number;
  events: number;
  nodes: number;
  edges: number;
  backups: number;
  captures: number;
  timeSlices: number;
  screenshots: number;
}

export interface DesktopAppInfo {
  isDesktop: true;
  appVersion: string;
  isPackaged: boolean;
  runtime: {
    electron: string;
    chrome: string;
    node: string;
    platform: string;
    arch: string;
  };
  paths: AppPaths;
  database: DatabaseInfo;
  counts: AppCounts;
}

export type SearchEntityType = 'event' | 'hypothesis' | 'conclusion';

export interface DesktopSearchResult {
  entityType: SearchEntityType;
  entityId: string;
  caseId: string;
  caseCode: string;
  title: string;
  snippet: string;
}

export interface DesktopSearchResponse {
  query: string;
  engine: 'fts5' | 'like';
  results: DesktopSearchResult[];
}

export interface LoadStateResult {
  state: PersistedState;
}

export interface SaveStateResult {
  ok: true;
  savedAt: string;
  nodes: number;
  edges: number;
}

export interface SaveStateSyncResult {
  ok: boolean;
  error?: string;
}

export interface BackupResult {
  filePath: string;
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SaveExportInput {
  filename: string;
  content: string;
}

export interface SaveExportResult {
  filePath: string;
  filename: string;
  bytes: number;
}

export interface OpenDirResult {
  ok: boolean;
  path: string;
  error?: string;
}

export interface ChronolensBridge {
  isDesktop: true;
  getAppInfo: () => Promise<DesktopAppInfo>;
  loadState: () => Promise<LoadStateResult>;
  saveState: (state: PersistedState) => Promise<SaveStateResult>;
  saveStateSync: (state: PersistedState) => SaveStateSyncResult;
  search: (
    query: string,
    options?: { caseId?: string },
  ) => Promise<DesktopSearchResponse>;
  createBackup: () => Promise<BackupResult>;
  saveExport: (input: SaveExportInput) => Promise<SaveExportResult>;
  openDir: (kind: OpenDirKind) => Promise<OpenDirResult>;
  getCollectorStatus: () => Promise<CollectorStatus>;
  pauseCollector: (minutes: number) => Promise<CollectorStatus>;
  resumeCollector: () => Promise<CollectorStatus>;
  addWhitelistDir: (dir?: string) => Promise<CollectorStatus>;
  removeWhitelistDir: (dir: string) => Promise<CollectorStatus>;
  listCaptures: (limit?: number) => Promise<CollectorListResult>;
  deleteCapturesLastHour: () => Promise<CollectorDeleteResult>;
  addBookmark: () => Promise<BookmarkResult>;
  searchRecall: (query: RecallSearchQuery) => Promise<RecallSearchResponse>;
  listTimeSlices: (options?: RecallListSlicesOptions) => Promise<TimeSliceRecord[]>;
  getSliceContext: (sliceId: string) => Promise<SliceContextResponse | null>;
  aggregateRecallNow: () => Promise<RecallAggregateResult>;
  captureScreenshot: (filePath?: string) => Promise<CaptureScreenshotResult>;
  listScreenshots: (limit?: number) => Promise<ScreenshotRecord[]>;
}

export type {
  BookmarkResult,
  CaptureRecord,
  CollectorConfig,
  CollectorDeleteResult,
  CollectorListResult,
  CollectorStatus,
  CaptureScreenshotResult,
  RecallAggregateResult,
  RecallEntityType,
  RecallHit,
  RecallListSlicesOptions,
  RecallSearchQuery,
  RecallSearchResponse,
  ScreenshotOcrStatus,
  ScreenshotRecord,
  SliceContextResponse,
  TimeSliceRecord,
};

declare global {
  interface Window {
    chronolens?: ChronolensBridge;
  }
}
