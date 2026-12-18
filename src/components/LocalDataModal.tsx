import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  Database,
  Download,
  FolderOpen,
  FolderPlus,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { getDesktopBridge } from '../lib/desktopBridge';
import type {
  CaptureRecord,
  CollectorStatus,
} from '../types/capture';
import type {
  DesktopAppInfo,
  DesktopSearchResponse,
  DesktopSearchResult,
  OpenDirKind,
} from '../types/bridge';
import { Modal } from './Modal';

interface LocalDataModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
  onSaveExport: () => Promise<string | null>;
  /** 点击搜索结果后，在画布/时间线中定位对应条目。 */
  onSelectResult: (result: DesktopSearchResult) => void;
}

const ENTITY_LABEL: Record<string, string> = {
  event: '证据',
  hypothesis: '假设',
  conclusion: '结论',
};

const CAPTURE_KIND_LABEL: Record<string, string> = {
  clipboard: '剪贴板',
  file: '文件',
  window: '窗口',
  bookmark: '书签',
};

const CAPTURE_KIND_TONE: Record<string, string> = {
  clipboard: 'border-line bg-paper text-ink-2',
  file: 'border-ochre-line bg-ochre-soft text-ochre',
  window: 'border-accent-line bg-accent-soft text-accent',
  bookmark: 'border-sage-line bg-sage-soft text-sage',
};

function formatCaptureTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatClockLabel(iso: string | null): string {
  if (!iso) return '--:--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatShortcutLabel(accelerator: string): string {
  return accelerator
    .replace('CommandOrControl', 'Ctrl')
    .replace(/\+/g, ' + ');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function DirectoryConvention({ dataDir }: { dataDir?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="break-all font-mono text-[12.5px] font-semibold text-ink">
        {dataDir ?? '%APPDATA%\\ChronoLens'}
      </div>
      <ul className="mt-2 space-y-1 font-mono text-[12px] leading-relaxed text-ink-2">
        <li>├─ chronolens.db (+ chronolens.db-wal / -shm)</li>
        <li>├─ backups/ — VACUUM INTO 数据库快照</li>
        <li>├─ exports/ — Markdown 复盘导出</li>
        <li>├─ attachments/ — 截图附件预留目录</li>
        <li>└─ logs/main.log — 主进程运行日志</li>
      </ul>
    </div>
  );
}

export function LocalDataModal({
  open,
  onClose,
  onToast,
  onSaveExport,
  onSelectResult,
}: LocalDataModalProps) {
  const bridge = getDesktopBridge();
  const [info, setInfo] = useState<DesktopAppInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<DesktopSearchResponse | null>(
    null,
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'backup' | 'export' | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);
  const [collectorStatus, setCollectorStatus] = useState<CollectorStatus | null>(
    null,
  );
  const [captures, setCaptures] = useState<CaptureRecord[]>([]);
  const [collectorError, setCollectorError] = useState<string | null>(null);
  const [collectorBusy, setCollectorBusy] = useState<
    'pause' | 'resume' | 'dir' | 'delete' | 'bookmark' | null
  >(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSearchResult(null);
    setSearchError(null);
    setInfoError(null);
    setLastBackup(null);
    setLastExport(null);
    if (!bridge) return;
    let cancelled = false;
    bridge
      .getAppInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setInfoError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      cancelled = true;
      searchSeq.current += 1;
    };
  }, [open, bridge]);

  useEffect(() => {
    if (!open || !bridge) return;
    const trimmed = query.trim();
    if (!trimmed) {
      searchSeq.current += 1;
      setSearchResult(null);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      bridge
        .search(trimmed)
        .then((result) => {
          if (seq !== searchSeq.current) return;
          setSearchResult(result);
          setSearching(false);
        })
        .catch((error: unknown) => {
          if (seq !== searchSeq.current) return;
          setSearchError(error instanceof Error ? error.message : String(error));
          setSearching(false);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, open, bridge]);

  useEffect(() => {
    if (!open || !bridge) return;
    let cancelled = false;
    const refresh = () => {
      Promise.all([bridge.getCollectorStatus(), bridge.listCaptures(20)])
        .then(([status, list]) => {
          if (cancelled) return;
          setCollectorStatus(status);
          setCaptures(list.captures);
          setCollectorError(null);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setCollectorError(
            error instanceof Error ? error.message : String(error),
          );
        });
    };
    refresh();
    const poll = window.setInterval(refresh, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, [open, bridge]);

  if (!open) return null;

  const handleOpenDir = async (kind: OpenDirKind) => {
    if (!bridge) return;
    try {
      const result = await bridge.openDir(kind);
      if (!result.ok) {
        onToast(`无法打开目录：${result.error ?? result.path}`, 'warning');
      }
    } catch (error) {
      onToast(
        `无法打开目录：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    }
  };

  const handleBackup = async () => {
    if (!bridge || busy) return;
    setBusy('backup');
    try {
      const result = await bridge.createBackup();
      setLastBackup(result.filePath);
      onToast(`数据库已备份：${result.filename}`, 'success');
      bridge
        .getAppInfo()
        .then(setInfo)
        .catch(() => undefined);
    } catch (error) {
      onToast(
        `备份失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleSaveExport = async () => {
    if (busy) return;
    setBusy('export');
    try {
      const filePath = await onSaveExport();
      if (filePath) setLastExport(filePath);
    } finally {
      setBusy(null);
    }
  };

  const refreshCollector = async () => {
    if (!bridge) return;
    try {
      const [status, list] = await Promise.all([
        bridge.getCollectorStatus(),
        bridge.listCaptures(20),
      ]);
      setCollectorStatus(status);
      setCaptures(list.captures);
      setCollectorError(null);
    } catch (error) {
      setCollectorError(error instanceof Error ? error.message : String(error));
    }
  };

  const handlePauseCollector = async (minutes: number) => {
    if (!bridge || collectorBusy) return;
    setCollectorBusy('pause');
    try {
      const status = await bridge.pauseCollector(minutes);
      setCollectorStatus(status);
      onToast(`已暂停采集 ${minutes} 分钟`, 'info');
    } catch (error) {
      onToast(
        `暂停采集失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCollectorBusy(null);
    }
  };

  const handleResumeCollector = async () => {
    if (!bridge || collectorBusy) return;
    setCollectorBusy('resume');
    try {
      const status = await bridge.resumeCollector();
      setCollectorStatus(status);
      onToast('采集已恢复', 'success');
    } catch (error) {
      onToast(
        `恢复采集失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCollectorBusy(null);
    }
  };

  const handleAddWhitelistDir = async () => {
    if (!bridge || collectorBusy) return;
    setCollectorBusy('dir');
    try {
      const status = await bridge.addWhitelistDir();
      setCollectorStatus(status);
    } catch (error) {
      onToast(
        `添加目录失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCollectorBusy(null);
    }
  };

  const handleRemoveWhitelistDir = async (dir: string) => {
    if (!bridge) return;
    try {
      const status = await bridge.removeWhitelistDir(dir);
      setCollectorStatus(status);
      onToast('已移出白名单目录', 'info');
    } catch (error) {
      onToast(
        `移除目录失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    }
  };

  const handleAddBookmark = async () => {
    if (!bridge || collectorBusy) return;
    setCollectorBusy('bookmark');
    try {
      const result = await bridge.addBookmark();
      onToast(
        result.ok ? '已添加书签' : `未记录书签：${result.reason ?? '未知原因'}`,
        result.ok ? 'success' : 'info',
      );
      await refreshCollector();
    } catch (error) {
      onToast(
        `添加书签失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCollectorBusy(null);
    }
  };

  const handleDeleteCaptures = async () => {
    if (!bridge || collectorBusy) return;
    setCollectorBusy('delete');
    try {
      const result = await bridge.deleteCapturesLastHour();
      setCollectorStatus(result.status);
      await refreshCollector();
      onToast(
        `已物理删除最近 1 小时采集记录（${result.deleted} 条）`,
        'success',
      );
    } catch (error) {
      onToast(
        `删除失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCollectorBusy(null);
    }
  };

  return (
    <Modal
      title="本地数据"
      subtitle={
        bridge
          ? 'SQLite（WAL + FTS5）本地底座、目录规范与全文搜索'
          : '浏览器 Mock 模式 · 桌面端将连接 SQLite 本地底座'
      }
      icon={<Database size={17} />}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <span className="mr-auto hidden font-mono text-[11.5px] text-muted sm:inline">
            {bridge ? 'Electron IPC · contextBridge' : 'Web fallback · localStorage'}
          </span>
          <button
            type="button"
            className="btn-secondary"
            disabled={!bridge}
            onClick={() => handleOpenDir('data')}
          >
            <FolderOpen size={14} />
            打开数据目录
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={!bridge || busy === 'backup'}
            onClick={handleBackup}
          >
            <Archive size={14} />
            {busy === 'backup' ? '备份中…' : '备份数据库'}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!bridge || busy === 'export'}
            onClick={handleSaveExport}
          >
            <Download size={14} />
            {busy === 'export' ? '保存中…' : '保存复盘'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {!bridge && (
          <div className="rounded-xl border border-ochre-line bg-ochre-soft px-3.5 py-3 text-[13.5px] leading-relaxed text-ink-2">
            当前运行在浏览器 Mock 模式。使用{' '}
            <code className="rounded border border-line bg-paper px-1 py-0.5 font-mono text-[12.5px] text-ink">
              npm run desktop:dev
            </code>{' '}
            或{' '}
            <code className="rounded border border-line bg-paper px-1 py-0.5 font-mono text-[12.5px] text-ink">
              npm run desktop:start
            </code>{' '}
            启动 Electron 后，即可连接本地 SQLite 数据库、全文搜索与备份导出。
          </div>
        )}

        {bridge && (
          <div>
            <div className="field-label">
              <span>全文搜索</span>
              <span className="text-[11.5px] font-medium normal-case tracking-normal text-muted">
                FTS5 trigram · 少于 3 字自动 LIKE 兜底
              </span>
            </div>
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="inspector-input pl-9"
                placeholder="搜索事件、假设、结论、原始日志与笔记…"
                aria-label="全文搜索本地数据"
                autoFocus
              />
            </div>
            {searching && (
              <div className="mt-2 text-[13px] text-muted">正在搜索…</div>
            )}
            {searchError && (
              <div className="mt-2 rounded-lg border border-brick-line bg-brick-soft px-3 py-2 text-[13px] text-brick">
                搜索失败：{searchError}
              </div>
            )}
            {searchResult && !searching && (
              <div className="mt-2">
                <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted">
                  <span>{searchResult.results.length} 条结果</span>
                  <span className="rounded-md border border-line bg-panel px-1.5 py-0.5 font-mono text-[11px]">
                    {searchResult.engine === 'fts5'
                      ? 'FTS5 · trigram'
                      : 'LIKE · 兜底'}
                  </span>
                </div>
                {searchResult.results.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line px-3 py-3 text-[13.5px] text-muted">
                    未找到匹配记录。
                  </div>
                ) : (
                  <div className="scroll-slim max-h-[176px] space-y-1.5 overflow-y-auto pr-1">
                    {searchResult.results.map((result) => (
                      <button
                        key={`${result.entityType}-${result.entityId}`}
                        type="button"
                        onClick={() => onSelectResult(result)}
                        title="点击定位到画布或时间线"
                        className="block w-full rounded-lg border border-line bg-panel px-3 py-2 text-left transition-colors hover:border-line-strong hover:bg-panel-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
                            {result.caseCode}
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[11.5px] font-bold ${
                              result.entityType === 'event'
                                ? 'text-accent'
                                : result.entityType === 'hypothesis'
                                  ? 'text-sage'
                                  : 'text-ochre'
                            }`}
                          >
                            {ENTITY_LABEL[result.entityType]}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">
                            {result.title}
                          </span>
                          <span className="shrink-0 text-[12px] font-semibold text-muted">
                            定位 →
                          </span>
                        </div>
                        {result.snippet && (
                          <div className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-2">
                            {result.snippet}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {bridge && (
          <div
            data-testid="collector-panel"
            className="rounded-xl border border-line bg-panel p-3"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${
                  collectorStatus?.paused
                    ? 'border-line bg-paper text-muted'
                    : 'border-sage-line bg-sage-soft text-sage'
                }`}
              >
                <ShieldCheck size={16} />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold text-ink">
                  采集管线与隐私网关
                </div>
                <div className="mt-0.5 text-[11.5px] text-muted">
                  {collectorStatus
                    ? collectorStatus.paused
                      ? `已暂停采集 · ${formatClockLabel(collectorStatus.pausedUntil)} 自动恢复`
                      : `正在采集 · 最近 1 小时 ${collectorStatus.counts.lastHour} 条 · 累计 ${collectorStatus.counts.total} 条`
                    : '正在读取采集状态…'}
                </div>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {collectorStatus?.paused ? (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={Boolean(collectorBusy)}
                    onClick={() => handleResumeCollector()}
                    data-testid="collector-resume"
                  >
                    <Play size={13} />
                    恢复采集
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={Boolean(collectorBusy) || !collectorStatus}
                      onClick={() => handlePauseCollector(30)}
                      data-testid="collector-pause-30"
                    >
                      <Pause size={13} />
                      暂停 30 分钟
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={Boolean(collectorBusy) || !collectorStatus}
                      onClick={() => handlePauseCollector(60)}
                      data-testid="collector-pause-60"
                    >
                      <Pause size={13} />
                      暂停 60 分钟
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={Boolean(collectorBusy)}
                  onClick={() => handleAddBookmark()}
                  data-testid="collector-bookmark"
                  title={`手动书签（${formatShortcutLabel(collectorStatus?.shortcut ?? 'CommandOrControl+Shift+B')}）`}
                >
                  <Bookmark size={13} />
                  书签
                </button>
              </div>
            </div>

            {collectorError && (
              <div className="mt-2 rounded-lg border border-brick-line bg-brick-soft px-3 py-2 text-[12px] text-brick">
                采集状态读取失败：{collectorError}
              </div>
            )}

            <div className="mt-2 rounded-lg border border-line bg-paper px-2.5 py-2 text-[11.5px] leading-relaxed text-ink-2">
              隐私网关：黑名单（密码管理器 / 隐身窗口 / 指定进程，当前{' '}
              {collectorStatus?.blacklistProcesses.length ?? 0} 项）→ 正则脱敏
              Token / Key / 凭据 → 内存环形缓冲 → 批量事务写入 SQLite。
            </div>

            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
              <div className="min-w-0">
                <div className="field-label">
                  <span>白名单目录</span>
                  <span className="text-[10.5px] font-medium normal-case tracking-normal text-muted">
                    {collectorStatus?.whitelistDirs.length ?? 0} 个
                  </span>
                </div>
                <div className="space-y-1">
                  {collectorStatus &&
                    collectorStatus.whitelistDirs.length === 0 && (
                      <div className="rounded-lg border border-dashed border-line px-2.5 py-2 text-[11.5px] text-muted">
                        未配置 · 当前仅采集剪贴板 / 活跃窗口 / 书签
                      </div>
                    )}
                  {collectorStatus?.whitelistDirs.map((dir) => (
                    <div
                      key={dir}
                      className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2 py-1.5"
                    >
                      <span
                        className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-2"
                        title={dir}
                      >
                        {dir}
                      </span>
                      <button
                        type="button"
                        aria-label={`移除白名单目录 ${dir}`}
                        className="grid h-5 w-5 shrink-0 place-items-center rounded text-muted hover:bg-panel-2 hover:text-brick"
                        onClick={() => handleRemoveWhitelistDir(dir)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn-secondary btn-sm w-full"
                    disabled={Boolean(collectorBusy)}
                    onClick={() => handleAddWhitelistDir()}
                    data-testid="collector-add-dir"
                  >
                    <FolderPlus size={13} />
                    添加白名单目录…
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <div className="field-label">
                  <span>最近采集</span>
                  <span className="text-[10.5px] font-medium normal-case tracking-normal text-muted">
                    {captures.length} 条
                  </span>
                </div>
                <div
                  className="scroll-slim max-h-[160px] space-y-1 overflow-y-auto pr-1"
                  data-testid="collector-captures"
                >
                  {captures.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-line px-2.5 py-2 text-[11.5px] text-muted">
                      暂无采集记录。复制一段文本或修改白名单目录中的文件试试。
                    </div>
                  ) : (
                    captures.map((capture) => (
                      <div
                        key={capture.id}
                        className="rounded-lg border border-line bg-paper px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded border px-1 py-px font-mono text-[9.5px] font-bold ${
                              CAPTURE_KIND_TONE[capture.kind] ??
                              'border-line bg-paper text-ink-2'
                            }`}
                          >
                            {CAPTURE_KIND_LABEL[capture.kind] ?? capture.kind}
                          </span>
                          <span className="font-mono text-[10px] text-muted">
                            {formatCaptureTime(capture.createdAt)}
                          </span>
                          {capture.redactions > 0 && (
                            <span className="shrink-0 rounded border border-sage-line bg-sage-soft px-1 py-px text-[9.5px] font-semibold text-sage">
                              已脱敏 {capture.redactions}
                            </span>
                          )}
                          <span className="ml-auto min-w-0 truncate text-[10.5px] text-muted">
                            {capture.sourceLabel}
                          </span>
                        </div>
                        <div
                          className="mt-1 truncate text-[12px] font-semibold text-ink"
                          title={capture.title}
                        >
                          {capture.title}
                        </div>
                        {capture.detail && (
                          <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-all text-[11px] leading-relaxed text-ink-2">
                            {capture.detail}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
              <span className="text-[11px] leading-relaxed text-muted">
                书签快捷键{' '}
                {formatShortcutLabel(
                  collectorStatus?.shortcut ?? 'CommandOrControl+Shift+B',
                )}
                {collectorStatus
                  ? collectorStatus.shortcutRegistered
                    ? ''
                    : '（未注册）'
                  : ''}{' '}
                · 活跃窗口{' '}
                {collectorStatus?.activeWindowAvailable ? '已连接' : '连接中'}
              </span>
              <button
                type="button"
                className="btn-secondary btn-sm ml-auto border-brick-line text-brick hover:bg-brick-soft"
                disabled={Boolean(collectorBusy)}
                onClick={() => handleDeleteCaptures()}
                data-testid="collector-delete-hour"
              >
                <Trash2 size={13} />
                {collectorBusy === 'delete'
                  ? '删除中…'
                  : '物理删除最近 1 小时'}
              </button>
            </div>
          </div>
        )}

        {bridge && (
          <>
            {infoError && (
              <div className="rounded-xl border border-brick-line bg-brick-soft px-3 py-2 text-[13.5px] text-brick">
                读取本地底座信息失败：{infoError}
              </div>
            )}
            {!info && !infoError && (
              <div className="text-[13.5px] text-muted">正在读取本地底座信息…</div>
            )}
            {info && (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2.5">
                  <span className="rounded-md border border-sage-line bg-sage-soft px-2 py-0.5 font-mono text-[11.5px] font-bold text-sage">
                    SQLite {info.database.sqliteVersion}
                  </span>
                  <span className="rounded-md border border-accent-line bg-accent-soft px-2 py-0.5 font-mono text-[11.5px] font-bold text-accent">
                    {info.database.journalMode.toUpperCase()}
                  </span>
                  <span className="rounded-md border border-line bg-paper px-2 py-0.5 font-mono text-[11.5px] font-bold text-ink-2">
                    FTS5 {info.database.fts5 ? 'ON' : 'OFF'}
                  </span>
                  <span className="ml-auto font-mono text-[11.5px] text-muted">
                    DB {formatBytes(info.database.sizeBytes)} · WAL{' '}
                    {formatBytes(info.database.walSizeBytes)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {(
                    [
                      ['Case', info.counts.cases],
                      ['切片', info.counts.slices],
                      ['事件', info.counts.events],
                      ['节点', info.counts.nodes],
                      ['连线', info.counts.edges],
                      ['备份', info.counts.backups],
                      ['采集', info.counts.captures],
                      ['切面', info.counts.timeSlices],
                      ['截图', info.counts.screenshots],
                    ] as Array<[string, number]>
                  ).map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-lg border border-line bg-panel px-2 py-1.5 text-center"
                    >
                      <div className="font-mono text-[15px] font-bold leading-tight text-ink">
                        {value}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-muted">{label}</div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="field-label">
                    <span>数据目录规范</span>
                    <span className="font-mono text-[11px] font-medium normal-case tracking-normal text-muted">
                      {info.isPackaged ? 'packaged' : 'dev / portable'}
                    </span>
                  </div>
                  <DirectoryConvention dataDir={info.paths.dataDir} />
                </div>

                {(lastBackup || lastExport) && (
                  <div className="space-y-1 rounded-xl border border-sage-line bg-sage-soft px-3 py-2 font-mono text-[12px] text-ink-2">
                    {lastBackup && (
                      <div className="break-all">最近备份：{lastBackup}</div>
                    )}
                    {lastExport && (
                      <div className="break-all">最近导出：{lastExport}</div>
                    )}
                  </div>
                )}

                <div className="text-[12px] text-muted">
                  Electron {info.runtime.electron} · Chromium{' '}
                  {info.runtime.chrome} · Node {info.runtime.node} ·{' '}
                  {info.runtime.platform}/{info.runtime.arch}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['backups', '打开备份目录'],
                      ['exports', '打开导出目录'],
                      ['logs', '打开日志目录'],
                    ] as Array<[OpenDirKind, string]>
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      className="btn-ghost btn-sm border border-line"
                      onClick={() => handleOpenDir(kind)}
                    >
                      <FolderOpen size={13} />
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {!bridge && (
          <div>
            <div className="field-label">
              <span>数据目录规范（桌面端）</span>
            </div>
            <DirectoryConvention />
          </div>
        )}
      </div>
    </Modal>
  );
}
