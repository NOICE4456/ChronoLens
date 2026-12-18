import fs from 'node:fs';
import path from 'node:path';
import { app, ipcMain, shell } from 'electron';
import type {
  OpenDirKind,
  SaveExportInput,
  SaveExportResult,
} from '../src/types/bridge';
import type { LocalDatabase } from './db';
import type { Logger } from './logger';

function sanitizeExportFilename(raw: unknown): string {
  const source =
    typeof raw === 'string' && raw.trim() ? raw.trim() : 'chronolens-review.md';
  const base = path
    .basename(source)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\.+$/g, '')
    .trim();
  const safe = base || 'chronolens-review.md';
  return safe.toLowerCase().endsWith('.md') ? safe : `${safe}.md`;
}

function writeExportFile(
  exportsDir: string,
  input: SaveExportInput,
  logger: Logger,
): SaveExportResult {
  if (!input || typeof input.content !== 'string') {
    throw new Error('Invalid export payload');
  }
  const requested = sanitizeExportFilename(input.filename);
  let filename = requested;
  let attempt = 2;
  while (fs.existsSync(path.join(exportsDir, filename))) {
    filename = requested.replace(/\.md$/i, `-${attempt}.md`);
    attempt += 1;
  }
  const filePath = path.join(exportsDir, filename);
  fs.writeFileSync(filePath, input.content, 'utf8');
  const bytes = Buffer.byteLength(input.content, 'utf8');
  logger.info('Markdown export saved', { filePath, bytes });
  return { filePath, filename, bytes };
}

export function registerIpcHandlers(
  db: LocalDatabase,
  logger: Logger,
): void {
  const paths = db.paths;
  const dirMap: Record<OpenDirKind, string> = {
    data: paths.dataDir,
    backups: paths.backupsDir,
    exports: paths.exportsDir,
    attachments: paths.attachmentsDir,
    logs: paths.logsDir,
  };

  ipcMain.handle('app:info', () => db.getAppInfo(app.getVersion(), app.isPackaged));

  ipcMain.handle('state:load', () => db.loadState());

  ipcMain.handle('state:save', (_event, state: unknown) => db.saveState(state));

  ipcMain.on('state:save-sync', (event, state: unknown) => {
    if (!db.isOpen) {
      event.returnValue = { ok: false, error: 'Database is closed' };
      return;
    }
    try {
      const result = db.saveState(state);
      event.returnValue = { ok: true, savedAt: result.savedAt };
    } catch (error) {
      logger.error('Synchronous state save failed', error);
      event.returnValue = {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });

  ipcMain.handle(
    'search:query',
    (_event, payload: { query?: unknown; caseId?: unknown } | undefined) => {
      const query = typeof payload?.query === 'string' ? payload.query : '';
      const caseId =
        typeof payload?.caseId === 'string' ? payload.caseId : undefined;
      return db.search(query, caseId);
    },
  );

  ipcMain.handle('db:backup', () => db.backup());

  ipcMain.handle('export:save', (_event, input: SaveExportInput) => {
    try {
      return writeExportFile(paths.exportsDir, input, logger);
    } catch (error) {
      logger.error('Saving export failed', error);
      throw error;
    }
  });

  ipcMain.handle('app:open-dir', async (_event, kind: OpenDirKind) => {
    const target = dirMap[kind] ?? paths.dataDir;
    fs.mkdirSync(target, { recursive: true });
    const error = await shell.openPath(target);
    if (error) logger.warn('shell.openPath returned an error', { target, error });
    return { ok: !error, path: target, ...(error ? { error } : {}) };
  });

  logger.info('IPC handlers registered', {
    channels: [
      'app:info',
      'state:load',
      'state:save',
      'state:save-sync',
      'search:query',
      'db:backup',
      'export:save',
      'app:open-dir',
    ],
  });
}
