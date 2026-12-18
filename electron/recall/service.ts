import fs from 'node:fs';
import path from 'node:path';
import { desktopCapturer, screen } from 'electron';
import type { LocalDatabase } from '../db';
import type { Logger } from '../logger';
import type {
  CaptureScreenshotResult,
  RecallAggregateResult,
  RecallListSlicesOptions,
  RecallSearchQuery,
  RecallSearchResponse,
  ScreenshotRecord,
  SliceContextResponse,
  TimeSliceRecord,
} from '../../src/types/recall';
import { clipText, redactText, type ActiveWindowSnapshot } from '../collector/privacy';
import type { MediaWorkerClient } from './mediaWorkerClient';
import { SliceEngine, type AggregateOutcome } from './sliceEngine';
import { normalizeOcrText } from './text';

interface ProcessImageResult {
  width: number;
  height: number;
  phash: string;
  webpBytes: number;
  originalBytes: number;
}

interface OcrResponse {
  ok: boolean;
  text?: string;
  engine?: string;
  error?: string;
}

export interface RecallContextProviders {
  getActiveWindow: () => ActiveWindowSnapshot | null;
  isCurrentWindowBlocked: () => boolean;
  isCollectorPaused: () => boolean;
}

export interface RecallServiceOptions {
  db: LocalDatabase;
  logger: Logger;
  dataDir: string;
  worker: MediaWorkerClient;
  onNotice?: (body: string) => void;
}

function safeUnlink(target: string): void {
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // ignore cleanup failures
  }
}

const MAX_OCR_STORE_CHARS = 8000;

/**
 * 本地召回服务：编排切片引擎、截图 WebP + pHash + 后台 OCR（utilityProcess）以及混合召回查询。
 */
export class RecallService {
  private readonly db: LocalDatabase;
  private readonly logger: Logger;
  private readonly dataDir: string;
  private readonly worker: MediaWorkerClient;
  private readonly sliceEngine: SliceEngine;
  private readonly onNotice?: (body: string) => void;

  private providers: RecallContextProviders | null = null;
  private indexTimer: NodeJS.Timeout | null = null;
  private periodicTimer: NodeJS.Timeout | null = null;
  private runIndexPromise: Promise<AggregateOutcome> | null = null;
  private queued = false;
  private stopped = false;

  constructor(options: RecallServiceOptions) {
    this.db = options.db;
    this.logger = options.logger;
    this.dataDir = path.resolve(options.dataDir);
    this.worker = options.worker;
    this.sliceEngine = new SliceEngine(options.db, options.logger);
    this.onNotice = options.onNotice;
  }

  setContextProviders(providers: RecallContextProviders): void {
    this.providers = providers;
  }

  start(): void {
    if (this.stopped) return;
    this.scheduleIndex(300);
    this.periodicTimer = setInterval(() => {
      this.scheduleIndex(50);
    }, 60_000);
    this.periodicTimer.unref?.();
    // 恢复上次异常退出时停留在 pending 的截图 OCR
    const pending = this.db
      .listScreenshots(100)
      .filter((shot) => shot.ocrStatus === 'pending');
    for (const shot of pending) {
      const abs = path.join(this.dataDir, shot.imagePath);
      if (fs.existsSync(abs)) void this.runOcrForScreenshot(shot.id, abs);
      else this.db.updateScreenshotOcr(shot.id, 'failed', '', '', '截图文件缺失');
    }
    this.logger.info('Recall service started', {
      slices: this.db.countTimeSlices(),
      pendingOcr: pending.length,
    });
  }

  stop(): void {
    this.stopped = true;
    if (this.indexTimer) {
      clearTimeout(this.indexTimer);
      this.indexTimer = null;
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
    this.worker.stop();
    this.logger.info('Recall service stopped');
  }

  /** 防抖调度切片聚合并让出事件循环，避免阻塞主窗口。 */
  scheduleIndex(delayMs = 900): void {
    if (this.stopped) return;
    if (this.indexTimer) clearTimeout(this.indexTimer);
    this.indexTimer = setTimeout(() => {
      this.indexTimer = null;
      void this.runIndex();
    }, delayMs);
    this.indexTimer.unref?.();
  }

  private runIndex(): Promise<AggregateOutcome> {
    if (this.runIndexPromise) {
      this.queued = true;
      return this.runIndexPromise;
    }
    const promise = (async () => {
      try {
        return await this.sliceEngine.aggregatePending();
      } catch (error) {
        this.logger.warn('Slice aggregation failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        return { processed: 0, touchedSliceIds: [] };
      } finally {
        this.runIndexPromise = null;
        if (this.queued && !this.stopped) {
          this.queued = false;
          this.scheduleIndex(250);
        }
      }
    })();
    this.runIndexPromise = promise;
    return promise;
  }

  /** 立即处理完所有未切片碎片（供托盘/测试/面板刷新使用）。 */
  async aggregateNow(): Promise<RecallAggregateResult> {
    if (this.indexTimer) {
      clearTimeout(this.indexTimer);
      this.indexTimer = null;
    }
    if (this.runIndexPromise) await this.runIndexPromise;
    const outcome = await this.runIndex();
    return { processed: outcome.processed, slices: this.db.countTimeSlices() };
  }

  searchRecall(query: RecallSearchQuery): RecallSearchResponse {
    return this.db.searchRecall(query);
  }

  listTimeSlices(options: RecallListSlicesOptions = {}): TimeSliceRecord[] {
    return this.db.listTimeSlices(options);
  }

  getSliceContext(sliceId: string): SliceContextResponse | null {
    return this.db.getSliceContext(sliceId);
  }

  listScreenshots(limit = 30): ScreenshotRecord[] {
    return this.db.listScreenshots(limit);
  }

  private notice(body: string): void {
    try {
      this.onNotice?.(body);
    } catch {
      // ignore notice failures
    }
  }

  private async grabScreen(
    id: string,
    tmpDir: string,
  ): Promise<{ path: string; name: string }> {
    const primary = screen.getPrimaryDisplay();
    const scale = primary.scaleFactor || 1;
    const width = Math.max(1, Math.round(primary.size.width * scale));
    const height = Math.max(1, Math.round(primary.size.height * scale));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
      fetchWindowIcons: false,
    });
    const source =
      sources.find((item) => item.display_id === String(primary.id)) ?? sources[0];
    if (!source) throw new Error('未能获取屏幕画面');
    const png = source.thumbnail.toPNG();
    if (!png || png.length === 0) throw new Error('屏幕画面为空');
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const name = `screen-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
      now.getHours(),
    )}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
    const target = path.join(tmpDir, `${id}-input.png`);
    fs.writeFileSync(target, png);
    return { path: target, name };
  }

  /**
   * 截图 → 后台 WebP 压缩 + pHash 去重 → 入库（pending）→ 后台 OCR → 更新索引与切片摘要。
   * 传入 filePath 时处理指定 PNG/JPEG；否则抓取主屏幕。
   */
  async captureScreenshot(filePath?: string): Promise<CaptureScreenshotResult> {
    if (this.providers?.isCollectorPaused()) {
      this.notice('采集已暂停，未截取屏幕');
      return { ok: false, reason: 'paused' };
    }
    if (this.providers?.isCurrentWindowBlocked()) {
      this.notice('当前窗口命中隐私黑名单，已忽略截图');
      return { ok: false, reason: 'blacklist-window' };
    }

    const id = `shot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const screenshotsDir = path.join(this.dataDir, 'screenshots');
    const tmpDir = path.join(screenshotsDir, 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });

    let inputPath = '';
    let tempInput = false;
    let originalName = '';
    const outputPath = path.join(screenshotsDir, `${id}.webp`);
    try {
      if (typeof filePath === 'string' && filePath.trim()) {
        inputPath = path.resolve(filePath.trim());
        if (!fs.existsSync(inputPath)) {
          return { ok: false, reason: '图片文件不存在' };
        }
        const ext = path.extname(inputPath).toLowerCase();
        if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg') {
          return { ok: false, reason: '仅支持 PNG / JPEG 截图' };
        }
        originalName = path.basename(inputPath);
      } else {
        const captured = await this.grabScreen(id, tmpDir);
        inputPath = captured.path;
        originalName = captured.name;
        tempInput = true;
      }

      const processed = await this.worker.request<ProcessImageResult>(
        'process-image',
        { inputPath, outputPath, quality: 72, maxDimension: 1920 },
        45_000,
      );

      // pHash 去重：24 小时内汉明距离 ≤ 6 视为重复截图
      const sinceIso = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
      const duplicate = this.db.findDuplicateScreenshot(processed.phash, 6, sinceIso);
      if (duplicate) {
        safeUnlink(outputPath);
        if (tempInput) safeUnlink(inputPath);
        this.logger.info('Duplicate screenshot skipped', {
          id,
          existingId: duplicate.id,
          distance: duplicate.distance,
        });
        this.notice('检测到重复截图（pHash 相似），已跳过');
        return {
          ok: true,
          duplicate: true,
          existingId: duplicate.id,
          phash: processed.phash,
        };
      }

      const active = this.providers?.getActiveWindow() ?? null;
      const meta: Record<string, string> = {
        source: tempInput ? 'screen' : 'file',
      };
      if (active?.process) meta.process = active.process;
      if (active?.title) {
        meta.windowTitle = redactText(clipText(active.title, 160).text).text;
      }

      const relPath = `screenshots/${id}.webp`;
      const record: ScreenshotRecord = {
        id,
        createdAt: new Date().toISOString(),
        sliceId: null,
        originalName,
        imagePath: relPath,
        width: processed.width,
        height: processed.height,
        bytes: processed.webpBytes,
        originalBytes: processed.originalBytes,
        phash: processed.phash,
        ocrText: '',
        ocrStatus: 'pending',
        ocrEngine: '',
        ocrError: null,
      };
      this.db.insertScreenshot(record, meta);
      if (tempInput) safeUnlink(inputPath);
      this.scheduleIndex(200);
      this.logger.info('Screenshot stored as WebP', {
        id,
        originalName,
        width: processed.width,
        height: processed.height,
        bytes: processed.webpBytes,
        originalBytes: processed.originalBytes,
        phash: processed.phash,
      });
      this.notice('截图已压缩为 WebP，正在后台 OCR…');
      void this.runOcrForScreenshot(id, outputPath);
      return {
        ok: true,
        duplicate: false,
        screenshotId: id,
        imagePath: relPath,
        width: processed.width,
        height: processed.height,
        bytes: processed.webpBytes,
        originalBytes: processed.originalBytes,
        phash: processed.phash,
        ocrPending: true,
      };
    } catch (error) {
      if (tempInput && inputPath) safeUnlink(inputPath);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn('Screenshot processing failed', { error: message });
      return { ok: false, reason: message };
    }
  }

  private async runOcrForScreenshot(id: string, absImagePath: string): Promise<void> {
    try {
      const response = await this.worker.request<OcrResponse>(
        'ocr',
        { imagePath: absImagePath },
        60_000,
      );
      if (!response.ok) {
        this.db.updateScreenshotOcr(
          id,
          'failed',
          '',
          response.engine ?? '',
          response.error ?? 'OCR 失败',
        );
        this.logger.warn('Screenshot OCR failed', {
          id,
          engine: response.engine,
          error: response.error,
        });
        this.scheduleIndex(200);
        return;
      }
      const normalized = normalizeOcrText(response.text ?? '');
      const redacted = redactText(clipText(normalized, MAX_OCR_STORE_CHARS).text);
      const updated = this.db.updateScreenshotOcr(
        id,
        'done',
        redacted.text,
        response.engine ?? 'unknown',
        null,
      );
      this.logger.info('Screenshot OCR finished', {
        id,
        engine: response.engine,
        chars: redacted.text.length,
        redactions: redacted.hits,
      });
      if (updated?.sliceId) {
        this.sliceEngine.refreshSlices([updated.sliceId]);
      } else {
        this.scheduleIndex(150);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.db.updateScreenshotOcr(id, 'failed', '', '', message);
      this.logger.warn('Screenshot OCR error', { id, error: message });
      this.scheduleIndex(200);
    }
  }
}
