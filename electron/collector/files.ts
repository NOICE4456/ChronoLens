import fs from 'node:fs';
import path from 'node:path';
import type { Logger } from '../logger';

export interface FileChangeCandidate {
  fullPath: string;
  rootDir: string;
  relativePath: string;
  action: string;
  size: number;
  eventType: string;
}

export interface DirectoryWatcherOptions {
  logger: Logger;
  /** 应用数据目录（绝对路径），永远不监听，避免采集自身的数据库 / 导出 / 日志。 */
  dataDir: string;
  onChange: (candidate: FileChangeCandidate) => void;
  debounceMs?: number;
}

const IGNORED_SEGMENTS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.nuxt',
  '.vite',
  '.cache',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.idea',
  '.chronolens-data',
  'release',
]);

const IGNORED_BASENAME_RE =
  /(^\.ds_store$|^thumbs\.db$|^desktop\.ini$|\.(tmp|temp|swp|swo|lock|log|part|crdownload|download)$|~$|^#.*#$|\.(tmp|bak)\.\d+$|-(wal|shm)$)/i;

interface WatchedRoot {
  rootDir: string;
  watcher: fs.FSWatcher;
  recursive: boolean;
}

interface PendingChange {
  rootDir: string;
  fullPath: string;
  eventType: string;
  timer: NodeJS.Timeout | null;
}

function normalizeForCompare(target: string): string {
  const resolved = path.resolve(target);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(normalizeForCompare(parent), normalizeForCompare(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function shouldIgnorePath(
  fullPath: string,
  rootDir: string,
  dataDir: string,
): boolean {
  if (isInside(dataDir, fullPath)) return true;
  const rel = path.relative(rootDir, fullPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return true;
  const segments = rel.split(/[\\/]+/).filter(Boolean);
  for (const segment of segments) {
    const lower = segment.toLowerCase();
    if (IGNORED_SEGMENTS.has(lower) || /^release[-_.]/.test(lower)) return true;
  }
  const base = segments[segments.length - 1] ?? '';
  return IGNORED_BASENAME_RE.test(base);
}

/**
 * 白名单目录监听：基于 fs.watch（Windows/macOS 递归，Linux 退回顶层），
 * 仅采集文件元数据（路径 / 大小 / 动作），不读取文件内容；同一路径防抖合并。
 */
export class DirectoryWatcher {
  private readonly logger: Logger;
  private readonly dataDir: string;
  private readonly onChange: DirectoryWatcherOptions['onChange'];
  private readonly debounceMs: number;
  private readonly roots = new Map<string, WatchedRoot>();
  private readonly pending = new Map<string, PendingChange>();
  private destroyed = false;

  constructor(options: DirectoryWatcherOptions) {
    this.logger = options.logger;
    this.dataDir = path.resolve(options.dataDir);
    this.onChange = options.onChange;
    this.debounceMs = options.debounceMs ?? 1200;
  }

  /** 用新的白名单目录集合同步监听（增量增删）；暂停后恢复时也会重新激活。 */
  syncDirs(dirs: readonly string[]): void {
    this.destroyed = false;
    const desired = new Map<string, string>();
    for (const dir of dirs) {
      const resolved = path.resolve(dir);
      if (isInside(this.dataDir, resolved)) continue;
      desired.set(normalizeForCompare(resolved), resolved);
    }
    // 移除不再白名单的目录
    for (const [key, entry] of this.roots) {
      if (!desired.has(key)) {
        entry.watcher.close();
        this.roots.delete(key);
        this.clearPendingUnder(entry.rootDir);
      }
    }
    // 新增白名单目录
    for (const [key, dir] of desired) {
      if (this.roots.has(key)) continue;
      this.watchRoot(dir);
    }
  }

  stop(): void {
    this.destroyed = true;
    for (const entry of this.roots.values()) entry.watcher.close();
    this.roots.clear();
    for (const item of this.pending.values()) {
      if (item.timer) clearTimeout(item.timer);
    }
    this.pending.clear();
  }

  get watchedRoots(): string[] {
    return [...this.roots.values()].map((entry) => entry.rootDir);
  }

  private watchRoot(rootDir: string): void {
    try {
      const stat = fs.statSync(rootDir);
      if (!stat.isDirectory()) return;
    } catch {
      this.logger.warn('Whitelist directory missing, skipped', { dir: rootDir });
      return;
    }
    let recursive = process.platform === 'win32' || process.platform === 'darwin';
    let watcher: fs.FSWatcher | null = null;
    while (!watcher) {
      try {
        watcher = fs.watch(
          rootDir,
          recursive ? { recursive: true, persistent: false } : { persistent: false },
          (eventType, filename) => {
            this.handleEvent(rootDir, eventType, filename);
          },
        );
      } catch (error) {
        if (recursive) {
          recursive = false;
          continue;
        }
        this.logger.warn('Failed to watch directory', {
          dir: rootDir,
          error: String(error),
        });
        return;
      }
    }
    watcher.on('error', (error) => {
      this.logger.warn('Directory watcher error', {
        dir: rootDir,
        error: String(error),
      });
    });
    this.roots.set(normalizeForCompare(rootDir), { rootDir, watcher, recursive });
    this.logger.info('Watching whitelist directory', { dir: rootDir, recursive });
  }

  private handleEvent(
    rootDir: string,
    eventType: string,
    filename: string | Buffer | null,
  ): void {
    if (this.destroyed || filename === null) return;
    const relative = typeof filename === 'string' ? filename : filename.toString('utf8');
    if (!relative) return;
    const fullPath = path.resolve(rootDir, relative);
    if (shouldIgnorePath(fullPath, rootDir, this.dataDir)) return;

    const key = normalizeForCompare(fullPath);
    const existing = this.pending.get(key);
    if (existing) {
      if (existing.timer) clearTimeout(existing.timer);
      existing.eventType = eventType;
      existing.timer = this.scheduleEmit(existing);
      return;
    }
    const item: PendingChange = {
      rootDir,
      fullPath,
      eventType,
      timer: null,
    };
    item.timer = this.scheduleEmit(item);
    this.pending.set(key, item);
  }

  private scheduleEmit(item: PendingChange): NodeJS.Timeout {
    const timer = setTimeout(() => {
      this.pending.delete(normalizeForCompare(item.fullPath));
      this.emitChange(item.rootDir, item.fullPath, item.eventType);
    }, this.debounceMs);
    timer.unref?.();
    return timer;
  }

  private emitChange(rootDir: string, fullPath: string, eventType: string): void {
    if (this.destroyed) return;
    if (shouldIgnorePath(fullPath, rootDir, this.dataDir)) return;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      // 文件已被删除 / 重命名掉，不产生记录，避免刷屏
      return;
    }
    if (!stat.isFile()) return;
    const relativePath = path.relative(rootDir, fullPath);
    const action = eventType === 'rename' ? '新增 / 重命名' : '内容改动';
    this.onChange({
      fullPath,
      rootDir,
      relativePath,
      action,
      size: stat.size,
      eventType,
    });
  }

  private clearPendingUnder(rootDir: string): void {
    for (const [key, item] of this.pending) {
      if (isInside(rootDir, item.fullPath)) {
        if (item.timer) clearTimeout(item.timer);
        this.pending.delete(key);
      }
    }
  }
}
