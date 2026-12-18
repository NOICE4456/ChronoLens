import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
} from 'electron';
import { LocalDatabase } from './db';
import { registerIpcHandlers } from './ipc';
import { createLogger, type Logger } from './logger';
import { ensureAppDirs, resolveAppPaths } from './paths';

app.setName('ChronoLens');

// ChronoLens 是 2D DOM/SVG 线条板，不依赖 GPU 合成。默认关闭硬件加速，
// 避免 Windows 远程桌面 / 受限沙箱 / 双显卡切换时 GPU 进程反复崩溃导致渲染页白屏；
// 需要硬件加速时可设置环境变量 CHRONOLENS_ENABLE_GPU=1。
if (process.env.CHRONOLENS_ENABLE_GPU !== '1') {
  app.disableHardwareAcceleration();
}

let mainWindow: BrowserWindow | null = null;
let database: LocalDatabase | null = null;
let logger: Logger = createLogger();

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
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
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
      registerIpcHandlers(database, logger);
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

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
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
    logger.info('ChronoLens exiting');
  });

  app.on('will-quit', () => {
    if (database) {
      database.close();
      database = null;
    }
  });
}
