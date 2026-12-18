import fs from 'node:fs';
import path from 'node:path';
import type { AppPaths } from '../src/types/bridge';

/**
 * 本地数据目录规范：
 * <dataDir>/
 *   chronolens.db  (+ -wal / -shm)
 *   backups/
 *   exports/
 *   attachments/
 *   logs/main.log
 */
export function resolveAppPaths(dataDir: string): AppPaths {
  const root = path.resolve(dataDir);
  const logsDir = path.join(root, 'logs');
  return {
    dataDir: root,
    dbPath: path.join(root, 'chronolens.db'),
    backupsDir: path.join(root, 'backups'),
    exportsDir: path.join(root, 'exports'),
    attachmentsDir: path.join(root, 'attachments'),
    logsDir,
    logPath: path.join(logsDir, 'main.log'),
  };
}

export function ensureAppDirs(paths: AppPaths): void {
  for (const dir of [
    paths.dataDir,
    paths.backupsDir,
    paths.exportsDir,
    paths.attachmentsDir,
    paths.logsDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
