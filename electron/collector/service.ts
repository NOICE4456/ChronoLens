import fs from 'node:fs';
import path from 'node:path';
import { clipboard, dialog, globalShortcut, type BrowserWindow } from 'electron';
import type { LocalDatabase } from '../db';
import type { Logger } from '../logger';
import type {
  BookmarkResult,
  CaptureRecord,
  CollectorConfig,
  CollectorDeleteResult,
  CollectorListResult,
  CollectorStatus,
} from '../../src/types/capture';
import { ActiveWindowCollector } from './activeWindow';
import { ClipboardCollector } from './clipboard';
import { DirectoryWatcher, type FileChangeCandidate } from './files';
import { PrivacyGateway } from './gateway';
import {
  clipText,
  DEFAULT_BLACKLIST_PROCESSES,
  isWindowBlocked,
  sanitizeWhitespace,
  type ActiveWindowSnapshot,
} from './privacy';
import { RingBuffer } from './ringBuffer';

export const BOOKMARK_ACCELERATOR = 'CommandOrControl+Shift+B';
const BUFFER_CAPACITY = 400;
const MAX_PAUSE_MINUTES = 720;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function normalizeDir(dir: string): string {
  const resolved = path.resolve(dir);
  return process.platform === 'win32' ? resolved : resolved;
}

function sameDir(a: string, b: string): boolean {
  const left = normalizeDir(a);
  const right = normalizeDir(b);
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function isInsideDir(parent: string, child: string): boolean {
  const rel = path.relative(normalizeDir(parent), normalizeDir(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export interface CollectorServiceOptions {
  db: LocalDatabase;
  logger: Logger;
  dataDir: string;
  onStatusChanged?: (status: CollectorStatus) => void;
  onNotice?: (body: string) => void;
  getParentWindow?: () => BrowserWindow | null;
  /** 采集批次落库或物理删除后触发，用于调度切片聚合与索引刷新。 */
  onDataChanged?: () => void;
}

/**
 * 采集管线编排：采集器生命周期、暂停/恢复、白名单目录配置、书签快捷键与隐私网关。
 */
export class CollectorService {
  private readonly db: LocalDatabase;
  private readonly logger: Logger;
  private readonly dataDir: string;
  private readonly options: CollectorServiceOptions;

  private config: CollectorConfig = {
    whitelistDirs: [],
    blacklistProcesses: [],
    pausedUntil: null,
  };
  private readonly buffer = new RingBuffer<CaptureRecord>(BUFFER_CAPACITY);
  private readonly gateway: PrivacyGateway;
  private readonly clipboardCollector: ClipboardCollector;
  private readonly directoryWatcher: DirectoryWatcher;
  private readonly activeWindowCollector: ActiveWindowCollector;

  private started = false;
  private pausedUntilMs = 0;
  private autoResumeTimer: NodeJS.Timeout | null = null;
  private shortcutRegistered = false;

  private lastRawSnapshot: ActiveWindowSnapshot | null = null;
  private stableWindowKey: string | null = null;
  private pendingWindowKey: string | null = null;

  constructor(options: CollectorServiceOptions) {
    this.options = options;
    this.db = options.db;
    this.logger = options.logger;
    this.dataDir = path.resolve(options.dataDir);

    this.gateway = new PrivacyGateway({
      buffer: this.buffer,
      flush: (records) => {
        this.db.insertCaptures(records);
        this.options.onDataChanged?.();
      },
      getActiveWindow: () => this.lastRawSnapshot,
      getBlacklist: () => this.effectiveBlacklist(),
      logger: this.logger,
      flushIntervalMs: 1500,
      flushThreshold: 24,
    });

    this.clipboardCollector = new ClipboardCollector({
      logger: this.logger,
      isBlocked: () =>
        isWindowBlocked(this.lastRawSnapshot, this.config.blacklistProcesses),
      onText: (text, meta) => {
        this.gateway.ingest({
          kind: 'clipboard',
          sourceLabel: '剪贴板',
          title: `剪贴板文本 · ${meta.length} 字${meta.truncated ? '（已截断）' : ''}`,
          detail: text,
          meta: {
            length: meta.length,
            truncated: meta.truncated,
            process: this.lastRawSnapshot?.process ?? '',
          },
        });
      },
      pollIntervalMs: 900,
      debounceMs: 400,
      maxRawChars: 20_000,
      maxStoredChars: 4000,
    });

    this.directoryWatcher = new DirectoryWatcher({
      logger: this.logger,
      dataDir: this.dataDir,
      debounceMs: 1200,
      onChange: (candidate) => this.handleFileChange(candidate),
    });

    this.activeWindowCollector = new ActiveWindowCollector({
      logger: this.logger,
      pollIntervalMs: 2000,
      onSnapshot: (snapshot) => this.handleWindowSnapshot(snapshot),
    });
  }

  private effectiveBlacklist(): string[] {
    return [...DEFAULT_BLACKLIST_PROCESSES, ...this.config.blacklistProcesses];
  }

  private isPausedNow(): boolean {
    return this.pausedUntilMs > Date.now();
  }

  private persistConfig(): void {
    this.db.writeCollectorConfig({
      whitelistDirs: [...this.config.whitelistDirs],
      blacklistProcesses: [...this.config.blacklistProcesses],
      pausedUntil: this.config.pausedUntil,
    });
  }

  private sanitizeLoadedConfig(): void {
    const raw = this.db.readCollectorConfig();
    const seen = new Set<string>();
    const whitelistDirs: string[] = [];
    for (const dir of raw.whitelistDirs) {
      if (!dir.trim()) continue;
      const resolved = normalizeDir(dir);
      if (isInsideDir(this.dataDir, resolved)) continue;
      const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      if (seen.has(key)) continue;
      seen.add(key);
      whitelistDirs.push(resolved);
    }
    this.config = {
      whitelistDirs,
      blacklistProcesses: [...raw.blacklistProcesses],
      pausedUntil: raw.pausedUntil,
    };
    const untilMs = raw.pausedUntil ? Date.parse(raw.pausedUntil) : NaN;
    this.pausedUntilMs = Number.isFinite(untilMs) && untilMs > Date.now() ? untilMs : 0;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.sanitizeLoadedConfig();
    if (this.isPausedNow()) {
      this.gateway.pause();
      this.scheduleAutoResume();
      this.logger.info('Collector started in paused state', {
        pausedUntil: this.config.pausedUntil,
      });
    } else {
      this.pausedUntilMs = 0;
      this.config.pausedUntil = null;
      this.startSources();
      this.logger.info('Collector started', {
        whitelistDirs: this.config.whitelistDirs.length,
        shortcut: BOOKMARK_ACCELERATOR,
        shortcutRegistered: this.shortcutRegistered,
      });
    }
    this.emitStatus();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    if (this.autoResumeTimer) {
      clearTimeout(this.autoResumeTimer);
      this.autoResumeTimer = null;
    }
    this.stopSources();
    this.gateway.dispose();
    this.logger.info('Collector stopped', {
      buffered: this.gateway.buffered,
    });
  }

  private startSources(): void {
    this.gateway.resume();
    this.clipboardCollector.start();
    this.activeWindowCollector.start();
    this.directoryWatcher.syncDirs(this.config.whitelistDirs);
    if (!this.shortcutRegistered) {
      try {
        this.shortcutRegistered = globalShortcut.register(
          BOOKMARK_ACCELERATOR,
          () => {
            void this.addBookmark();
          },
        );
      } catch (error) {
        this.shortcutRegistered = false;
        this.logger.warn('Register bookmark shortcut failed', {
          accelerator: BOOKMARK_ACCELERATOR,
          error: String(error),
        });
      }
      if (!this.shortcutRegistered) {
        this.logger.warn('Bookmark shortcut unavailable', {
          accelerator: BOOKMARK_ACCELERATOR,
        });
      }
    }
  }

  private stopSources(): void {
    this.clipboardCollector.stop();
    this.activeWindowCollector.stop();
    this.directoryWatcher.stop();
    if (this.shortcutRegistered) {
      try {
        globalShortcut.unregister(BOOKMARK_ACCELERATOR);
      } catch {
        // ignore
      }
      this.shortcutRegistered = false;
    }
    this.lastRawSnapshot = null;
    this.stableWindowKey = null;
    this.pendingWindowKey = null;
  }

  private scheduleAutoResume(): void {
    if (this.autoResumeTimer) {
      clearTimeout(this.autoResumeTimer);
      this.autoResumeTimer = null;
    }
    const delay = this.pausedUntilMs - Date.now();
    if (delay <= 0) return;
    this.autoResumeTimer = setTimeout(() => {
      this.autoResumeTimer = null;
      this.resume();
    }, delay);
  }

  private handleWindowSnapshot(snapshot: ActiveWindowSnapshot): void {
    const processName = snapshot.process.trim();
    const title = sanitizeWhitespace(snapshot.title).slice(0, 300);
    if (!processName && !title) return;
    this.lastRawSnapshot = {
      process: processName,
      title,
      ...(snapshot.pid ? { pid: snapshot.pid } : {}),
    };
    if (this.isPausedNow()) return;
    const key = `${processName.toLowerCase()}\u0000${title}`;
    if (key === this.stableWindowKey) {
      this.pendingWindowKey = null;
      return;
    }
    // 连续两次轮询一致才认为窗口切换稳定，过滤 Alt+Tab 中途的瞬时窗口，避免刷屏
    if (key === this.pendingWindowKey) {
      this.stableWindowKey = key;
      this.pendingWindowKey = null;
      this.gateway.ingest({
        kind: 'window',
        sourceLabel: '活跃窗口',
        title: title || processName,
        detail: processName
          ? `${processName}${snapshot.pid ? ` · PID ${snapshot.pid}` : ''}`
          : '未知进程',
        meta: {
          process: processName,
          ...(snapshot.pid ? { pid: snapshot.pid } : {}),
        },
      });
      return;
    }
    this.pendingWindowKey = key;
  }

  private handleFileChange(candidate: FileChangeCandidate): void {
    this.gateway.ingest({
      kind: 'file',
      sourceLabel: '文件变动',
      title: candidate.relativePath,
      detail: `${candidate.action} · ${formatBytes(candidate.size)}`,
      meta: {
        path: candidate.fullPath,
        root: candidate.rootDir,
        size: candidate.size,
        eventType: candidate.eventType,
      },
    });
  }

  pause(minutes = 30): CollectorStatus {
    const safeMinutes = Math.min(
      MAX_PAUSE_MINUTES,
      Math.max(1, Math.round(Number.isFinite(minutes) ? minutes : 30)),
    );
    this.pausedUntilMs = Date.now() + safeMinutes * 60_000;
    this.config.pausedUntil = new Date(this.pausedUntilMs).toISOString();
    this.persistConfig();
    this.stopSources();
    this.gateway.pause();
    this.scheduleAutoResume();
    this.logger.info('Collector paused', {
      minutes: safeMinutes,
      pausedUntil: this.config.pausedUntil,
    });
    this.notice(`已暂停采集 ${safeMinutes} 分钟（${this.formatClock(this.pausedUntilMs)} 自动恢复）`);
    const status = this.getStatus();
    this.emitStatus(status);
    return status;
  }

  resume(): CollectorStatus {
    if (this.autoResumeTimer) {
      clearTimeout(this.autoResumeTimer);
      this.autoResumeTimer = null;
    }
    const wasPaused = this.isPausedNow() || Boolean(this.config.pausedUntil);
    this.pausedUntilMs = 0;
    this.config.pausedUntil = null;
    this.persistConfig();
    if (this.started) this.startSources();
    this.logger.info('Collector resumed', { wasPaused });
    if (wasPaused) this.notice('采集已恢复');
    const status = this.getStatus();
    this.emitStatus(status);
    return status;
  }

  async addWhitelistDir(dir?: string): Promise<CollectorStatus> {
    let picked: string[] = [];
    if (typeof dir === 'string' && dir.trim()) {
      picked = [dir.trim()];
    } else {
      const parent = this.options.getParentWindow?.() ?? null;
      const dialogOptions = {
        title: '选择白名单采集目录',
        properties: ['openDirectory', 'multiSelections'] as Array<
          'openDirectory' | 'multiSelections'
        >,
      };
      const result = parent
        ? await dialog.showOpenDialog(parent, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);
      if (result.canceled) return this.getStatus();
      picked = result.filePaths;
    }

    let changed = false;
    for (const raw of picked) {
      const resolved = normalizeDir(raw);
      if (isInsideDir(this.dataDir, resolved)) {
        this.notice('不能添加应用数据目录作为采集目录');
        continue;
      }
      try {
        if (!fs.statSync(resolved).isDirectory()) continue;
      } catch {
        this.notice(`目录不存在：${resolved}`);
        continue;
      }
      if (this.config.whitelistDirs.some((item) => sameDir(item, resolved))) continue;
      this.config.whitelistDirs.push(resolved);
      changed = true;
    }
    if (changed) {
      this.persistConfig();
      if (this.started && !this.isPausedNow()) {
        this.directoryWatcher.syncDirs(this.config.whitelistDirs);
      }
      this.logger.info('Whitelist directory added', {
        dirs: this.config.whitelistDirs.length,
      });
      this.emitStatus();
    }
    return this.getStatus();
  }

  removeWhitelistDir(dir: string): CollectorStatus {
    const before = this.config.whitelistDirs.length;
    this.config.whitelistDirs = this.config.whitelistDirs.filter(
      (item) => !sameDir(item, dir),
    );
    if (this.config.whitelistDirs.length !== before) {
      this.persistConfig();
      if (this.started && !this.isPausedNow()) {
        this.directoryWatcher.syncDirs(this.config.whitelistDirs);
      }
      this.logger.info('Whitelist directory removed', {
        dirs: this.config.whitelistDirs.length,
      });
      this.emitStatus();
    }
    return this.getStatus();
  }

  async addBookmark(): Promise<BookmarkResult> {
    if (this.isPausedNow()) {
      this.notice('采集已暂停，未记录书签');
      return { ok: false, reason: 'paused' };
    }
    const snapshot = this.lastRawSnapshot;
    if (isWindowBlocked(snapshot, this.config.blacklistProcesses)) {
      this.notice('当前窗口命中隐私黑名单，已忽略书签');
      return { ok: false, reason: 'blacklist-window' };
    }
    const parts: string[] = [];
    if (snapshot) {
      parts.push(
        `窗口：${snapshot.process || '未知进程'}${snapshot.title ? ` — ${snapshot.title}` : ''}`,
      );
    }
    let clip = '';
    try {
      clip = (await clipboard.readText()) ?? '';
    } catch {
      clip = '';
    }
    if (this.isPausedNow()) {
      this.notice('采集已暂停，未记录书签');
      return { ok: false, reason: 'paused' };
    }
    const cleanClip = clip ? clipText(sanitizeWhitespace(clip), 500).text : '';
    if (cleanClip) parts.push(`剪贴板：${cleanClip}`);
    const titleBase = snapshot?.title
      ? `书签 · ${snapshot.process || '窗口'} — ${snapshot.title}`
      : '书签 · 手动标记';
    const result = this.gateway.ingest({
      kind: 'bookmark',
      sourceLabel: '手动书签',
      title: titleBase,
      detail: parts.join('\n') || '手动书签',
      meta: {
        process: snapshot?.process ?? '',
        ...(snapshot?.pid ? { pid: snapshot.pid } : {}),
        hasClipboard: Boolean(cleanClip),
      },
    });
    if (!result.accepted) {
      const reason =
        result.reason === 'duplicate'
          ? '12 秒内已记录过相同书签'
          : result.reason === 'blacklist-window'
            ? '当前窗口命中隐私黑名单，已忽略书签'
            : '书签未记录';
      this.notice(reason);
      return { ok: false, reason: result.reason };
    }
    this.gateway.flushNow();
    this.notice(`已添加书签${snapshot?.process ? `：${snapshot.process}` : ''}`);
    this.emitStatus();
    return { ok: true };
  }

  listCaptures(limit = 50): CollectorListResult {
    const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit)));
    return {
      captures: this.db.listCaptures(safeLimit),
      total: this.db.countCaptures(),
    };
  }

  /** 一键物理删除最近 1 小时采集记录（含内存缓冲、最近截图及重叠切片）。 */
  deleteLastHour(): CollectorDeleteResult {
    const cutoff = new Date(Date.now() - 3_600_000).toISOString();
    const droppedBuffered = this.gateway.dropBufferedSince(cutoff);
    const report = this.db.deleteCapturesSince(cutoff);
    for (const relPath of report.screenshotPaths) {
      const target = path.isAbsolute(relPath) ? relPath : path.join(this.dataDir, relPath);
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch (error) {
        this.logger.warn('Failed to remove deleted screenshot file', {
          target,
          error: String(error),
        });
      }
    }
    const deleted = report.deletedCaptures;
    this.logger.info('Deleted captures from last hour', {
      deleted,
      deletedScreenshots: report.deletedScreenshots,
      deletedSlices: report.deletedSlices,
      droppedBuffered,
      cutoff,
    });
    this.notice(
      `已物理删除最近 1 小时采集记录（${deleted} 条采集 · ${report.deletedScreenshots} 张截图）`,
    );
    const status = this.getStatus();
    this.emitStatus(status);
    this.options.onDataChanged?.();
    return { deleted, status };
  }

  getActiveWindowSnapshot(): ActiveWindowSnapshot | null {
    return this.lastRawSnapshot;
  }

  isCurrentWindowBlocked(): boolean {
    return isWindowBlocked(this.lastRawSnapshot, this.config.blacklistProcesses);
  }

  isPaused(): boolean {
    return this.isPausedNow();
  }

  getStatus(): CollectorStatus {
    const now = Date.now();
    const lastHourIso = new Date(now - 3_600_000).toISOString();
    const paused = this.pausedUntilMs > now;
    return {
      paused,
      pausedUntil: paused ? new Date(this.pausedUntilMs).toISOString() : null,
      whitelistDirs: [...this.config.whitelistDirs],
      blacklistProcesses: this.effectiveBlacklist(),
      shortcut: BOOKMARK_ACCELERATOR,
      shortcutRegistered: this.shortcutRegistered,
      activeWindowAvailable: this.activeWindowCollector.isAvailable(),
      counts: {
        total: this.db.countCaptures(),
        lastHour: this.db.countCaptures(lastHourIso),
        buffered: this.gateway.buffered,
      },
      updatedAt: new Date(now).toISOString(),
    };
  }

  private formatClock(ms: number): string {
    const date = new Date(ms);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  private emitStatus(status = this.getStatus()): void {
    try {
      this.options.onStatusChanged?.(status);
    } catch (error) {
      this.logger.warn('Collector status listener failed', { error: String(error) });
    }
  }

  private notice(body: string): void {
    try {
      this.options.onNotice?.(body);
    } catch {
      // ignore notification failures
    }
  }
}
