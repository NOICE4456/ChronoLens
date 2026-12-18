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
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.13)',
    border: 'rgba(251, 191, 36, 0.38)',
  },
  supported: {
    label: '已支持',
    en: 'supported',
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.13)',
    border: 'rgba(52, 211, 153, 0.4)',
  },
  refuted: {
    label: '已反驳',
    en: 'refuted',
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.13)',
    border: 'rgba(251, 113, 133, 0.4)',
  },
};

export const RELATION_META: Record<
  RelationType,
  { label: string; en: string; color: string; dash?: string }
> = {
  supports: { label: '支持', en: 'supports', color: '#34d399' },
  contradicts: {
    label: '反驳',
    en: 'contradicts',
    color: '#fb7185',
    dash: '7 5',
  },
  causes: { label: '导致', en: 'causes', color: '#fbbf24' },
  next: { label: '下一步', en: 'next', color: '#7dd3fc', dash: '2 5' },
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
  window: { label: '窗口', color: '#a5b4fc', bg: 'rgba(129, 140, 248, 0.14)' },
  clipboard: {
    label: '剪贴板',
    color: '#f0abfc',
    bg: 'rgba(232, 121, 249, 0.14)',
  },
  file: { label: '文件改动', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
  screenshot: {
    label: '截图',
    color: '#67e8f9',
    bg: 'rgba(34, 211, 238, 0.14)',
  },
  log: { label: '日志', color: '#7dd3fc', bg: 'rgba(56, 189, 248, 0.14)' },
  metric: { label: '指标', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.14)' },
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
