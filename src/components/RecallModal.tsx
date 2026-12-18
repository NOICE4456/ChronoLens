import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Radar, Search } from 'lucide-react';
import { getDesktopBridge } from '../lib/desktopBridge';
import type { CaptureRecord } from '../types/capture';
import type { DesktopSearchResult } from '../types/bridge';
import type {
  RecallHit,
  RecallSearchResponse,
  ScreenshotRecord,
  SliceContextResponse,
  TimeSliceRecord,
} from '../types/recall';
import { Modal } from './Modal';

interface RecallModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
  /** 点击画布/案例命中时，定位并高亮画布节点与时间线切片。 */
  onLocateCaseResult: (result: DesktopSearchResult) => void;
}

type KindFilter =
  | 'all'
  | 'clipboard'
  | 'file'
  | 'window'
  | 'bookmark'
  | 'screenshot'
  | 'slice'
  | 'case';

type TimeFilter = 'all' | '15m' | '1h' | '24h';

type UnifiedHit =
  | { type: 'recall'; key: string; hit: RecallHit }
  | { type: 'case'; key: string; result: DesktopSearchResult };

const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'clipboard', label: '剪贴板' },
  { id: 'file', label: '文件' },
  { id: 'window', label: '窗口' },
  { id: 'bookmark', label: '书签' },
  { id: 'screenshot', label: '截图 OCR' },
  { id: 'slice', label: '时光切面' },
  { id: 'case', label: '画布节点' },
];

const TIME_FILTERS: Array<{ id: TimeFilter; label: string }> = [
  { id: 'all', label: '全部时间' },
  { id: '15m', label: '最近 15 分钟' },
  { id: '1h', label: '最近 1 小时' },
  { id: '24h', label: '最近 24 小时' },
];

const HIT_KIND_LABEL: Record<string, string> = {
  clipboard: '剪贴板',
  file: '文件',
  window: '窗口',
  bookmark: '书签',
  screenshot: '截图 OCR',
  slice: '时光切面',
};

const HIT_KIND_TONE: Record<string, string> = {
  clipboard: 'border-line bg-paper text-ink-2',
  file: 'border-ochre-line bg-ochre-soft text-ochre',
  window: 'border-accent-line bg-accent-soft text-accent',
  bookmark: 'border-sage-line bg-sage-soft text-sage',
  screenshot: 'border-sage-line bg-sage-soft text-sage',
  slice: 'border-accent-line bg-accent-soft text-accent',
};

const CASE_ENTITY_LABEL: Record<string, string> = {
  event: '证据',
  hypothesis: '假设',
  conclusion: '结论',
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTime(iso: string, withSeconds = true): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  const base = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return withSeconds ? `${base}:${pad2(date.getSeconds())}` : base;
}

function formatSliceRange(startAt: string, endAt: string): string {
  return `${formatTime(startAt, false)}–${formatTime(endAt, false)}`;
}

function getTimeRange(filter: TimeFilter): { from: string | null; to: string | null } {
  const now = Date.now();
  const minutes: Record<TimeFilter, number | null> = {
    all: null,
    '15m': 15,
    '1h': 60,
    '24h': 1440,
  };
  const span = minutes[filter];
  return {
    from: span === null ? null : new Date(now - span * 60_000).toISOString(),
    to: null,
  };
}

export function RecallModal({
  open,
  onClose,
  onToast,
  onLocateCaseResult,
}: RecallModalProps) {
  const bridge = getDesktopBridge();
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recallResult, setRecallResult] = useState<RecallSearchResponse | null>(null);
  const [caseResults, setCaseResults] = useState<DesktopSearchResult[]>([]);
  const [slices, setSlices] = useState<TimeSliceRecord[]>([]);
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);
  const [activeHitKey, setActiveHitKey] = useState<string | null>(null);
  const [sliceContext, setSliceContext] = useState<SliceContextResponse | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [searchNonce, setSearchNonce] = useState(0);
  const searchSeq = useRef(0);
  const sliceRefs = useRef(new Map<string, HTMLButtonElement>());

  const timeRange = useMemo(() => getTimeRange(timeFilter), [timeFilter]);

  const refreshSlices = useCallback(async () => {
    if (!bridge) return;
    try {
      const list = await bridge.listTimeSlices({
        limit: 30,
        from: timeRange.from,
        to: timeRange.to,
      });
      setSlices(list);
    } catch (error) {
      console.error('[ChronoLens] Failed to load time slices', error);
    }
  }, [bridge, timeRange]);

  const loadContext = useCallback(
    async (sliceId: string) => {
      if (!bridge) return;
      setContextLoading(true);
      try {
        const ctx = await bridge.getSliceContext(sliceId);
        setSliceContext(ctx);
      } catch (error) {
        console.error('[ChronoLens] Failed to load slice context', error);
        setSliceContext(null);
      } finally {
        setContextLoading(false);
      }
    },
    [bridge],
  );

  // 打开时重置状态并加载切面
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setKindFilter('all');
    setTimeFilter('all');
    setSearchError(null);
    setRecallResult(null);
    setCaseResults([]);
    setActiveHitKey(null);
    setSelectedSliceId(null);
    setSliceContext(null);
    searchSeq.current += 1;
  }, [open]);

  useEffect(() => {
    if (!open || !bridge) return;
    void refreshSlices();
  }, [open, bridge, refreshSlices]);

  // 轮询刷新切面与当前上下文（OCR 在后台完成会自动出现）
  useEffect(() => {
    if (!open || !bridge) return;
    const timer = window.setInterval(() => {
      void refreshSlices();
      if (selectedSliceId) void loadContext(selectedSliceId);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [open, bridge, refreshSlices, loadContext, selectedSliceId]);

  // 混合检索：FTS5 召回（含时间窗 / 来源过滤）+ 既有画布内容 FTS 搜索
  useEffect(() => {
    if (!open || !bridge) return;
    const trimmed = query.trim();
    if (!trimmed) {
      searchSeq.current += 1;
      setRecallResult(null);
      setCaseResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      const includeRecall = kindFilter !== 'case';
      const includeCase =
        (kindFilter === 'all' || kindFilter === 'case') && timeFilter === 'all';
      const kinds =
        kindFilter === 'all' || kindFilter === 'case' ? undefined : [kindFilter];
      const recallPromise = includeRecall
        ? bridge.searchRecall({
            query: trimmed,
            kinds,
            from: timeRange.from,
            to: timeRange.to,
            limit: 40,
          })
        : Promise.resolve(null);
      const casePromise = includeCase
        ? bridge.search(trimmed)
        : Promise.resolve(null);
      Promise.all([recallPromise, casePromise])
        .then(([recallRes, caseRes]) => {
          if (seq !== searchSeq.current) return;
          setRecallResult(
            recallRes ?? {
              query: trimmed,
              normalizedQuery: trimmed,
              engine: 'fts5',
              results: [],
              total: 0,
            },
          );
          setCaseResults(caseRes?.results ?? []);
          setSearching(false);
        })
        .catch((error: unknown) => {
          if (seq !== searchSeq.current) return;
          setSearchError(error instanceof Error ? error.message : String(error));
          setSearching(false);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, kindFilter, timeFilter, open, bridge, timeRange, searchNonce]);

  // 选中切面时滚动到可见位置
  useEffect(() => {
    if (!selectedSliceId) return;
    const element = sliceRefs.current.get(selectedSliceId);
    element?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selectedSliceId]);

  if (!open) return null;

  const unified: UnifiedHit[] = [];
  if (recallResult) {
    for (const hit of recallResult.results) {
      unified.push({
        type: 'recall',
        key: `recall:${hit.entityType}:${hit.entityId}`,
        hit,
      });
    }
  }
  for (const result of caseResults) {
    unified.push({
      type: 'case',
      key: `case:${result.entityType}:${result.entityId}`,
      result,
    });
  }

  const handleSelectHit = (item: UnifiedHit) => {
    if (item.type === 'case') {
      onLocateCaseResult(item.result);
      return;
    }
    setActiveHitKey(item.key);
    if (item.hit.sliceId) {
      setSelectedSliceId(item.hit.sliceId);
      void loadContext(item.hit.sliceId);
    } else {
      setSelectedSliceId(null);
      setSliceContext(null);
    }
  };

  const handleSelectSlice = (sliceId: string) => {
    setSelectedSliceId(sliceId);
    setActiveHitKey(null);
    void loadContext(sliceId);
  };

  const handleCaptureScreenshot = async () => {
    if (!bridge || capturing) return;
    setCapturing(true);
    try {
      const result = await bridge.captureScreenshot();
      if (!result.ok) {
        onToast(`截屏失败：${result.reason ?? '未知原因'}`, 'warning');
      } else if (result.duplicate) {
        onToast('检测到重复截图（pHash 相似），已跳过', 'info');
      } else {
        onToast('截图已压缩为 WebP，OCR 正在后台运行', 'success');
      }
      await refreshSlices();
      window.setTimeout(() => {
        void refreshSlices();
        setSearchNonce((value) => value + 1);
      }, 1500);
    } catch (error) {
      onToast(
        `截屏失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
    } finally {
      setCapturing(false);
    }
  };

  const activeEntityId = (() => {
    if (!activeHitKey) return null;
    const parts = activeHitKey.split(':');
    return parts.length >= 3 ? parts[2] : null;
  })();

  const contextItems: Array<
    | { type: 'capture'; id: string; time: string; capture: CaptureRecord }
    | { type: 'screenshot'; id: string; time: string; screenshot: ScreenshotRecord }
  > = [];
  if (sliceContext) {
    for (const capture of sliceContext.captures) {
      contextItems.push({
        type: 'capture',
        id: capture.id,
        time: capture.createdAt,
        capture,
      });
    }
    for (const screenshot of sliceContext.screenshots) {
      contextItems.push({
        type: 'screenshot',
        id: screenshot.id,
        time: screenshot.createdAt,
        screenshot,
      });
    }
    contextItems.sort((a, b) => a.time.localeCompare(b.time));
  }

  return (
    <Modal
      title="本地召回"
      subtitle="FTS5 + 时间窗 + 来源类型混合检索 · 截图 WebP/pHash 去重 · 后台 OCR"
      icon={<Radar size={17} />}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="inspector-input pl-9"
              placeholder="搜索报错码、剪贴板文本、截图 OCR 文字或画布节点…"
              aria-label="本地召回搜索"
              data-testid="recall-search-input"
              autoFocus
            />
          </div>
          <select
            value={timeFilter}
            onChange={(event) => setTimeFilter(event.target.value as TimeFilter)}
            className="inspector-input"
            style={{ width: 'auto', flex: '0 0 auto' }}
            aria-label="召回时间窗"
            data-testid="recall-time-filter"
          >
            {TIME_FILTERS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary btn-sm shrink-0 whitespace-nowrap"
            disabled={capturing}
            onClick={() => handleCaptureScreenshot()}
            data-testid="recall-capture-shot"
          >
            <Camera size={13} />
            {capturing ? '截屏中…' : '截屏 OCR'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="召回来源筛选">
          {KIND_FILTERS.map((item) => {
            const active = kindFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setKindFilter(item.id)}
                data-testid={`recall-filter-${item.id}`}
                className={`rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                  active
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-paper text-ink-2 hover:border-line-strong hover:bg-panel-2'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div>
          <div className="field-label">
            <span>时光切面</span>
            <span className="text-[10.5px] font-medium normal-case tracking-normal text-muted">
              {slices.length} 个切片 · 点击高亮上下文
            </span>
          </div>
          <div
            className="scroll-slim flex gap-2 overflow-x-auto pb-1.5"
            data-testid="recall-slice-strip"
          >
            {slices.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line px-3 py-2.5 text-[12px] text-muted">
                暂无切面。复制文本、改动白名单目录或截屏后会自动聚合为 5–15 分钟切片。
              </div>
            ) : (
              slices.map((slice) => {
                const active = selectedSliceId === slice.id;
                return (
                  <button
                    key={slice.id}
                    type="button"
                    data-slice-id={slice.id}
                    data-testid="recall-slice-chip"
                    ref={(el) => {
                      if (el) sliceRefs.current.set(slice.id, el);
                      else sliceRefs.current.delete(slice.id);
                    }}
                    onClick={() => handleSelectSlice(slice.id)}
                    className={`shrink-0 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'is-slice-hit border-accent-line bg-accent-soft'
                        : 'border-line bg-paper hover:border-line-strong hover:bg-panel-2'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-accent">
                        {formatSliceRange(slice.startAt, slice.endAt)}
                      </span>
                      <span className="rounded border border-line bg-paper px-1 py-px font-mono text-[9.5px] text-muted">
                        {slice.captureCount} 条
                      </span>
                      {slice.kinds.includes('screenshot') && (
                        <span className="rounded border border-sage-line bg-sage-soft px-1 py-px font-mono text-[9.5px] font-bold text-sage">
                          OCR
                        </span>
                      )}
                    </div>
                    <div className="mt-1 max-w-[190px] truncate text-[12px] font-semibold text-ink">
                      {slice.title}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="grid min-h-[280px] gap-3 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div
            className="min-w-0 rounded-xl border border-line bg-panel p-2.5"
            data-testid="recall-results"
          >
            <div className="field-label">
              <span>召回结果</span>
              <span className="text-[10.5px] font-medium normal-case tracking-normal text-muted">
                {searching
                  ? '搜索中…'
                  : query.trim()
                    ? `${unified.length} 条${
                        recallResult && kindFilter !== 'case'
                          ? ` · ${recallResult.engine === 'fts5' ? 'FTS5' : 'LIKE 兜底'}`
                          : ''
                      }`
                    : '输入关键词开始检索'}
              </span>
            </div>
            {searchError && (
              <div className="mt-1 rounded-lg border border-brick-line bg-brick-soft px-3 py-2 text-[12px] text-brick">
                检索失败：{searchError}
              </div>
            )}
            {!query.trim() && !searchError && (
              <div className="rounded-lg border border-dashed border-line px-3 py-4 text-[12px] leading-relaxed text-muted">
                支持搜索报错码（如 <code className="font-mono">ERR_5021</code>）、剪贴板文本、截图
                OCR 文字与画布节点。短词（少于 3 字）自动降级 LIKE 兜底。
              </div>
            )}
            {query.trim() && !searching && !searchError && unified.length === 0 && (
              <div className="rounded-lg border border-dashed border-line px-3 py-4 text-[12px] text-muted">
                未找到匹配结果。可以尝试放宽时间窗或切换来源筛选。
              </div>
            )}
            {query.trim() && !searchError && unified.length > 0 && (
              <div className="scroll-slim mt-1 max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
                {unified.map((item) => {
                  if (item.type === 'case') {
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-testid="recall-result"
                        data-entity-type="case"
                        onClick={() => handleSelectHit(item)}
                        className="block w-full rounded-lg border border-line bg-paper px-2.5 py-2 text-left transition-colors hover:border-line-strong hover:bg-panel-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 rounded border border-sage-line bg-sage-soft px-1.5 py-px font-mono text-[10px] font-bold text-sage">
                            画布 · {CASE_ENTITY_LABEL[item.result.entityType] ?? item.result.entityType}
                          </span>
                          <span className="font-mono text-[10.5px] text-muted">
                            {item.result.caseCode}
                          </span>
                          <span className="ml-auto shrink-0 text-[10.5px] font-semibold text-muted">
                            高亮节点与切片 →
                          </span>
                        </div>
                        <div className="mt-1 text-[12.5px] font-semibold text-ink">
                          {item.result.title}
                        </div>
                        {item.result.snippet && (
                          <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-all text-[11.5px] leading-relaxed text-ink-2">
                            {item.result.snippet}
                          </div>
                        )}
                      </button>
                    );
                  }
                  const hit = item.hit;
                  const active = activeHitKey === item.key;
                  const sliceIdMatch =
                    hit.sliceId && selectedSliceId === hit.sliceId && active;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid="recall-result"
                      data-entity-type={hit.entityType}
                      data-entity-id={hit.entityId}
                      data-slice-id={hit.sliceId ?? undefined}
                      onClick={() => handleSelectHit(item)}
                      className={`block w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'is-recall-hit border-accent-line bg-accent-soft'
                          : 'border-line bg-paper hover:border-line-strong hover:bg-panel-2'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded border px-1.5 py-px font-mono text-[10px] font-bold ${
                            HIT_KIND_TONE[hit.kind] ?? 'border-line bg-paper text-ink-2'
                          }`}
                        >
                          {HIT_KIND_LABEL[hit.kind] ?? hit.kind}
                        </span>
                        <span className="font-mono text-[10.5px] text-muted">
                          {formatTime(hit.createdAt)}
                        </span>
                        {hit.sliceStart && hit.sliceEnd && (
                          <span className="rounded border border-line bg-panel-2 px-1.5 py-px font-mono text-[10px] text-ink-2">
                            切面 {formatSliceRange(hit.sliceStart, hit.sliceEnd)}
                          </span>
                        )}
                        <span className="ml-auto shrink-0 text-[10.5px] font-semibold text-muted">
                          {sliceIdMatch ? '已高亮 ✓' : '定位上下文 →'}
                        </span>
                      </div>
                      <div className="mt-1 text-[12.5px] font-semibold text-ink">
                        {hit.title}
                      </div>
                      {hit.snippet && (
                        <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-all text-[11.5px] leading-relaxed text-ink-2">
                          {hit.snippet}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="min-w-0 rounded-xl border border-line bg-panel p-2.5"
            data-testid="recall-slice-context"
          >
            <div className="field-label">
              <span>切片上下文</span>
              <span className="text-[10.5px] font-medium normal-case tracking-normal text-muted">
                {sliceContext ? sliceContext.slice.processName || sliceContext.slice.projectKey || '集中上下文' : '未选择'}
              </span>
            </div>
            {contextLoading && !sliceContext && (
              <div className="text-[12px] text-muted">正在加载切片上下文…</div>
            )}
            {!sliceContext && !contextLoading && (
              <div className="grid min-h-[220px] place-items-center rounded-lg border border-dashed border-line px-4 text-center text-[12px] leading-relaxed text-muted">
                点击搜索结果或上方「时光切面」，高亮对应切片的起止锚点、摘要与上下文碎片
              </div>
            )}
            {sliceContext && (
              <>
                <div
                  data-testid="recall-slice-context-header"
                  data-slice-id={sliceContext.slice.id}
                  className="is-slice-hit rounded-lg border border-accent-line bg-accent-soft px-2.5 py-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11.5px] font-bold text-accent">
                      {formatSliceRange(sliceContext.slice.startAt, sliceContext.slice.endAt)}
                    </span>
                    <span className="text-[10.5px] text-muted">
                      {sliceContext.slice.captureCount} 条碎片 · 起止锚点
                    </span>
                  </div>
                  <div className="mt-1 text-[13px] font-bold text-ink">
                    {sliceContext.slice.title}
                  </div>
                  <div className="mt-1 text-[11.5px] leading-relaxed text-ink-2">
                    {sliceContext.slice.summary}
                  </div>
                </div>
                <div className="scroll-slim mt-2 max-h-[236px] space-y-1.5 overflow-y-auto pr-1">
                  {contextItems.map((entry) => {
                    const active = activeEntityId === entry.id;
                    if (entry.type === 'capture') {
                      const capture = entry.capture;
                      return (
                        <div
                          key={`cap-${entry.id}`}
                          data-recall-entity-id={capture.id}
                          className={`rounded-lg border px-2.5 py-1.5 ${
                            active
                              ? 'is-recall-hit border-accent-line bg-accent-soft'
                              : 'border-line bg-paper'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded border px-1 py-px font-mono text-[9.5px] font-bold ${
                                HIT_KIND_TONE[capture.kind] ?? 'border-line bg-paper text-ink-2'
                              }`}
                            >
                              {HIT_KIND_LABEL[capture.kind] ?? capture.kind}
                            </span>
                            <span className="font-mono text-[10px] text-muted">
                              {formatTime(capture.createdAt)}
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
                          <div className="mt-1 truncate text-[12px] font-semibold text-ink">
                            {capture.title}
                          </div>
                          {capture.detail && (
                            <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-all text-[11px] leading-relaxed text-ink-2">
                              {capture.detail}
                            </div>
                          )}
                        </div>
                      );
                    }
                    const screenshot = entry.screenshot;
                    return (
                      <div
                        key={`shot-${entry.id}`}
                        data-recall-entity-id={screenshot.id}
                        className={`rounded-lg border px-2.5 py-1.5 ${
                          active
                            ? 'is-recall-hit border-accent-line bg-accent-soft'
                            : 'border-line bg-paper'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 rounded border border-sage-line bg-sage-soft px-1 py-px font-mono text-[9.5px] font-bold text-sage">
                            截图 OCR
                          </span>
                          <span className="font-mono text-[10px] text-muted">
                            {formatTime(screenshot.createdAt)}
                          </span>
                          <span className="shrink-0 rounded border border-line bg-paper px-1 py-px font-mono text-[9.5px] text-muted">
                            {screenshot.ocrStatus === 'done'
                              ? 'OCR 完成'
                              : screenshot.ocrStatus === 'pending'
                                ? 'OCR 中…'
                                : 'OCR 失败'}
                          </span>
                          <span className="ml-auto min-w-0 truncate font-mono text-[10px] text-muted">
                            {screenshot.width}×{screenshot.height} · WebP{' '}
                            {(screenshot.bytes / 1024).toFixed(1)} KB
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[12px] font-semibold text-ink">
                          {screenshot.originalName}
                        </div>
                        {screenshot.ocrText && (
                          <div className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-all text-[11px] leading-relaxed text-ink-2">
                            {screenshot.ocrText}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
