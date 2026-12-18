import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { FlaskConical, Gavel, StickyNote } from 'lucide-react';
import {
  HANDLE_SIDES,
  NODE_HEIGHT,
  NODE_WIDTH,
  SOURCE_META,
  STATUS_META,
} from '../lib/constants';
import type {
  CanvasNode,
  HandleSide,
  TimelineEvent,
} from '../types/chronolens';
import { SourceIcon } from './SourceIcon';

interface NodeCardProps {
  node: CanvasNode;
  event?: TimelineEvent;
  selected: boolean;
  seedHighlight: boolean;
  linkedHighlight: boolean;
  draftTarget: boolean;
  draft?: {
    sourceId: string;
    sourceHandle: HandleSide;
    target: { nodeId: string; handle: HandleSide } | null;
  } | null;
  dragging: boolean;
  spacePressed: boolean;
  onNodePointerDown: (
    nodeId: string,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
  onStartConnect: (
    nodeId: string,
    side: HandleSide,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
}

const HANDLE_LABEL: Record<HandleSide, string> = {
  top: '上',
  right: '右',
  bottom: '下',
  left: '左',
};

export function NodeCard({
  node,
  event,
  selected,
  seedHighlight,
  linkedHighlight,
  draftTarget,
  draft,
  dragging,
  spacePressed,
  onNodePointerDown,
  onStartConnect,
}: NodeCardProps) {
  const height = NODE_HEIGHT[node.nodeType];
  const statusMeta = node.nodeType === 'hypothesis' ? STATUS_META[node.status] : null;
  const style = {
    left: node.x,
    top: node.y,
    width: NODE_WIDTH,
    height,
    ...(statusMeta ? { '--status-color': statusMeta.color } : {}),
  } as CSSProperties;

  const rootClass = [
    'canvas-node',
    `node-${node.nodeType}`,
    selected ? 'is-selected' : '',
    !selected && seedHighlight ? 'is-seed-hit' : '',
    !selected && !seedHighlight && linkedHighlight ? 'is-linked-hit' : '',
    draftTarget ? 'is-draft-target' : '',
    dragging ? 'is-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      data-node-id={node.id}
      data-node-type={node.nodeType}
      className={rootClass}
      style={style}
      onPointerDown={(pointerEvent) => {
        if (spacePressed) return;
        if (pointerEvent.button !== 0) return;
        pointerEvent.stopPropagation();
        onNodePointerDown(node.id, pointerEvent);
      }}
    >
      {seedHighlight && (
        <div className="pointer-events-none absolute -top-[22px] left-1 flex items-center gap-1 rounded-md border border-accent-line bg-paper px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.1em] text-accent">
          <span className="h-1 w-1 rounded-full bg-accent" />
          切片联动
        </div>
      )}

      <div className="node-content">
        {node.nodeType === 'event' && event && (
          <>
            <div className="flex items-center gap-2">
              <SourceIcon type={event.sourceType} size={12} compact />
              <div
                className="min-w-0 flex-1 truncate text-[12.5px] font-semibold"
                style={{ color: SOURCE_META[event.sourceType].color }}
              >
                {event.sourceLabel}
              </div>
              <span className="shrink-0 font-mono text-[12px] font-semibold text-ink-2">
                {event.timestamp}
              </span>
            </div>
            <div className="mt-2 line-clamp-2 text-[15.5px] font-bold leading-[1.42] tracking-tight text-ink">
              {event.title}
            </div>
            <div className="mt-1 line-clamp-2 text-[13.5px] leading-[1.5] text-ink-2">
              {event.summary}
            </div>
            {node.note.trim() && (
              <div className="mt-auto flex items-center justify-end gap-2 pt-1">
                <span className="note-flag shrink-0">
                  <StickyNote size={10} />
                  笔记
                </span>
              </div>
            )}
          </>
        )}

        {node.nodeType === 'event' && !event && (
          <div className="flex h-full flex-col items-center justify-center text-center text-[14px] text-muted">
            事件数据缺失
            <span className="mt-1 font-mono text-[12px]">{node.eventId}</span>
          </div>
        )}

        {node.nodeType === 'hypothesis' && statusMeta && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span
                className="flex items-center gap-1 text-[11.5px] font-bold uppercase tracking-[0.14em]"
                style={{ color: statusMeta.color }}
              >
                <FlaskConical size={11} />
                HYPOTHESIS
              </span>
              <span
                className="status-badge"
                style={{
                  color: statusMeta.color,
                  backgroundColor: statusMeta.bg,
                  borderColor: statusMeta.border,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: statusMeta.color,
                  }}
                />
                {statusMeta.label}
              </span>
            </div>
            <div className="mt-2 line-clamp-2 text-[15.5px] font-bold leading-[1.42] tracking-tight text-ink">
              {node.title.trim() || '未命名假设'}
            </div>
            <div className="mt-1 line-clamp-2 text-[13.5px] leading-[1.5] text-ink-2">
              {node.summary.trim() || '在右侧补充假设描述与验证依据。'}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                假设卡
              </span>
              {node.note.trim() && (
                <span className="note-flag">
                  <StickyNote size={10} />
                  已记录笔记
                </span>
              )}
            </div>
          </>
        )}

        {node.nodeType === 'conclusion' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[11.5px] font-bold uppercase tracking-[0.14em] text-ochre">
                <Gavel size={11} />
                CONCLUSION
              </span>
              <span className="rounded-full border border-ochre-line bg-ochre-soft px-2 py-0.5 text-[11.5px] font-bold text-ochre">
                结论卡
              </span>
            </div>
            <div className="mt-2 line-clamp-2 text-[16px] font-bold leading-[1.42] tracking-tight text-ink">
              {node.title.trim() || '未命名结论'}
            </div>
            <div className="mt-1 line-clamp-2 text-[13.5px] leading-[1.5] text-ink-2">
              {node.summary.trim() || '在右侧补充结论摘要与复盘动作。'}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                结论卡
              </span>
              {node.note.trim() && (
                <span className="note-flag">
                  <StickyNote size={10} />
                  已记录笔记
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {HANDLE_SIDES.map((side) => {
        const isActiveHandle =
          (draft?.sourceId === node.id && draft.sourceHandle === side) ||
          (draft?.target?.nodeId === node.id && draft.target.handle === side);
        return (
          <button
            key={side}
            type="button"
            data-anchor-node={node.id}
            data-anchor-side={side}
            aria-label={`${HANDLE_LABEL[side]}侧锚点，按住拖出有向连线`}
            title="按住拖出有向连线"
            className={`node-handle side-${side} ${
              side === 'right' ? 'is-output' : ''
            } ${isActiveHandle ? 'is-active' : ''}`}
            onPointerDown={(pointerEvent) => {
              if (spacePressed) return;
              pointerEvent.stopPropagation();
              if (pointerEvent.button === 0) {
                onStartConnect(node.id, side, pointerEvent);
              }
            }}
            onClick={(clickEvent) => clickEvent.stopPropagation()}
          />
        );
      })}
    </div>
  );
}
