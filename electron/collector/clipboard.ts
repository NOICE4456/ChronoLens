import { createHash } from 'node:crypto';
import { clipboard } from 'electron';
import type { Logger } from '../logger';

export interface ClipboardCollectorOptions {
  logger: Logger;
  /** 命中隐私环境（密码管理器 / 隐身窗口）时返回 true。 */
  isBlocked: () => boolean;
  /** 经过防抖后的剪贴板文本回调（原始文本，交由隐私网关处理）。 */
  onText: (text: string, meta: { length: number; truncated: boolean }) => void;
  pollIntervalMs?: number;
  debounceMs?: number;
  /** 超过此长度的复制内容直接丢弃（大文件 / 富内容）。 */
  maxRawChars?: number;
  /** 落库前截断长度。 */
  maxStoredChars?: number;
}

function hashText(text: string): string {
  return createHash('sha1').update(text).digest('hex');
}

/**
 * 剪贴板轮询采集（Electron 45 的 clipboard.readText 为异步 Promise）：
 * 只在内容变化时触发，连续变化做尾沿防抖，并限制文本长度。
 */
export class ClipboardCollector {
  private readonly logger: Logger;
  private readonly isBlocked: () => boolean;
  private readonly onText: ClipboardCollectorOptions['onText'];
  private readonly pollIntervalMs: number;
  private readonly debounceMs: number;
  private readonly maxRawChars: number;
  private readonly maxStoredChars: number;

  private timer: NodeJS.Timeout | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private lastHash = '';
  private running = false;
  private reading = false;
  private baselineReady = false;

  constructor(options: ClipboardCollectorOptions) {
    this.logger = options.logger;
    this.isBlocked = options.isBlocked;
    this.onText = options.onText;
    this.pollIntervalMs = options.pollIntervalMs ?? 900;
    this.debounceMs = options.debounceMs ?? 400;
    this.maxRawChars = options.maxRawChars ?? 20_000;
    this.maxStoredChars = options.maxStoredChars ?? 4000;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.baselineReady = false;
    // 以启动时的剪贴板为基线，避免把启动前残留内容误采集
    void this.initBaseline();
    this.timer = setInterval(() => {
      void this.poll();
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    this.running = false;
    this.baselineReady = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private async safeRead(): Promise<string> {
    try {
      return (await clipboard.readText()) ?? '';
    } catch (error) {
      this.logger.warn('Clipboard read failed', { error: String(error) });
      return '';
    }
  }

  private async initBaseline(): Promise<void> {
    const text = await this.safeRead();
    if (!this.running) return;
    this.lastHash = text ? hashText(text) : '';
    this.baselineReady = true;
  }

  private async poll(): Promise<void> {
    if (!this.running || !this.baselineReady || this.reading) return;
    this.reading = true;
    try {
      const text = await this.safeRead();
      if (!this.running || !text) return;
      const hash = hashText(text);
      if (hash === this.lastHash) return;
      this.lastHash = hash;

      // 超长内容（大段文件 / Base64）直接忽略，避免无意义的隐私暴露
      if (text.length > this.maxRawChars) return;

      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        void this.commit(hash);
      }, this.debounceMs);
      this.debounceTimer.unref?.();
    } finally {
      this.reading = false;
    }
  }

  private async commit(hash: string): Promise<void> {
    if (!this.running) return;
    // 延迟确认：只有剪贴板仍是这份内容时才采集
    const current = await this.safeRead();
    if (!this.running || !current || hashText(current) !== hash) return;
    if (this.isBlocked()) return;
    this.onText(current, {
      length: current.length,
      truncated: current.length > this.maxStoredChars,
    });
  }
}
