import {
  CircleCheck,
  CircleDot,
  Clock3,
  Crosshair,
  GripVertical,
  Plus,
  Radar,
  Search,
} from 'lucide-react';
import { clamp } from '../lib/geometry';
import {
  formatOffsetClock,
  formatSliceDuration,
  sliceRangeLabel,
} from '../lib/time';
import type {
  CaseDefinition,
  CaseWorkspace,
  TimelineEvent,
} from '../types/chronolens';
import { SourceIcon } from './SourceIcon';

interface TimelineSidebarProps {
  caseDef: CaseDefinition;
  workspace: CaseWorkspace;
  cursorMinute: number;
  activeSliceId: string;
  activeEventId: string | null;
  selectedEventId: string | null;
  placedEventNodeIds: Map<string, string>;
  onCursorChange: (minute: number) => void;
  onSliceClick: (sliceId: string) => void;
  onEventClick: (event: TimelineEvent, placedNodeId?: string) => void;
  onAddEvent: (eventId: string) => void;
  onOpenLocalData: () => void;
  onOpenRecall: () => void;
}

export function TimelineSidebar({
  caseDef,
  cursorMinute,
  activeSliceId,
  activeEventId,
  selectedEventId,
  placedEventNodeIds,
  onCursorChange,
  onSliceClick,
  onEventClick,
  onAddEvent,
  onOpenLocalData,
  onOpenRecall,
}: TimelineSidebarProps) {
  const duration = caseDef.durationMinutes;
  const safeCursor = clamp(cursorMinute, 0, duration);
  const cursorLabel = formatOffsetClock(caseDef.timeStartLabel, safeCursor);
  const unplacedCount = caseDef.events.filter(
    (event) => !placedEventNodeIds.has(event.id),
  ).length;

  return (
    <aside className="timeline-sidebar flex w-[336px] shrink-0 flex-col border-r border-line">
      <div className="border-b border-line px-4 pb-3.5 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg border border-accent-line bg-accent-soft text-accent">
              <Clock3 size={13} />
            </span>
            <h2 className="text-[14.5px] font-bold tracking-wide text-ink">
              时间切片
            </h2>
            <span className="ml-0.5 font-mono text-[12.5px] font-semibold text-muted">
              {caseDef.slices.length}/{caseDef.events.length}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenRecall}
              title="本地召回：切片、截图与混合检索 (Ctrl+Shift+F)"
              aria-label="打开本地召回"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent-line bg-accent-soft text-accent transition-colors hover:border-accent hover:bg-paper"
            >
              <Radar size={13} />
            </button>
            <button
              type="button"
              onClick={onOpenLocalData}
              title="本地数据与全文搜索 (Ctrl+K)"
              aria-label="打开本地数据与搜索"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-ink-2 transition-colors hover:border-line-strong hover:bg-panel-2 hover:text-ink"
            >
              <Search size={13} />
            </button>
          </div>
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          拖动游标或点击切片，联动高亮画布中的证据与相邻节点。
        </p>

        <div className="mt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-bold uppercase tracking-[0.17em] text-muted">
              时间游标 / Cursor
            </span>
            <span className="rounded-md border border-accent-line bg-accent-soft px-2 py-0.5 font-mono text-[13px] font-bold text-accent">
              {cursorLabel}
            </span>
          </div>
          <div className="relative mt-1.5 h-10 select-none">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex h-[8px] -translate-y-1/2 gap-[2px] overflow-hidden rounded-full border border-line bg-panel">
              {caseDef.slices.map((slice) => (
                <div
                  key={slice.id}
                  style={{ flexGrow: slice.endMinute - slice.startMinute }}
                  className={`h-full transition-colors ${
                    slice.id === activeSliceId
                      ? 'bg-accent'
                      : 'bg-line-strong'
                  }`}
                />
              ))}
            </div>
            {caseDef.events.map((event) => {
              const pct = clamp(event.offsetMinute / duration, 0, 1) * 100;
              const inActive = event.sliceId === activeSliceId;
              return (
                <span
                  key={event.id}
                  title={`${event.timestamp} ${event.title}`}
                  className={`pointer-events-none absolute top-[28px] h-[4px] w-[4px] -translate-x-1/2 rounded-full ${
                    inActive ? 'bg-accent' : 'bg-line-strong'
                  }`}
                  style={{ left: `${pct}%` }}
                />
              );
            })}
            <input
              type="range"
              min={0}
              max={duration}
              step={1}
              value={Math.round(safeCursor)}
              onChange={(event) => onCursorChange(Number(event.target.value))}
              className="timeline-range"
              aria-label="时间游标"
            />
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono text-[11.5px] text-muted">
            <span>{caseDef.timeStartLabel}</span>
            <span className="whitespace-nowrap text-muted">拖动联动画布</span>
            <span>{caseDef.timeEndLabel}</span>
          </div>
        </div>
      </div>

      <div className="scroll-slim flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {caseDef.slices.map((slice) => {
          const isActive = slice.id === activeSliceId;
          const sliceEvents = caseDef.events
            .filter((event) => event.sliceId === slice.id)
            .sort((a, b) => a.offsetMinute - b.offsetMinute);
          return (
            <section
              key={slice.id}
              className={`slice-card ${isActive ? 'is-active' : ''}`}
            >
              <button
                type="button"
                className="slice-head"
                onClick={() => onSliceClick(slice.id)}
                title="点击切片定位游标并高亮关联节点"
              >
                <div className="flex items-center gap-2">
                  <span className="slice-index">S{slice.order}</span>
                  <span
                    className={`font-mono text-[12.5px] font-semibold ${
                      isActive ? 'text-ink' : 'text-ink-2'
                    }`}
                  >
                    {sliceRangeLabel(caseDef, slice.startMinute, slice.endMinute)}
                  </span>
                  <span className="rounded border border-line bg-panel px-1.5 py-px font-mono text-[11px] text-muted">
                    {formatSliceDuration(slice.startMinute, slice.endMinute)}
                  </span>
                  <span className="ml-auto flex items-center gap-1.5 font-mono text-[11.5px] text-muted">
                    {sliceEvents.length}
                    {isActive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    )}
                  </span>
                </div>
                <div className="mt-1.5 pl-[32px] text-[14px] font-bold tracking-tight text-ink">
                  {slice.title}
                </div>
                <div className="mt-0.5 pl-[32px] text-[12.5px] leading-snug text-muted">
                  {slice.hint}
                </div>
              </button>

              <div className="pb-0.5">
                {sliceEvents.map((event) => {
                  const placedNodeId = placedEventNodeIds.get(event.id);
                  const isFocused = activeEventId === event.id;
                  const isSelected = selectedEventId === event.id;
                  return (
                    <div
                      key={event.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      data-event-id={event.id}
                      onDragStart={(dragEvent) => {
                        dragEvent.dataTransfer.setData(
                          'application/x-chronolens-event',
                          event.id,
                        );
                        dragEvent.dataTransfer.setData('text/plain', event.id);
                        dragEvent.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onEventClick(event, placedNodeId)}
                      onKeyDown={(keyEvent) => {
                        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                          keyEvent.preventDefault();
                          onEventClick(event, placedNodeId);
                        }
                      }}
                      title="点击定位事件；也可拖拽到右侧画布"
                      className={`event-row group ${
                        isFocused || isSelected
                          ? 'is-focused'
                          : isActive
                            ? 'is-active'
                            : 'is-dimmed'
                      }`}
                    >
                      <GripVertical
                        size={12}
                        className="ml-0.5 shrink-0 text-muted transition-colors group-hover:text-ink-2"
                      />
                      <SourceIcon type={event.sourceType} size={13} compact />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[12px] font-semibold text-ink-2">
                            {event.timestamp}
                          </span>
                          {placedNodeId ? (
                            <span className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-sage">
                              <CircleCheck size={10} />
                              已入画布
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-ochre">
                              <CircleDot size={9} />
                              未入画布
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[13.5px] font-semibold leading-[1.4] text-ink">
                          {event.title}
                        </div>
                      </div>
                      {placedNodeId ? (
                        <Crosshair
                          size={13}
                          className="mr-1 shrink-0 text-muted transition-colors group-hover:text-accent"
                        />
                      ) : (
                        <button
                          type="button"
                          className="event-add-btn mr-1"
                          title="一键加入画布"
                          onClick={(clickEvent) => {
                            clickEvent.stopPropagation();
                            onAddEvent(event.id);
                          }}
                        >
                          <Plus size={11} strokeWidth={2.6} />
                          加入
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-line bg-panel px-4 py-2.5 text-[12px] text-muted">
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <GripVertical size={12} />
          拖动或点击「加入」画布
        </span>
        <span className="shrink-0 whitespace-nowrap font-mono text-[11.5px] text-muted">
          {unplacedCount} 游离
        </span>
      </footer>
    </aside>
  );
}
