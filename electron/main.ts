import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  dialog,
  shell,
} from 'electron';
import { CollectorService } from './collector/service';
import { LocalDatabase } from './db';
import { registerIpcHandlers } from './ipc';
import { createLogger, type Logger } from './logger';
import { ensureAppDirs, resolveAppPaths } from './paths';
import { MediaWorkerClient } from './recall/mediaWorkerClient';
import { RecallService } from './recall/service';
import { TrayController } from './tray';

app.setName('ChronoLens');

// ChronoLens 是 2D DOM/SVG 线条板，不依赖 GPU 合成。默认关闭硬件加速，
// 避免 Windows 远程桌面 / 受限沙箱 / 双显卡切换时 GPU 进程反复崩溃导致渲染页白屏；
// 需要硬件加速时可设置环境变量 CHRONOLENS_ENABLE_GPU=1。
if (process.env.CHRONOLENS_ENABLE_GPU !== '1') {
  app.disableHardwareAcceleration();
}

let mainWindow: BrowserWindow | null = null;
let database: LocalDatabase | null = null;
let collector: CollectorService | null = null;
let recallService: RecallService | null = null;
let trayController: TrayController | null = null;
let logger: Logger = createLogger();
let isQuitting = false;
let closeHintShown = false;

function showNotice(body: string): void {
  logger.info('Notice shown', { body });
  try {
    if (Notification.isSupported()) {
      new Notification({ title: 'ChronoLens', body, silent: false }).show();
    }
  } catch (error) {
    logger.warn('Notification failed', { error: String(error) });
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function hideMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
  logger.info('Main window hidden to tray');
}

/** utilityProcess 无法直接读取 asar 内条目时，改用 electron-builder 解包出的 app.asar.unpacked 路径。 */
function resolveMediaWorkerPath(): string {
  const base = path.join(__dirname, 'media-worker.cjs');
  if (/app\.asar[\\/]/.test(base)) {
    return base.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  }
  return base;
}

function resolveDataDir(): string {
  const override = process.env.CHRONOLENS_DATA_DIR?.trim();
  if (override) return path.resolve(override);
  return app.getPath('userData');
}

function resolveEntryUrl(): { type: 'url'; value: string } | { type: 'file'; value: string } {
  const devUrl = process.env.CHRONOLENS_DEV_URL?.trim();
  if (devUrl) return { type: 'url', value: devUrl };
  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  if (fs.existsSync(indexHtml)) return { type: 'file', value: indexHtml };
  return { type: 'url', value: 'http://127.0.0.1:5173/' };
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#ffffff',
    title: 'ChronoLens',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
    logger.info('Main window shown');
  });

  // 关闭窗口时隐藏到托盘继续后台采集；从托盘「退出」或显式退出时真正关闭
  win.on('close', (event) => {
    if (isQuitting || process.env.CHRONOLENS_CLOSE_TO_TRAY === '0') return;
    event.preventDefault();
    win.hide();
    logger.info('Main window hidden to tray');
    if (!closeHintShown) {
      closeHintShown = true;
      showNotice('ChronoLens 已隐藏到托盘，采集继续在后台运行');
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  const entry = resolveEntryUrl();
  const allowedPrefix =
    entry.type === 'file' ? 'file://' : new URL(entry.value).origin;
  win.webContents.on('will-navigate', (event, url) => {
    const isAllowed = url.startsWith(allowedPrefix);
    if (!isAllowed) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        win.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }

  if (entry.type === 'file') {
    void win.loadFile(entry.value);
    logger.info('Loading packaged renderer build', { file: entry.value });
  } else {
    void win.loadURL(entry.value);
    logger.info('Loading renderer URL', { url: entry.value });
  }

  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.noice.chronolens');
    Menu.setApplicationMenu(null);

    const paths = resolveAppPaths(resolveDataDir());
    ensureAppDirs(paths);
    logger = createLogger(paths.logPath);
    logger.info('ChronoLens starting', {
      version: app.getVersion(),
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
      packaged: app.isPackaged,
      dataDir: paths.dataDir,
    });

    try {
      database = new LocalDatabase(paths, logger);
      recallService = new RecallService({
        db: database,
        logger,
        dataDir: paths.dataDir,
        worker: new MediaWorkerClient(resolveMediaWorkerPath(), logger),
        onNotice: (body) => showNotice(body),
      });
      collector = new CollectorService({
        db: database,
        logger,
        dataDir: paths.dataDir,
        getParentWindow: () =>
          mainWindow && !mainWindow.isDestroyed() ? mainWindow : null,
        onStatusChanged: (status) => trayController?.update(status),
        onNotice: (body) => showNotice(body),
        onDataChanged: () => recallService?.scheduleIndex(),
      });
      recallService.setContextProviders({
        getActiveWindow: () => collector?.getActiveWindowSnapshot() ?? null,
        isCurrentWindowBlocked: () =>
          collector?.isCurrentWindowBlocked() ?? false,
        isCollectorPaused: () => collector?.isPaused() ?? false,
      });
      registerIpcHandlers(database, logger, collector, recallService);
    } catch (error) {
      logger.error('Failed to initialize local database', error);
      dialog.showErrorBox(
        'ChronoLens 启动失败',
        `本地数据库初始化失败：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      app.quit();
      return;
    }

    mainWindow = createMainWindow();
    trayController = new TrayController({
      service: collector,
      logger,
      getWindow: () => mainWindow,
      showWindow: showMainWindow,
      hideWindow: hideMainWindow,
      quit: () => {
        isQuitting = true;
        app.quit();
      },
      onCaptureScreenshot: () => {
        if (!recallService) return;
        void recallService
          .captureScreenshot()
          .then((result) => {
            if (!result.ok && result.reason) {
              showNotice(`截屏失败：${result.reason}`);
            }
          })
          .catch((error: unknown) => {
            showNotice(
              `截屏失败：${error instanceof Error ? error.message : String(error)}`,
            );
          });
      },
    });
    trayController.create();
    collector.start();
    recallService.start();

    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        mainWindow = createMainWindow();
      } else {
        showMainWindow();
      }
    });
  }).catch((error) => {
    logger.error('Unexpected startup error', error);
    dialog.showErrorBox(
      'ChronoLens 启动失败',
      error instanceof Error ? error.stack ?? error.message : String(error),
    );
    app.quit();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    logger.info('ChronoLens exiting');
  });

  app.on('will-quit', () => {
    trayController?.destroy();
    trayController = null;
    collector?.stop();
    collector = null;
    recallService?.stop();
    recallService = null;
    if (database) {
      database.close();
      database = null;
    }
  });
}
