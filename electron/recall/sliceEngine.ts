import path from 'node:path';
import type { LocalDatabase, UnslicedRecallItem } from '../db';
import type { Logger } from '../logger';
import type { CaptureRecord } from '../../src/types/capture';
import type { ScreenshotRecord, TimeSliceRecord } from '../../src/types/recall';

const BUCKET_MS = 5 * 60_000;
const MAX_SLICE_MS = 15 * 60_000;
const MAX_GAP_MS = 5 * 60_000;
const LOOKBACK_MS = 24 * 60 * 60_000;
const CHUNK_SIZE = 40;

const KIND_LABELS: Record<string, string> = {
  clipboard: '剪贴板',
  file: '文件',
  window: '窗口',
  bookmark: '书签',
  screenshot: '截图',
};

interface SliceState {
  id: string;
  startMs: number;
  endMs: number;
  processes: Set<string>;
  projects: Set<string>;
  kinds: Set<string>;
  captureCount: number;
  createdAt: string;
}

interface ItemInfo {
  payload: UnslicedRecallItem;
  createdMs: number;
  processName: string;
  projectKey: string;
}

interface MetaShape {
  process?: unknown;
  root?: unknown;
  project?: unknown;
  path?: unknown;
}

function parseMeta(metaJson: string | null): MetaShape {
  if (!metaJson) return {};
  try {
    const parsed: unknown = JSON.parse(metaJson);
    return parsed && typeof parsed === 'object' ? (parsed as MetaShape) : {};
  } catch {
    return {};
  }
}

function normalizeProcess(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  const base = value.split(/[\\/]/).pop() ?? value;
  return base.replace(/\.(exe|app|bin)$/i, '').trim();
}

function describeItem(item: UnslicedRecallItem): ItemInfo {
  const createdMs = Date.parse(item.createdAt);
  const meta = parseMeta(item.metaJson);
  const metaProcess = typeof meta.process === 'string' ? normalizeProcess(meta.process) : '';
  let processName = '';
  let projectKey = '';

  if (item.kind === 'file') {
    const root = typeof meta.root === 'string' ? meta.root : '';
    const filePath = typeof meta.path === 'string' ? meta.path : '';
    if (root) {
      projectKey = path.basename(root) || root;
    } else if (filePath) {
      const parts = filePath.split(/[\\/]+/).filter(Boolean);
      projectKey = parts.length >= 2 ? parts[parts.length - 2] : parts[0] ?? '';
    }
  } else if (item.kind === 'window') {
    processName = metaProcess || normalizeProcess(item.detail.split(' · ')[0] ?? '');
  } else if (item.kind === 'clipboard' || item.kind === 'bookmark' || item.kind === 'screenshot') {
    processName = metaProcess;
  }

  return {
    payload: item,
    createdMs: Number.isFinite(createdMs) ? createdMs : Date.now(),
    processName,
    projectKey,
  };
}

function floorToBucket(ms: number): number {
  return Math.floor(ms / BUCKET_MS) * BUCKET_MS;
}

function ceilToBucket(ms: number): number {
  return Math.floor(ms / BUCKET_MS) * BUCKET_MS + BUCKET_MS;
}

function pickDominant(counts: Map<string, number>): string {
  let best = '';
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount || (count === bestCount && name < best)) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

function excerptForCapture(capture: CaptureRecord): string {
  if (capture.kind === 'clipboard') {
    const compact = capture.detail.replace(/\s+/g, ' ').trim();
    return compact ? compact.slice(0, 28) : capture.title;
  }
  return capture.title;
}

function buildSliceRecord(
  state: SliceState,
  captures: CaptureRecord[],
  screenshots: ScreenshotRecord[],
  metaByCaptureId: Map<string, string | null>,
  screenshotMetaById: Map<string, string | null>,
): TimeSliceRecord {
  const kinds = new Map<string, number>();
  const processes = new Map<string, number>();
  const projects = new Map<string, number>();
  const excerpts: string[] = [];

  for (const capture of captures) {
    kinds.set(capture.kind, (kinds.get(capture.kind) ?? 0) + 1);
    const meta = parseMeta(metaByCaptureId.get(capture.id) ?? null);
    const proc = typeof meta.process === 'string' ? normalizeProcess(meta.process) : '';
    if (proc) processes.set(proc, (processes.get(proc) ?? 0) + 1);
    if (capture.kind === 'file') {
      const root = typeof meta.root === 'string' ? meta.root : '';
      const project = root ? path.basename(root) || root : '';
      if (project) projects.set(project, (projects.get(project) ?? 0) + 1);
    }
    if (excerpts.length < 3) excerpts.push(excerptForCapture(capture));
  }
  for (const shot of screenshots) {
    kinds.set('screenshot', (kinds.get('screenshot') ?? 0) + 1);
    const meta = parseMeta(screenshotMetaById.get(shot.id) ?? null);
    const proc = typeof meta.process === 'string' ? normalizeProcess(meta.process) : '';
    if (proc) processes.set(proc, (processes.get(proc) ?? 0) + 1);
    if (excerpts.length < 3) {
      const text = shot.ocrText.replace(/\s+/g, ' ').trim();
      excerpts.push(text ? `截图「${text.slice(0, 24)}」` : `截图 ${shot.originalName}`);
    }
  }

  const dominantProcess = pickDominant(processes);
  const dominantProject = pickDominant(projects);
  const sortedKinds = [...kinds.entries()].sort((a, b) => b[1] - a[1]);
  const kindText = sortedKinds
    .slice(0, 3)
    .map(([kind, count]) => `${KIND_LABELS[kind] ?? kind} ${count}`)
    .join(' · ');
  const baseLabel = dominantProject || dominantProcess || '零散片段';
  const secondary =
    dominantProject && dominantProcess && dominantProject !== dominantProcess
      ? ` / ${dominantProcess}`
      : '';
  const kindTitle = sortedKinds
    .slice(0, 2)
    .map(([kind]) => KIND_LABELS[kind] ?? kind)
    .join(' + ');
  const title = `${baseLabel}${secondary} · ${kindTitle || '碎片'}`;

  const parts: string[] = [];
  parts.push(`共 ${captures.length + screenshots.length} 条碎片（${kindText}）`);
  if (processes.size > 0) {
    parts.push(
      `进程 ${[...processes.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name]) => name)
        .join('、')}`,
    );
  }
  if (projects.size > 0) {
    parts.push(
      `项目 ${[...projects.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name]) => name)
        .join('、')}`,
    );
  }
  if (excerpts.length > 0) {
    parts.push(`摘录：${excerpts.map((text) => text.slice(0, 36)).join('；')}`);
  }
  const nowIso = new Date().toISOString();
  return {
    id: state.id,
    startAt: new Date(state.startMs).toISOString(),
    endAt: new Date(state.endMs).toISOString(),
    title,
    summary: parts.join('｜'),
    processName: dominantProcess,
    projectKey: dominantProject,
    captureCount: captures.length + screenshots.length,
    kinds: sortedKinds.map(([kind]) => kind),
    processes: [...processes.keys()],
    projects: [...projects.keys()],
    createdAt: state.createdAt,
    updatedAt: nowIso,
  };
}

export interface AggregateOutcome {
  processed: number;
  touchedSliceIds: string[];
}

/**
 * 时光切面切片引擎：把未入切片的碎片事件按「5 分钟基础窗 + 最多 15 分钟跨度 + 5 分钟最大间隔」
 * 与「进程 / 项目相似度」增量聚合为 time_slices，并回写 captures/screenshots.slice_id。
 */
export class SliceEngine {
  private readonly db: LocalDatabase;
  private readonly logger: Logger;

  constructor(db: LocalDatabase, logger: Logger) {
    this.db = db;
    this.logger = logger;
  }

  private loadStates(nowMs: number): Map<string, SliceState> {
    const sinceIso = new Date(nowMs - LOOKBACK_MS).toISOString();
    const states = new Map<string, SliceState>();
    for (const slice of this.db.listSlicesForAggregation(sinceIso)) {
      states.set(slice.id, {
        id: slice.id,
        startMs: Date.parse(slice.startAt),
        endMs: Date.parse(slice.endAt),
        processes: new Set(slice.processes),
        projects: new Set(slice.projects),
        kinds: new Set(slice.kinds),
        captureCount: slice.captureCount,
        createdAt: slice.createdAt,
      });
    }
    return states;
  }

  private nextSliceId(states: Map<string, SliceState>, startMs: number): string {
    const base = `ts-${startMs.toString(36)}`;
    if (!states.has(base)) return base;
    let suffix = 2;
    while (states.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
  }

  private chooseCandidate(
    states: Map<string, SliceState>,
    info: ItemInfo,
  ): SliceState | null {
    let best: SliceState | null = null;
    let bestScore = -1;
    const keyless = !info.processName && !info.projectKey;
    for (const state of states.values()) {
      if (info.createdMs < state.startMs) continue;
      if (info.createdMs >= state.startMs + MAX_SLICE_MS) continue;
      if (info.createdMs - state.endMs > MAX_GAP_MS) continue;
      const proposedEnd = Math.max(state.endMs, ceilToBucket(info.createdMs));
      if (proposedEnd - state.startMs > MAX_SLICE_MS) continue;
      let score = 0;
      if (info.processName && state.processes.has(info.processName)) score += 2;
      if (info.projectKey && state.projects.has(info.projectKey)) score += 2;
      const allowKeyless = keyless || info.payload.kind === 'clipboard';
      if (score === 0 && !allowKeyless) continue;
      // 优先相似度更高，其次时间更近的切片
      if (score > bestScore || (score === bestScore && best && state.startMs > best.startMs)) {
        best = state;
        bestScore = score;
      }
    }
    return best;
  }

  async aggregatePending(): Promise<AggregateOutcome> {
    const nowMs = Date.now();
    const states = this.loadStates(nowMs);
    const touched = new Set<string>();
    let processed = 0;

    for (;;) {
      const items = this.db.getUnslicedRecallItems(200);
      if (items.length === 0) break;
      let index = 0;
      while (index < items.length) {
        const chunk = items.slice(index, index + CHUNK_SIZE);
        index += CHUNK_SIZE;
        for (const item of chunk) {
          const info = describeItem(item);
          let state = this.chooseCandidate(states, info);
          if (!state) {
            const startMs = floorToBucket(info.createdMs);
            const id = this.nextSliceId(states, startMs);
            state = {
              id,
              startMs,
              endMs: startMs + BUCKET_MS,
              processes: new Set<string>(),
              projects: new Set<string>(),
              kinds: new Set<string>(),
              captureCount: 0,
              createdAt: new Date().toISOString(),
            };
            states.set(id, state);
          }
          const proposedEnd = Math.max(state.endMs, ceilToBucket(info.createdMs));
          if (proposedEnd - state.startMs <= MAX_SLICE_MS) {
            state.endMs = proposedEnd;
          }
          if (info.processName) state.processes.add(info.processName);
          if (info.projectKey) state.projects.add(info.projectKey);
          state.kinds.add(info.payload.kind);
          state.captureCount += 1;
          this.db.assignRecallItemToSlice(item.entityType, item.id, state.id);
          touched.add(state.id);
          processed += 1;
        }
        // 让出事件循环，避免大批量聚合阻塞主进程
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }

    if (touched.size > 0) {
      for (const sliceId of touched) {
        this.refreshSlice(sliceId, states);
      }
      this.logger.info('Time slices aggregated', {
        processed,
        slicesTouched: touched.size,
      });
    }
    return { processed, touchedSliceIds: [...touched] };
  }

  /** 重新生成指定切片的标题 / 摘要 / 计数（OCR 完成或切片内容变化后调用）。 */
  refreshSlices(sliceIds: string[]): void {
    if (sliceIds.length === 0) return;
    const nowMs = Date.now();
    const states = this.loadStates(nowMs);
    for (const sliceId of sliceIds) {
      if (states.has(sliceId)) this.refreshSlice(sliceId, states);
    }
  }

  private refreshSlice(sliceId: string, states: Map<string, SliceState>): void {
    const state = states.get(sliceId);
    if (!state) return;
    const { captures, screenshots } = this.db.getSliceItems(sliceId);
    const metaByCaptureId = new Map<string, string | null>();
    for (const capture of captures) {
      const row = this.db.getCaptureMetaJson(capture.id);
      metaByCaptureId.set(capture.id, row);
    }
    const screenshotMeta = this.db.getScreenshotsMetaJson(sliceId);
    const record = buildSliceRecord(
      state,
      captures,
      screenshots,
      metaByCaptureId,
      screenshotMeta,
    );
    this.db.saveTimeSlice(record);
  }
}
