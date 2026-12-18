import type {
  EventSourceType,
  HandleSide,
  HypothesisStatus,
  NodeType,
  RelationType,
} from '../types/chronolens';

export const NODE_WIDTH = 256;

export const WORLD_WIDTH = 4000;
export const WORLD_HEIGHT = 3000;

export const NODE_HEIGHT: Record<NodeType, number> = {
  event: 156,
  hypothesis: 162,
  conclusion: 158,
};

export const HANDLE_SIDES: HandleSide[] = ['top', 'right', 'bottom', 'left'];

export const NODE_TYPE_LABEL: Record<NodeType, string> = {
  event: '时间线证据',
  hypothesis: '假设卡',
  conclusion: '结论卡',
};

export const STATUS_META: Record<
  HypothesisStatus,
  { label: string; en: string; color: string; bg: string; border: string }
> = {
  pending: {
    label: '待验证',
    en: 'pending',
    color: '#8a6325',
    bg: '#f7f0e4',
    border: '#e5d2b2',
  },
  supported: {
    label: '已支持',
    en: 'supported',
    color: '#3f6e54',
    bg: '#edf4ef',
    border: '#c8dccf',
  },
  refuted: {
    label: '已反驳',
    en: 'refuted',
    color: '#a04c4c',
    bg: '#f9eded',
    border: '#e8c9c9',
  },
};

export const RELATION_META: Record<
  RelationType,
  { label: string; en: string; color: string; dash?: string }
> = {
  supports: { label: '支持', en: 'supports', color: '#4c785d' },
  contradicts: {
    label: '反驳',
    en: 'contradicts',
    color: '#a65050',
    dash: '6 4',
  },
  causes: { label: '导致', en: 'causes', color: '#99642a' },
  next: { label: '下一步', en: 'next', color: '#766e62', dash: '2 4' },
};

export const RELATION_TYPES: RelationType[] = [
  'supports',
  'contradicts',
  'causes',
  'next',
];

export const SOURCE_META: Record<
  EventSourceType,
  { label: string; color: string; bg: string }
> = {
  window: { label: '窗口', color: '#6b6257', bg: '#f1efe9' },
  clipboard: {
    label: '剪贴板',
    color: '#855a75',
    bg: '#f5eef3',
  },
  file: { label: '文件改动', color: '#946424', bg: '#f8f1e5' },
  screenshot: {
    label: '截图',
    color: '#4f766d',
    bg: '#edf3f1',
  },
  log: { label: '日志', color: '#5f6460', bg: '#eff0ee' },
  metric: { label: '指标', color: '#a1583b', bg: '#f8eee9' },
};

export function defaultRelationForTarget(nodeType: NodeType): RelationType {
  if (nodeType === 'hypothesis') return 'supports';
  if (nodeType === 'conclusion') return 'causes';
  if (nodeType === 'event') return 'next';
  return 'supports';
}

export function defaultSourceHandle(): HandleSide {
  return 'right';
}

export function defaultTargetHandle(): HandleSide {
  return 'left';
}
