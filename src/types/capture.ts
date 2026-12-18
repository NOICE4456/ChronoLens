export type CaptureKind = 'clipboard' | 'file' | 'window' | 'bookmark';

export interface CaptureMeta {
  [key: string]: string | number | boolean;
}

/** 一条通过隐私网关后落库的采集记录。 */
export interface CaptureRecord {
  id: string;
  /** 事件发生时间（ISO 8601）。 */
  createdAt: string;
  kind: CaptureKind;
  sourceLabel: string;
  title: string;
  detail: string;
  meta?: CaptureMeta;
  /** 命中并替换的敏感规则次数（仅计数，不保存原文）。 */
  redactions: number;
}

export interface CollectorConfig {
  whitelistDirs: string[];
  blacklistProcesses: string[];
  pausedUntil: string | null;
}

export interface CollectorStatus {
  paused: boolean;
  pausedUntil: string | null;
  whitelistDirs: string[];
  blacklistProcesses: string[];
  shortcut: string;
  shortcutRegistered: boolean;
  activeWindowAvailable: boolean;
  counts: {
    total: number;
    lastHour: number;
    buffered: number;
  };
  updatedAt: string;
}

export interface CollectorListResult {
  captures: CaptureRecord[];
  total: number;
}

export interface CollectorDeleteResult {
  deleted: number;
  status: CollectorStatus;
}

export interface BookmarkResult {
  ok: boolean;
  reason?: string;
}
