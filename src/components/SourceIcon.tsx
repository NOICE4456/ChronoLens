import {
  Activity,
  AppWindow,
  Clipboard,
  FileDiff,
  Image as ImageIcon,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';
import { SOURCE_META } from '../lib/constants';
import type { EventSourceType } from '../types/chronolens';

const SOURCE_ICONS: Record<EventSourceType, LucideIcon> = {
  window: AppWindow,
  clipboard: Clipboard,
  file: FileDiff,
  screenshot: ImageIcon,
  log: ScrollText,
  metric: Activity,
};

interface SourceIconProps {
  type: EventSourceType;
  size?: number;
  compact?: boolean;
}

export function SourceIcon({ type, size = 14, compact = false }: SourceIconProps) {
  const meta = SOURCE_META[type];
  const Icon = SOURCE_ICONS[type];
  return (
    <span
      className="source-tile"
      style={{
        width: compact ? 24 : 26,
        height: compact ? 24 : 26,
        color: meta.color,
        backgroundColor: meta.bg,
        borderColor: `${meta.color}30`,
      }}
    >
      <Icon size={size} strokeWidth={2} />
    </span>
  );
}
