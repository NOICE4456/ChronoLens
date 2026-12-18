import { createHash } from 'node:crypto';
import type { CaptureKind, CaptureMeta, CaptureRecord } from '../../src/types/capture';
import type { Logger } from '../logger';
import {
  clipText,
  isSensitiveFilePath,
  isWindowBlocked,
  redactText,
  type ActiveWindowSnapshot,
} from './privacy';
import type { RingBuffer } from './ringBuffer';

export interface RawCaptureInput {
  kind: CaptureKind;
  sourceLabel: string;
  title: string;
  detail: string;
  meta?: CaptureMeta;
  createdAt?: string;
}

export type IngestRejectReason =
  | 'paused'
  | 'blacklist-window'
  | 'sensitive-file'
  | 'empty'
  | 'rate-limited'
  | 'duplicate';

export interface IngestResult {
  accepted: boolean;
  reason?: IngestRejectReason;
  record?: CaptureRecord;
}

export interface PrivacyGatewayOptions {
  buffer: RingBuffer<CaptureRecord>;
  /** 批量同步落库（由 LocalDatabase.insertCaptures 在事务内完成）。 */
  flush: (records: CaptureRecord[]) => void;
  getActiveWindow: () => ActiveWindowSnapshot | null;
  getBlacklist: () => readonly string[];
  logger: Logger;
  flushIntervalMs?: number;
  flushThreshold?: number;
  dedupeWindowMs?: number;
  now?: () => number;
}

const MAX_TITLE_CHARS = 300;
const MAX_DETAIL_CHARS = 4000;
const MAX_META_VALUE_CHARS = 500;
const DEFAULT_FLUSH_INTERVAL_MS = 1500;
const DEFAULT_FLUSH_THRESHOLD = 24;
const DEFAULT_DEDUPE_WINDOW_MS = 12_000;

/** 每种采集来源的滑窗限额，防止构建 / 批量操作刷屏。 */
const RATE_LIMITS: Record<CaptureKind, { max: number; windowMs: number }> = {
  file: { max: 45, windowMs: 60_000 },
  clipboard: { max: 30, windowMs: 60_000 },
  window: { max: 120, windowMs: 60_000 },
  bookmark: { max: 30, windowMs: 60_000 },
};

/**
 * 隐私网关：黑名单 → 脱敏 → 去重 / 限流 → 内存环形缓冲 → 批量事务写入 SQLite。
 * 任何来源的文本都不会绕过这里直接落库。
 */
export class PrivacyGateway {
  private readonly buffer: RingBuffer<CaptureRecord>;
  private readonly flush: (records: CaptureRecord[]) => void;
  private readonly getActiveWindow: () => ActiveWindowSnapshot | null;
  private readonly getBlacklist: () => readonly string[];
  private readonly logger: Logger;
  private readonly flushIntervalMs: number;
  private readonly flushThreshold: number;
  private readonly dedupeWindowMs: number;
  private readonly now: () => number;

  private flushTimer: NodeJS.Timeout | null = null;
  private paused = false;
  private readonly recentFingerprints = new Map<string, number>();
  private readonly rateWindows: Record<CaptureKind, number[]> = {
    clipboard: [],
    file: [],
    window: [],
    bookmark: [],
  };

  constructor(options: PrivacyGatewayOptions) {
    this.buffer = options.buffer;
    this.flush = options.flush;
    this.getActiveWindow = options.getActiveWindow;
    this.getBlacklist = options.getBlacklist;
    this.logger = options.logger;
    this.flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.flushThreshold = options.flushThreshold ?? DEFAULT_FLUSH_THRESHOLD;
    this.dedupeWindowMs = options.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
    this.now = options.now ?? (() => Date.now());
  }

  get pausedState(): boolean {
    return this.paused;
  }

  get buffered(): number {
    return this.buffer.size;
  }

  ingest(raw: RawCaptureInput): IngestResult {
    if (this.paused) return { accepted: false, reason: 'paused' };

    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const detail = typeof raw.detail === 'string' ? raw.detail.trim() : '';
    if (!title && !detail) return { accepted: false, reason: 'empty' };

    const active = this.getActiveWindow();
    const blacklist = this.getBlacklist();
    const meta = raw.meta ?? {};

    // 1. 黑名单：敏感窗口 / 密码管理器 / 敏感文件
    if (raw.kind === 'window') {
      const snapshot: ActiveWindowSnapshot = {
        process: typeof meta.process === 'string' ? meta.process : detail,
        title,
        pid: typeof meta.pid === 'number' ? meta.pid : undefined,
      };
      if (isWindowBlocked(snapshot, blacklist)) {
        return { accepted: false, reason: 'blacklist-window' };
      }
    } else if (raw.kind === 'file') {
      const filePath = typeof meta.path === 'string' ? meta.path : title;
      if (isSensitiveFilePath(filePath)) {
        return { accepted: false, reason: 'sensitive-file' };
      }
    } else if (isWindowBlocked(active, blacklist)) {
      // 剪贴板 / 书签：当前前台窗口命中黑名单时一律不落库
      return { accepted: false, reason: 'blacklist-window' };
    }

    // 2. 滑窗限流（按来源）
    const nowMs = this.now();
    const limit = RATE_LIMITS[raw.kind];
    const stamps = this.rateWindows[raw.kind].filter(
      (stamp) => nowMs - stamp < limit.windowMs,
    );
    this.rateWindows[raw.kind] = stamps;
    if (stamps.length >= limit.max) {
      return { accepted: false, reason: 'rate-limited' };
    }

    // 3. 指纹去重（短时间相同内容只保留一条）
    const fingerprint = createHash('sha1')
      .update(`${raw.kind}\u0000${title}\u0000${detail}\u0000${String(meta.path ?? '')}`)
      .digest('hex');
    const lastSeen = this.recentFingerprints.get(fingerprint);
    if (lastSeen !== undefined && nowMs - lastSeen < this.dedupeWindowMs) {
      return { accepted: false, reason: 'duplicate' };
    }
    if (this.recentFingerprints.size > 400) {
      for (const [key, stamp] of this.recentFingerprints) {
        if (nowMs - stamp >= this.dedupeWindowMs) this.recentFingerprints.delete(key);
      }
    }

    // 4. 正则脱敏（标题、正文、元数据字符串值）
    let hits = 0;
    const titleRedacted = redactText(clipText(title, MAX_TITLE_CHARS).text);
    hits += titleRedacted.hits;
    const detailRedacted = redactText(clipText(detail, MAX_DETAIL_CHARS).text);
    hits += detailRedacted.hits;
    const cleanMeta: CaptureMeta = {};
    for (const [key, value] of Object.entries(meta)) {
      if (typeof value === 'string') {
        const clipped = clipText(value, MAX_META_VALUE_CHARS).text;
        const result = redactText(clipped);
        hits += result.hits;
        cleanMeta[key] = result.text;
      } else {
        cleanMeta[key] = value;
      }
    }

    const record: CaptureRecord = {
      id: `cap-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: raw.createdAt ?? new Date(nowMs).toISOString(),
      kind: raw.kind,
      sourceLabel: raw.sourceLabel,
      title: titleRedacted.text,
      detail: detailRedacted.text,
      ...(Object.keys(cleanMeta).length > 0 ? { meta: cleanMeta } : {}),
      redactions: hits,
    };

    stamps.push(nowMs);
    this.recentFingerprints.set(fingerprint, nowMs);
    this.buffer.push(record);
    if (this.buffer.size >= this.flushThreshold) {
      this.flushNow();
    } else {
      this.scheduleFlush();
    }
    return { accepted: true, record };
  }

  private scheduleFlush(delay = this.flushIntervalMs): void {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flushNow();
    }, delay);
    this.flushTimer.unref?.();
  }

  /** 同步将缓冲中的记录批量事务写入 SQLite，返回写入条数。 */
  flushNow(): number {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    const records = this.buffer.drain();
    if (records.length === 0) return 0;
    try {
      this.flush(records);
      return records.length;
    } catch (error) {
      this.logger.error('Capture batch flush failed, re-queued', {
        count: records.length,
        error: error instanceof Error ? error.message : String(error),
      });
      for (const record of records) this.buffer.push(record);
      this.scheduleFlush(2000);
      return 0;
    }
  }

  /** 暂停入站，并把暂停前已捕获的记录同步落盘。 */
  pause(): number {
    this.paused = true;
    return this.flushNow();
  }

  resume(): void {
    this.paused = false;
  }

  /** 丢弃缓冲中指定时间之后的记录（用于“删除最近 1 小时”）。 */
  dropBufferedSince(iso: string): number {
    return this.buffer.removeWhere((record) => record.createdAt >= iso);
  }

  dispose(): void {
    if (this.paused) {
      if (this.flushTimer) {
        clearTimeout(this.flushTimer);
        this.flushTimer = null;
      }
      return;
    }
    this.flushNow();
  }
}
