import { utilityProcess, type UtilityProcess } from 'electron';
import type { Logger } from '../logger';

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * 主进程 → utilityProcess 媒体工作进程（WebP 压缩 / pHash / OCR）的异步 RPC 客户端。
 * 所有重计算都发生在独立子进程中，不阻塞主进程与渲染进程。
 */
export class MediaWorkerClient {
  private readonly workerPath: string;
  private readonly logger: Logger;
  private child: UtilityProcess | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingJob>();
  private stopped = false;

  constructor(workerPath: string, logger: Logger) {
    this.workerPath = workerPath;
    this.logger = logger;
  }

  private ensureChild(): UtilityProcess {
    if (this.child) return this.child;
    const child = utilityProcess.fork(this.workerPath, [], {
      serviceName: 'ChronoLens Media Worker',
      stdio: 'ignore',
      env: { ...process.env },
    });
    child.on('message', (message: unknown) => this.handleMessage(message));
    child.on('exit', (code) => {
      if (this.child === child) this.child = null;
      if (!this.stopped) this.logger.warn('Media worker exited', { code });
      for (const [id, job] of this.pending) {
        clearTimeout(job.timer);
        job.reject(new Error(`Media worker exited (${code})`));
        this.pending.delete(id);
      }
    });
    this.child = child;
    return child;
  }

  private handleMessage(raw: unknown): void {
    const wrapped = raw as { data?: unknown } | null;
    const message = (
      wrapped && typeof wrapped === 'object' && 'data' in wrapped && wrapped.data
        ? wrapped.data
        : raw
    ) as { id?: number; ok?: boolean; result?: unknown; error?: string };
    if (!message || typeof message.id !== 'number') return;
    const job = this.pending.get(message.id);
    if (!job) return;
    this.pending.delete(message.id);
    clearTimeout(job.timer);
    if (message.ok) job.resolve(message.result);
    else job.reject(new Error(message.error || 'Media worker job failed'));
  }

  request<T>(
    type: 'process-image' | 'ocr',
    payload: Record<string, unknown>,
    timeoutMs = 45_000,
  ): Promise<T> {
    if (this.stopped) return Promise.reject(new Error('Media worker stopped'));
    let child: UtilityProcess;
    try {
      child = this.ensureChild();
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Media worker timeout after ${timeoutMs}ms (${type})`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      try {
        child.postMessage({ id, type, payload });
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  stop(): void {
    this.stopped = true;
    for (const [id, job] of this.pending) {
      clearTimeout(job.timer);
      job.reject(new Error('Media worker stopped'));
      this.pending.delete(id);
    }
    if (this.child) {
      const child = this.child;
      this.child = null;
      try {
        child.kill();
      } catch {
        // ignore
      }
    }
  }
}
