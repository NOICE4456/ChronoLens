import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CASES, DEFAULT_CASE_ID, createSeedWorkspace } from '../src/data/mockCases';
import { HANDLE_SIDES, RELATION_TYPES } from '../src/lib/constants';
import type {
  AppCounts,
  AppPaths,
  BackupResult,
  DatabaseInfo,
  DesktopAppInfo,
  DesktopSearchResponse,
  DesktopSearchResult,
  LoadStateResult,
  SaveStateResult,
  SearchEntityType,
} from '../src/types/bridge';
import type {
  CaptureKind,
  CaptureMeta,
  CaptureRecord,
  CollectorConfig,
} from '../src/types/capture';
import type {
  CanvasEdge,
  CanvasNode,
  CaseDefinition,
  CaseWorkspace,
  HandleSide,
  HypothesisStatus,
  PersistedState,
  RelationType,
} from '../src/types/chronolens';
import type { Logger } from './logger';

type SqlParam = string | number | null;
type DbRow = Record<string, string | number | bigint | null>;

const MIGRATIONS: ReadonlyArray<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE cases (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        description TEXT NOT NULL,
        time_start_label TEXT NOT NULL,
        time_end_label TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE slices (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
        order_index INTEGER NOT NULL,
        start_minute REAL NOT NULL,
        end_minute REAL NOT NULL,
        title TEXT NOT NULL,
        hint TEXT NOT NULL
      );
      CREATE INDEX idx_slices_case ON slices(case_id, order_index);

      CREATE TABLE events (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
        slice_id TEXT NOT NULL,
        offset_minute REAL NOT NULL,
        timestamp TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_label TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        raw_log TEXT,
        screenshot_hint TEXT,
        note TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX idx_events_case ON events(case_id, offset_minute);

      CREATE TABLE nodes (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
        node_type TEXT NOT NULL CHECK (node_type IN ('event', 'hypothesis', 'conclusion')),
        event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
        title TEXT,
        summary TEXT,
        status TEXT CHECK (status IS NULL OR status IN ('pending', 'supported', 'refuted')),
        note TEXT NOT NULL DEFAULT '',
        x REAL NOT NULL,
        y REAL NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_nodes_case ON nodes(case_id);

      CREATE TABLE edges (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
        source_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
        target_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
        source_handle TEXT NOT NULL,
        target_handle TEXT NOT NULL,
        relation TEXT NOT NULL CHECK (relation IN ('supports', 'contradicts', 'causes', 'next')),
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_edges_case ON edges(case_id);

      CREATE VIRTUAL TABLE search_fts USING fts5(
        entity_type UNINDEXED,
        entity_id UNINDEXED,
        case_id UNINDEXED,
        title,
        body,
        tokenize = 'trigram'
      );
    `,
  },
  {
    version: 2,
    name: 'capture_pipeline',
    sql: `
      CREATE TABLE captures (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('clipboard', 'file', 'window', 'bookmark')),
        source_label TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        meta_json TEXT,
        redactions INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX idx_captures_created ON captures(created_at DESC);
      CREATE INDEX idx_captures_kind ON captures(kind, created_at);
    `,
  },
];

const CAPTURE_KINDS: readonly CaptureKind[] = [
  'clipboard',
  'file',
  'window',
  'bookmark',
];

const COLLECTOR_CONFIG_KEY = 'collector_config_v1';

function nowIso(): string {
  return new Date().toISOString();
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function formatBackupStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function makeSnippet(body: string, query: string): string {
  const compact = body.replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  const index = compact.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) {
    return compact.length > 110 ? `${compact.slice(0, 110)}…` : compact;
  }
  const start = Math.max(0, index - 36);
  const end = Math.min(compact.length, index + query.length + 56);
  return `${start > 0 ? '…' : ''}${compact.slice(start, end)}${end < compact.length ? '…' : ''}`;
}

function rowToNode(row: DbRow): CanvasNode | null {
  const id = asString(row.id);
  const nodeType = asString(row.node_type);
  const x = asNumber(row.x);
  const y = asNumber(row.y);
  const note = asString(row.note);
  if (!id) return null;
  if (nodeType === 'event') {
    const eventId = asString(row.event_id);
    if (!eventId) return null;
    return { id, nodeType: 'event', eventId, x, y, note };
  }
  if (nodeType === 'hypothesis') {
    const status = asString(row.status, 'pending');
    const normalizedStatus: HypothesisStatus =
      status === 'supported' || status === 'refuted' ? status : 'pending';
    return {
      id,
      nodeType: 'hypothesis',
      title: asString(row.title),
      summary: asString(row.summary),
      status: normalizedStatus,
      note,
      x,
      y,
      createdAt: asNumber(row.created_at, Date.now()),
    };
  }
  if (nodeType === 'conclusion') {
    return {
      id,
      nodeType: 'conclusion',
      title: asString(row.title),
      summary: asString(row.summary),
      note,
      x,
      y,
      createdAt: asNumber(row.created_at, Date.now()),
    };
  }
  return null;
}

function rowToEdge(row: DbRow): CanvasEdge | null {
  const id = asString(row.id);
  const source = asString(row.source_id);
  const target = asString(row.target_id);
  const sourceHandle = asString(row.source_handle);
  const targetHandle = asString(row.target_handle);
  const relation = asString(row.relation);
  if (!id || !source || !target) return null;
  if (!(HANDLE_SIDES as readonly string[]).includes(sourceHandle)) return null;
  if (!(HANDLE_SIDES as readonly string[]).includes(targetHandle)) return null;
  if (!(RELATION_TYPES as readonly string[]).includes(relation)) return null;
  return {
    id,
    source,
    target,
    sourceHandle: sourceHandle as HandleSide,
    targetHandle: targetHandle as HandleSide,
    relation: relation as RelationType,
  };
}

function normalizeWorkspace(caseDef: CaseDefinition, raw: unknown): CaseWorkspace {
  const input =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawNodes = Array.isArray(input.nodes) ? input.nodes : [];
  const rawEdges = Array.isArray(input.edges) ? input.edges : [];
  const rawLoose =
    input.looseEventNotes && typeof input.looseEventNotes === 'object'
      ? (input.looseEventNotes as Record<string, unknown>)
      : {};
  const eventIds = new Set(caseDef.events.map((event) => event.id));
  const nodes: CanvasNode[] = [];
  const nodeIds = new Set<string>();

  for (const item of rawNodes) {
    if (!item || typeof item !== 'object') continue;
    const node = item as Record<string, unknown>;
    const id = typeof node.id === 'string' ? node.id : '';
    if (!id || nodeIds.has(id)) continue;
    const x = asNumber(node.x);
    const y = asNumber(node.y);
    const note = typeof node.note === 'string' ? node.note : '';
    const nodeType = node.nodeType;
    if (nodeType === 'event') {
      const eventId = typeof node.eventId === 'string' ? node.eventId : '';
      if (!eventIds.has(eventId)) continue;
      nodes.push({ id, nodeType: 'event', eventId, x, y, note });
    } else if (nodeType === 'hypothesis') {
      const status = node.status;
      const normalizedStatus: HypothesisStatus =
        status === 'supported' || status === 'refuted' ? status : 'pending';
      const createdAt =
        typeof node.createdAt === 'number' && Number.isFinite(node.createdAt)
          ? Math.trunc(node.createdAt)
          : Date.now();
      nodes.push({
        id,
        nodeType: 'hypothesis',
        title: typeof node.title === 'string' ? node.title : '',
        summary: typeof node.summary === 'string' ? node.summary : '',
        status: normalizedStatus,
        note,
        x,
        y,
        createdAt,
      });
    } else if (nodeType === 'conclusion') {
      const createdAt =
        typeof node.createdAt === 'number' && Number.isFinite(node.createdAt)
          ? Math.trunc(node.createdAt)
          : Date.now();
      nodes.push({
        id,
        nodeType: 'conclusion',
        title: typeof node.title === 'string' ? node.title : '',
        summary: typeof node.summary === 'string' ? node.summary : '',
        note,
        x,
        y,
        createdAt,
      });
    } else {
      continue;
    }
    nodeIds.add(id);
  }

  const edges: CanvasEdge[] = [];
  const edgeIds = new Set<string>();
  for (const item of rawEdges) {
    if (!item || typeof item !== 'object') continue;
    const edge = item as Record<string, unknown>;
    const id = typeof edge.id === 'string' ? edge.id : '';
    const source = typeof edge.source === 'string' ? edge.source : '';
    const target = typeof edge.target === 'string' ? edge.target : '';
    if (!id || edgeIds.has(id) || !nodeIds.has(source) || !nodeIds.has(target)) {
      continue;
    }
    const sourceHandle = edge.sourceHandle;
    const targetHandle = edge.targetHandle;
    const relation = edge.relation;
    if (
      typeof sourceHandle !== 'string' ||
      typeof targetHandle !== 'string' ||
      typeof relation !== 'string'
    ) {
      continue;
    }
    if (!(HANDLE_SIDES as readonly string[]).includes(sourceHandle)) continue;
    if (!(HANDLE_SIDES as readonly string[]).includes(targetHandle)) continue;
    if (!(RELATION_TYPES as readonly string[]).includes(relation)) continue;
    edges.push({
      id,
      source,
      target,
      sourceHandle: sourceHandle as HandleSide,
      targetHandle: targetHandle as HandleSide,
      relation: relation as RelationType,
    });
    edgeIds.add(id);
  }

  const looseEventNotes: Record<string, string> = {};
  for (const [eventId, note] of Object.entries(rawLoose)) {
    if (eventIds.has(eventId) && typeof note === 'string') {
      looseEventNotes[eventId] = note;
    }
  }

  return { nodes, edges, looseEventNotes };
}

interface NormalizedIncomingState {
  activeCaseId: string;
  recording: boolean;
  workspaces: Record<string, unknown>;
}

function normalizeIncomingState(raw: unknown): NormalizedIncomingState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid state payload');
  }
  const input = raw as Record<string, unknown>;
  const activeCaseId =
    typeof input.activeCaseId === 'string' &&
    CASES.some((item) => item.id === input.activeCaseId)
      ? input.activeCaseId
      : DEFAULT_CASE_ID;
  const recording = input.recording !== false;
  const workspaces =
    input.workspaces && typeof input.workspaces === 'object'
      ? (input.workspaces as Record<string, unknown>)
      : {};
  return { activeCaseId, recording, workspaces };
}

function rowToCapture(row: DbRow): CaptureRecord {
  const kindRaw = asString(row.kind);
  const kind: CaptureKind = (CAPTURE_KINDS as readonly string[]).includes(kindRaw)
    ? (kindRaw as CaptureKind)
    : 'clipboard';
  let meta: CaptureMeta | undefined;
  const metaRaw = row.meta_json;
  if (typeof metaRaw === 'string' && metaRaw.trim()) {
    try {
      const parsed: unknown = JSON.parse(metaRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        meta = parsed as CaptureMeta;
      }
    } catch {
      meta = undefined;
    }
  }
  return {
    id: asString(row.id),
    createdAt: asString(row.created_at),
    kind,
    sourceLabel: asString(row.source_label),
    title: asString(row.title),
    detail: asString(row.detail),
    ...(meta ? { meta } : {}),
    redactions: asNumber(row.redactions),
  };
}

function rowToSearchResult(row: DbRow): DesktopSearchResult {
  const entityType = asString(row.entity_type);
  return {
    entityType: (entityType === 'hypothesis' || entityType === 'conclusion'
      ? entityType
      : 'event') as SearchEntityType,
    entityId: asString(row.entity_id),
    caseId: asString(row.case_id),
    caseCode: asString(row.case_code),
    title: asString(row.title),
    snippet: asString(row.snippet ?? row.body),
  };
}

export class LocalDatabase {
  readonly paths: AppPaths;
  private readonly db: DatabaseSync;
  private readonly logger: Logger;
  private readonly sqliteVersion: string;
  private readonly fts5Available: boolean;
  private closed = false;

  get isOpen(): boolean {
    return !this.closed;
  }

  constructor(paths: AppPaths, logger: Logger) {
    this.paths = paths;
    this.logger = logger;
    fs.mkdirSync(path.dirname(paths.dbPath), { recursive: true });
    this.db = new DatabaseSync(paths.dbPath);
    this.db.exec(
      'PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;',
    );
    this.sqliteVersion = asString(
      this.get('SELECT sqlite_version() AS version')?.version,
      'unknown',
    );
    this.fts5Available = this.detectFts5();
    this.migrate();
    this.seedMissingCases();
    this.logger.info('SQLite ready', {
      path: paths.dbPath,
      sqliteVersion: this.sqliteVersion,
      journalMode: this.currentJournalMode(),
      fts5: this.fts5Available,
    });
  }

  private all(sql: string, ...params: SqlParam[]): DbRow[] {
    return this.db.prepare(sql).all(...params) as unknown as DbRow[];
  }

  private get(sql: string, ...params: SqlParam[]): DbRow | undefined {
    return this.db.prepare(sql).get(...params) as unknown as DbRow | undefined;
  }

  private run(sql: string, ...params: SqlParam[]): void {
    this.db.prepare(sql).run(...params);
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw error;
    }
  }

  private detectFts5(): boolean {
    try {
      return this.all('PRAGMA compile_options').some((row) =>
        asString(row.compile_options ?? Object.values(row)[0]).includes('FTS5'),
      );
    } catch {
      return false;
    }
  }

  private currentJournalMode(): string {
    try {
      return asString(this.get('PRAGMA journal_mode')?.journal_mode, 'wal');
    } catch {
      return 'unknown';
    }
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);
    const applied = new Set(
      this.all('SELECT version FROM schema_migrations').map((row) =>
        asNumber(row.version),
      ),
    );
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      this.tx(() => {
        this.db.exec(migration.sql);
        this.run(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          migration.version,
          migration.name,
          nowIso(),
        );
      });
      this.logger.info(`Applied migration ${migration.version}: ${migration.name}`);
    }
  }

  private setSetting(key: string, value: string): void {
    this.run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      key,
      value,
      nowIso(),
    );
  }

  private getSetting(key: string, fallback: string): string {
    const row = this.get('SELECT value FROM settings WHERE key = ?', key);
    return asString(row?.value, fallback);
  }

  private seedMissingCases(): void {
    const seeded: string[] = [];
    this.tx(() => {
      for (const caseDef of CASES) {
        const existing = this.get('SELECT id FROM cases WHERE id = ?', caseDef.id);
        if (existing) continue;
        this.insertCaseDefinition(caseDef);
        this.writeWorkspace(caseDef, createSeedWorkspace(caseDef.id));
        seeded.push(caseDef.id);
      }
      if (!this.get("SELECT value FROM settings WHERE key = 'active_case_id'")) {
        this.setSetting('active_case_id', DEFAULT_CASE_ID);
      }
      if (!this.get("SELECT value FROM settings WHERE key = 'recording'")) {
        this.setSetting('recording', '1');
      }
    });
    if (seeded.length > 0) {
      this.logger.info('Seeded missing cases', { cases: seeded });
    }
  }

  private insertCaseDefinition(caseDef: CaseDefinition): void {
    const timestamp = nowIso();
    this.run(
      `INSERT INTO cases
        (id, code, title, subtitle, description, time_start_label, time_end_label, duration_minutes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      caseDef.id,
      caseDef.code,
      caseDef.title,
      caseDef.subtitle,
      caseDef.description,
      caseDef.timeStartLabel,
      caseDef.timeEndLabel,
      caseDef.durationMinutes,
      timestamp,
      timestamp,
    );
    for (const slice of caseDef.slices) {
      this.run(
        `INSERT INTO slices
          (id, case_id, order_index, start_minute, end_minute, title, hint)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        slice.id,
        caseDef.id,
        slice.order,
        slice.startMinute,
        slice.endMinute,
        slice.title,
        slice.hint,
      );
    }
    for (const event of caseDef.events) {
      this.run(
        `INSERT INTO events
          (id, case_id, slice_id, offset_minute, timestamp, source_type, source_label, title, summary, raw_log, screenshot_hint, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`,
        event.id,
        caseDef.id,
        event.sliceId,
        event.offsetMinute,
        event.timestamp,
        event.sourceType,
        event.sourceLabel,
        event.title,
        event.summary,
        event.rawLog ?? null,
        event.screenshotHint ?? null,
      );
    }
  }

  private writeWorkspace(caseDef: CaseDefinition, workspace: CaseWorkspace): void {
    const caseId = caseDef.id;
    const timestamp = nowIso();

    this.run('DELETE FROM edges WHERE case_id = ?', caseId);
    this.run('DELETE FROM nodes WHERE case_id = ?', caseId);
    this.run('UPDATE events SET note = ? WHERE case_id = ?', '', caseId);
    for (const [eventId, note] of Object.entries(workspace.looseEventNotes)) {
      this.run(
        'UPDATE events SET note = ? WHERE case_id = ? AND id = ?',
        note,
        caseId,
        eventId,
      );
    }

    for (const node of workspace.nodes) {
      const isEvent = node.nodeType === 'event';
      const isHypothesis = node.nodeType === 'hypothesis';
      const createdAt =
        isEvent
          ? 0
          : Math.trunc(Number.isFinite(node.createdAt) ? node.createdAt : Date.now());
      this.run(
        `INSERT INTO nodes
          (id, case_id, node_type, event_id, title, summary, status, note, x, y, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        node.id,
        caseId,
        node.nodeType,
        isEvent ? node.eventId : null,
        isEvent ? null : node.title,
        isEvent ? null : node.summary,
        isHypothesis ? node.status : null,
        node.note,
        node.x,
        node.y,
        createdAt,
        timestamp,
      );
    }

    for (const edge of workspace.edges) {
      this.run(
        `INSERT INTO edges
          (id, case_id, source_id, target_id, source_handle, target_handle, relation, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        edge.id,
        caseId,
        edge.source,
        edge.target,
        edge.sourceHandle,
        edge.targetHandle,
        edge.relation,
        timestamp,
      );
    }

    this.refreshSearchIndex(caseDef, workspace);
  }

  private refreshSearchIndex(caseDef: CaseDefinition, workspace: CaseWorkspace): void {
    this.run('DELETE FROM search_fts WHERE case_id = ?', caseDef.id);
    const insert = this.db.prepare(
      'INSERT INTO search_fts (entity_type, entity_id, case_id, title, body) VALUES (?, ?, ?, ?, ?)',
    );
    const placedNotes = new Map<string, string>();
    for (const node of workspace.nodes) {
      if (node.nodeType === 'event') placedNotes.set(node.eventId, node.note);
    }
    for (const event of caseDef.events) {
      const body = [
        event.summary,
        event.sourceLabel,
        event.rawLog ?? '',
        workspace.looseEventNotes[event.id] ?? '',
        placedNotes.get(event.id) ?? '',
      ]
        .filter((part) => part.trim().length > 0)
        .join('\n');
      insert.run('event', event.id, caseDef.id, event.title, body);
    }
    for (const node of workspace.nodes) {
      if (node.nodeType !== 'hypothesis' && node.nodeType !== 'conclusion') continue;
      const body = [node.summary, node.note]
        .filter((part) => part.trim().length > 0)
        .join('\n');
      insert.run(node.nodeType, node.id, caseDef.id, node.title, body);
    }
  }

  loadState(): LoadStateResult {
    const activeCaseId = CASES.some(
      (item) => item.id === this.getSetting('active_case_id', DEFAULT_CASE_ID),
    )
      ? this.getSetting('active_case_id', DEFAULT_CASE_ID)
      : DEFAULT_CASE_ID;
    const recording = this.getSetting('recording', '1') !== '0';
    const workspaces: Record<string, CaseWorkspace> = {};
    for (const caseDef of CASES) {
      const nodes = this.all(
        'SELECT * FROM nodes WHERE case_id = ? ORDER BY rowid',
        caseDef.id,
      )
        .map(rowToNode)
        .filter((node): node is CanvasNode => Boolean(node));
      const nodeIds = new Set(nodes.map((node) => node.id));
      const edges = this.all(
        'SELECT * FROM edges WHERE case_id = ? ORDER BY rowid',
        caseDef.id,
      )
        .map(rowToEdge)
        .filter(
          (edge): edge is CanvasEdge =>
            Boolean(edge) && nodeIds.has(edge!.source) && nodeIds.has(edge!.target),
        );
      const looseEventNotes: Record<string, string> = {};
      for (const row of this.all(
        "SELECT id, note FROM events WHERE case_id = ? AND note <> '' ORDER BY rowid",
        caseDef.id,
      )) {
        looseEventNotes[asString(row.id)] = asString(row.note);
      }
      workspaces[caseDef.id] = { nodes, edges, looseEventNotes };
    }
    const state: PersistedState = {
      version: 1,
      activeCaseId,
      recording,
      workspaces,
    };
    return { state };
  }

  saveState(raw: unknown): SaveStateResult {
    const input = normalizeIncomingState(raw);
    const savedAt = nowIso();
    let nodeCount = 0;
    let edgeCount = 0;
    this.tx(() => {
      this.setSetting('active_case_id', input.activeCaseId);
      this.setSetting('recording', input.recording ? '1' : '0');
      for (const caseDef of CASES) {
        const rawWorkspace = input.workspaces[caseDef.id];
        if (rawWorkspace === undefined) continue;
        const workspace = normalizeWorkspace(caseDef, rawWorkspace);
        this.writeWorkspace(caseDef, workspace);
        this.run('UPDATE cases SET updated_at = ? WHERE id = ?', savedAt, caseDef.id);
        nodeCount += workspace.nodes.length;
        edgeCount += workspace.edges.length;
      }
    });
    this.logger.info('State saved', {
      activeCaseId: input.activeCaseId,
      recording: input.recording,
      nodes: nodeCount,
      edges: edgeCount,
    });
    return { ok: true, savedAt, nodes: nodeCount, edges: edgeCount };
  }

  search(rawQuery: string, caseId?: string): DesktopSearchResponse {
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (!query) return { query: '', engine: 'fts5', results: [] };
    const validCaseId =
      caseId && CASES.some((item) => item.id === caseId) ? caseId : undefined;
    const charLength = Array.from(query).length;

    if (this.fts5Available && charLength >= 3) {
      try {
        const phrase = `"${query.replace(/"/g, '""')}"`;
        const params: SqlParam[] = [phrase];
        let sql = `SELECT search_fts.entity_type AS entity_type,
                          search_fts.entity_id AS entity_id,
                          search_fts.case_id AS case_id,
                          search_fts.title AS title,
                          snippet(search_fts, 4, '', '', '…', 16) AS snippet,
                          cases.code AS case_code
                   FROM search_fts
                   JOIN cases ON cases.id = search_fts.case_id
                   WHERE search_fts MATCH ?`;
        if (validCaseId) {
          sql += ' AND search_fts.case_id = ?';
          params.push(validCaseId);
        }
        sql += ' ORDER BY bm25(search_fts) LIMIT 20';
        const rows = this.all(sql, ...params);
        return { query, engine: 'fts5', results: rows.map(rowToSearchResult) };
      } catch (error) {
        this.logger.warn('FTS5 search failed, falling back to LIKE', {
          query,
          error: String(error),
        });
      }
    }

    const escaped = query.replace(/[\\%_]/g, '\\$&');
    const like = `%${escaped}%`;
    const params: SqlParam[] = [like, like];
    let sql = `SELECT search_fts.entity_type AS entity_type,
                      search_fts.entity_id AS entity_id,
                      search_fts.case_id AS case_id,
                      search_fts.title AS title,
                      search_fts.body AS body,
                      cases.code AS case_code
               FROM search_fts
               JOIN cases ON cases.id = search_fts.case_id
               WHERE (search_fts.title LIKE ? ESCAPE '\\' OR search_fts.body LIKE ? ESCAPE '\\')`;
    if (validCaseId) {
      sql += ' AND search_fts.case_id = ?';
      params.push(validCaseId);
    }
    sql += ' LIMIT 20';
    const rows = this.all(sql, ...params);
    return {
      query,
      engine: 'like',
      results: rows.map((row) => ({
        ...rowToSearchResult(row),
        snippet: makeSnippet(asString(row.body), query),
      })),
    };
  }

  backup(): BackupResult {
    const now = new Date();
    const stamp = formatBackupStamp(now);
    let attempt = 1;
    let filename = '';
    let target = '';
    do {
      filename =
        attempt === 1
          ? `chronolens-${stamp}.db`
          : `chronolens-${stamp}-${attempt}.db`;
      target = path.join(this.paths.backupsDir, filename);
      attempt += 1;
    } while (fs.existsSync(target));
    const escapedTarget = target.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escapedTarget}'`);
    const stat = fs.statSync(target);
    this.logger.info('Database backup created', {
      file: target,
      bytes: stat.size,
    });
    return {
      filePath: target,
      filename,
      sizeBytes: stat.size,
      createdAt: now.toISOString(),
    };
  }

  readCollectorConfig(): CollectorConfig {
    const fallback: CollectorConfig = {
      whitelistDirs: [],
      blacklistProcesses: [],
      pausedUntil: null,
    };
    const raw = this.getSetting(COLLECTOR_CONFIG_KEY, '');
    if (!raw) return fallback;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      const input = parsed as Record<string, unknown>;
      const strings = (value: unknown): string[] =>
        Array.isArray(value)
          ? value.filter(
              (item): item is string =>
                typeof item === 'string' && item.trim().length > 0,
            )
          : [];
      const pausedUntil =
        typeof input.pausedUntil === 'string' && input.pausedUntil.trim()
          ? input.pausedUntil
          : null;
      return {
        whitelistDirs: strings(input.whitelistDirs),
        blacklistProcesses: strings(input.blacklistProcesses),
        pausedUntil,
      };
    } catch {
      return fallback;
    }
  }

  writeCollectorConfig(config: CollectorConfig): void {
    this.setSetting(COLLECTOR_CONFIG_KEY, JSON.stringify(config));
  }

  insertCaptures(records: CaptureRecord[]): number {
    if (records.length === 0) return 0;
    const insert = this.db.prepare(
      `INSERT OR REPLACE INTO captures
        (id, created_at, kind, source_label, title, detail, meta_json, redactions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    let count = 0;
    this.tx(() => {
      for (const record of records) {
        const kind = (CAPTURE_KINDS as readonly string[]).includes(record.kind)
          ? record.kind
          : 'clipboard';
        insert.run(
          record.id,
          record.createdAt,
          kind,
          record.sourceLabel,
          record.title,
          record.detail,
          record.meta ? JSON.stringify(record.meta) : null,
          Math.max(0, Math.trunc(record.redactions)),
        );
        count += 1;
      }
    });
    return count;
  }

  listCaptures(limit = 50): CaptureRecord[] {
    const safeLimit = Math.min(500, Math.max(1, Math.trunc(limit)));
    return this.all(
      'SELECT * FROM captures ORDER BY created_at DESC, rowid DESC LIMIT ?',
      safeLimit,
    ).map(rowToCapture);
  }

  countCaptures(sinceIso?: string): number {
    if (sinceIso) {
      return asNumber(
        this.get(
          'SELECT COUNT(*) AS count FROM captures WHERE created_at >= ?',
          sinceIso,
        )?.count,
      );
    }
    return asNumber(this.get('SELECT COUNT(*) AS count FROM captures')?.count);
  }

  /**
   * 物理删除指定时间之后的采集记录：secure_delete 覆写删除页 → 截断 WAL → VACUUM 重写数据库文件。
   */
  deleteCapturesSince(iso: string): number {
    const result = this.db
      .prepare('DELETE FROM captures WHERE created_at >= ?')
      .run(iso);
    const changes = asNumber(result.changes);
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      this.db.exec('VACUUM');
    } catch (error) {
      this.logger.warn('Post-delete compaction failed', { error: String(error) });
    }
    if (changes > 0) {
      this.logger.info('Captures physically deleted', { since: iso, changes });
    }
    return changes;
  }

  getAppInfo(appVersion: string, isPackaged: boolean): DesktopAppInfo {
    const count = (table: string): number =>
      asNumber(this.get(`SELECT COUNT(*) AS count FROM ${table}`)?.count);
    let backups = 0;
    try {
      backups = fs
        .readdirSync(this.paths.backupsDir)
        .filter((name) => name.toLowerCase().endsWith('.db')).length;
    } catch {
      backups = 0;
    }
    const counts: AppCounts = {
      cases: count('cases'),
      slices: count('slices'),
      events: count('events'),
      nodes: count('nodes'),
      edges: count('edges'),
      backups,
      captures: count('captures'),
    };
    const dbSize = fs.existsSync(this.paths.dbPath)
      ? fs.statSync(this.paths.dbPath).size
      : 0;
    const walPath = `${this.paths.dbPath}-wal`;
    const walSize = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
    const migrations = this.all(
      'SELECT version, name, applied_at FROM schema_migrations ORDER BY version',
    ).map((row) => ({
      version: asNumber(row.version),
      name: asString(row.name),
      appliedAt: asString(row.applied_at),
    }));
    const database: DatabaseInfo = {
      path: this.paths.dbPath,
      sizeBytes: dbSize,
      walSizeBytes: walSize,
      journalMode: this.currentJournalMode(),
      sqliteVersion: this.sqliteVersion,
      fts5: this.fts5Available,
      migrations,
    };
    return {
      isDesktop: true,
      appVersion,
      isPackaged,
      runtime: {
        electron: process.versions.electron ?? '',
        chrome: process.versions.chrome ?? '',
        node: process.versions.node ?? '',
        platform: process.platform,
        arch: process.arch,
      },
      paths: this.paths,
      database,
      counts,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.db.close();
      this.logger.info('SQLite closed');
    } catch (error) {
      this.logger.warn('Failed to close SQLite cleanly', { error: String(error) });
    }
  }
}
