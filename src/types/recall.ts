import type { CaptureRecord } from './capture';

export type RecallEntityType = 'capture' | 'screenshot' | 'slice';

export type ScreenshotOcrStatus = 'pending' | 'done' | 'failed';

/** 由切片引擎聚合出的时光切面。startAt / endAt 为起止锚点（ISO 8601）。 */
export interface TimeSliceRecord {
  id: string;
  startAt: string;
  endAt: string;
  title: string;
  summary: string;
  processName: string;
  projectKey: string;
  captureCount: number;
  kinds: string[];
  processes: string[];
  projects: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ScreenshotRecord {
  id: string;
  createdAt: string;
  sliceId: string | null;
  originalName: string;
  /** 相对数据目录的 WebP 路径，如 screenshots/shot-xxx.webp */
  imagePath: string;
  width: number;
  height: number;
  bytes: number;
  originalBytes: number;
  phash: string;
  ocrText: string;
  ocrStatus: ScreenshotOcrStatus;
  ocrEngine: string;
  ocrError: string | null;
}

export interface RecallHit {
  entityType: RecallEntityType;
  entityId: string;
  kind: string;
  title: string;
  snippet: string;
  createdAt: string;
  sliceId: string | null;
  sliceStart: string | null;
  sliceEnd: string | null;
  sliceTitle: string;
  sourceLabel: string;
}

export interface RecallSearchQuery {
  query: string;
  kinds?: string[];
  from?: string | null;
  to?: string | null;
  limit?: number;
}

export interface RecallSearchResponse {
  query: string;
  normalizedQuery: string;
  engine: 'fts5' | 'like';
  results: RecallHit[];
  total: number;
}

export interface SliceContextResponse {
  slice: TimeSliceRecord;
  captures: CaptureRecord[];
  screenshots: ScreenshotRecord[];
}

export interface CaptureScreenshotResult {
  ok: boolean;
  duplicate?: boolean;
  existingId?: string;
  screenshotId?: string;
  imagePath?: string;
  width?: number;
  height?: number;
  bytes?: number;
  originalBytes?: number;
  phash?: string;
  ocrPending?: boolean;
  reason?: string;
}

export interface RecallAggregateResult {
  processed: number;
  slices: number;
}

export interface RecallListSlicesOptions {
  limit?: number;
  from?: string | null;
  to?: string | null;
}
