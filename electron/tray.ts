import path from 'node:path';
import { shell, Menu, Tray, nativeImage, type MenuItemConstructorOptions, type Tray as TrayType } from 'electron';
import type { CollectorStatus } from '../src/types/capture';
import type { CollectorService } from './collector/service';
import type { Logger } from './logger';

export interface TrayControllerOptions {
  service: CollectorService;
  logger: Logger;
  getWindow: () => Electron.BrowserWindow | null;
  showWindow: () => void;
  hideWindow: () => void;
  quit: () => void;
  onCaptureScreenshot?: () => void;
}

function formatClock(iso: string | null): string {
  if (!iso) return '--:--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatShortcut(accelerator: string): string {
  return accelerator
    .replace('CommandOrControl', process.platform === 'darwin' ? 'Cmd' : 'Ctrl')
    .replace(/\+/g, ' + ');
}

function shortDirLabel(dir: string): string {
  const base = dir.split(/[\\/]+/).filter(Boolean).pop() ?? dir;
  return `${base} — ${dir}`;
}

/** 系统托盘：采集状态、暂停/恢复、白名单目录、手动书签、物理删除与窗口控制。 */
export class TrayController {
  private readonly service: CollectorService;
  private readonly logger: Logger;
  private readonly options: TrayControllerOptions;
  private readonly iconActive: Electron.NativeImage;
  private readonly iconPaused: Electron.NativeImage;
  private tray: TrayType | null = null;
  private status: CollectorStatus | null = null;

  constructor(options: TrayControllerOptions) {
    this.options = options;
    this.service = options.service;
    this.logger = options.logger;
    const assetsDir = path.join(__dirname, 'assets');
    this.iconActive = nativeImage.createFromPath(
      path.join(assetsDir, 'tray-icon.png'),
    );
    this.iconPaused = nativeImage.createFromPath(
      path.join(assetsDir, 'tray-paused.png'),
    );
  }

  create(): void {
    if (this.tray) return;
    const image = this.iconActive.isEmpty() ? undefined : this.iconActive;
    this.tray = image ? new Tray(image) : new Tray(nativeImage.createEmpty());
    this.tray.on('click', () => {
      this.options.showWindow();
      this.refresh();
    });
    this.status = this.service.getStatus();
    this.refresh();
    this.logger.info('System tray created');
  }

  update(status: CollectorStatus): void {
    this.status = status;
    this.refresh();
  }

  refresh(): void {
    if (!this.tray) return;
    const status = this.status ?? this.service.getStatus();
    this.status = status;
    const icon = status.paused ? this.iconPaused : this.iconActive;
    if (!icon.isEmpty()) this.tray.setImage(icon);
    this.tray.setToolTip(
      status.paused
        ? `ChronoLens · 已暂停采集（${formatClock(status.pausedUntil)} 恢复）`
        : 'ChronoLens · 正在采集（本地隐私网关）',
    );
    this.tray.setContextMenu(Menu.buildFromTemplate(this.buildTemplate(status)));
  }

  private buildTemplate(status: CollectorStatus): MenuItemConstructorOptions[] {
    const { service, logger } = this;
    const items: MenuItemConstructorOptions[] = [];

    items.push({
      label: status.paused
        ? `已暂停采集 · ${formatClock(status.pausedUntil)} 恢复`
        : `正在采集 · 最近 1 小时 ${status.counts.lastHour} 条`,
      enabled: false,
    });

    if (status.paused) {
      items.push({
        label: '恢复采集',
        click: () => {
          this.update(service.resume());
        },
      });
    }
    items.push({
      label: '暂停 30 分钟',
      click: () => {
        this.update(service.pause(30));
      },
    });
    items.push({
      label: '暂停 60 分钟',
      click: () => {
        this.update(service.pause(60));
      },
    });

    items.push({ type: 'separator' });

    const dirItems: MenuItemConstructorOptions[] = [
      {
        label: '添加白名单目录…',
        click: () => {
          void service
            .addWhitelistDir()
            .then((next) => this.update(next))
            .catch((error: unknown) =>
              logger.warn('Add whitelist directory failed', {
                error: String(error),
              }),
            );
        },
      },
    ];
    if (status.whitelistDirs.length > 0) {
      dirItems.push({ type: 'separator' });
      for (const dir of status.whitelistDirs) {
        dirItems.push({
          label: shortDirLabel(dir),
          submenu: [
            {
              label: '打开目录',
              click: () => {
                void shell.openPath(dir);
              },
            },
            {
              label: '移出白名单',
              click: () => {
                this.update(service.removeWhitelistDir(dir));
              },
            },
          ],
        });
      }
    } else {
      dirItems.push({ label: '暂无白名单目录（仅采集窗口 / 剪贴板 / 书签）', enabled: false });
    }
    items.push({
      label: `白名单目录（${status.whitelistDirs.length}）`,
      submenu: dirItems,
    });

    items.push({
      label: `手动书签（${formatShortcut(status.shortcut)}）`,
      click: () => {
        void service.addBookmark().then(() => this.refresh());
      },
    });
    items.push({
      label: '截屏并 OCR（WebP + pHash 去重）',
      click: () => {
        this.options.onCaptureScreenshot?.();
      },
    });
    items.push({
      label: '一键物理删除最近 1 小时',
      click: () => {
        const result = service.deleteLastHour();
        this.update(result.status);
      },
    });

    items.push({ type: 'separator' });

    const win = this.options.getWindow();
    const visible = Boolean(win && win.isVisible());
    items.push({
      label: visible ? '隐藏主窗口' : '显示主窗口',
      click: () => {
        if (visible) this.options.hideWindow();
        else this.options.showWindow();
        this.refresh();
      },
    });
    items.push({
      label: '退出 ChronoLens',
      click: () => this.options.quit(),
    });

    return items;
  }

  destroy(): void {
    if (!this.tray) return;
    this.tray.destroy();
    this.tray = null;
  }
}
