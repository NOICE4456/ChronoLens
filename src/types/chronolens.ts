export type NodeType = 'event' | 'hypothesis' | 'conclusion';

export type HypothesisStatus = 'pending' | 'supported' | 'refuted';

export type RelationType = 'supports' | 'contradicts' | 'causes' | 'next';

export type EventSourceType =
  | 'window'
  | 'clipboard'
  | 'file'
  | 'screenshot'
  | 'log'
  | 'metric';

export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

/** 时间线上的一条原始事件，可被“加入画布”成为 EventNode。 */
export interface TimelineEvent {
  id: string;
  sliceId: string;
  /** 相对 Case 起点的分钟偏移，用于时间游标与排序。 */
  offsetMinute: number;
  /** 面向展示的本地时间锚点，如 09:12:08。 */
  timestamp: string;
  sourceType: EventSourceType;
  sourceLabel: string;
  title: string;
  summary: string;
  rawLog?: string;
  screenshotHint?: string;
}

/** 5–15 分钟聚合的时间切片。 */
export interface TimeSlice {
  id: string;
  order: number;
  startMinute: number;
  endMinute: number;
  title: string;
  hint: string;
}

export interface BaseCanvasNode {
  id: string;
  x: number;
  y: number;
  /** 用户在 Inspector 中编辑的复盘笔记。 */
  note: string;
}

export interface EventNode extends BaseCanvasNode {
  nodeType: 'event';
  eventId: string;
}

export interface HypothesisNode extends BaseCanvasNode {
  nodeType: 'hypothesis';
  title: string;
  summary: string;
  status: HypothesisStatus;
  createdAt: number;
}

export interface ConclusionNode extends BaseCanvasNode {
  nodeType: 'conclusion';
  title: string;
  summary: string;
  createdAt: number;
}

export type CanvasNode = EventNode | HypothesisNode | ConclusionNode;

/** 画布上的有向边；relation 决定语义与视觉编码。 */
export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: HandleSide;
  targetHandle: HandleSide;
  relation: RelationType;
}

export interface CaseDefinition {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  timeStartLabel: string;
  timeEndLabel: string;
  durationMinutes: number;
  slices: TimeSlice[];
  events: TimelineEvent[];
}

export interface CaseWorkspace {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  /** 尚未加入画布的事件笔记。 */
  looseEventNotes: Record<string, string>;
}

export interface PersistedState {
  version: 1;
  activeCaseId: string;
  recording: boolean;
  workspaces: Record<string, CaseWorkspace>;
}

export interface SelectionState {
  nodeIds: string[];
  edgeId: string | null;
  eventId: string | null;
}

export interface NodeFieldPatch {
  title?: string;
  summary?: string;
  note?: string;
  status?: HypothesisStatus;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}
