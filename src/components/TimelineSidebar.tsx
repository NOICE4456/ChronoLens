import {
  CircleCheck,
  CircleDot,
  Clock3,
  Crosshair,
  GripVertical,
  Plus,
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
}: TimelineSidebarProps) {
  const duration = caseDef.durationMinutes;
  const safeCursor = clamp(cursorMinute, 0, duration);
  const cursorLabel = formatOffsetClock(caseDef.timeStartLabel, safeCursor);
  const unplacedCount = caseDef.events.filter(
    (event) => !placedEventNodeIds.has(event.id),
  ).length;

  return (
    <aside className="timeline-sidebar flex w-[336px] shrink-0 flex-col border-r border-white/[0.06]">
      <div className="border-b border-white/[0.06] px-4 pb-3.5 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg border border-cyan-300/20 bg-cyan-400/10 text-cyan-300">
              <Clock3 size={13} />
            </span>
            <h2 className="text-[12.5px] font-bold tracking-wide text-slate-100">
              时间切片
            </h2>
            <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.08em] text-slate-500">
              TIMELINE
            </span>
          </div>
          <span className="font-mono text-[9.5px] text-slate-500">
            {caseDef.slices.length} slices · {caseDef.events.length} events
          </span>
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-slate-500">
          拖动游标或点击切片，联动高亮画布中的证据与相邻节点。
        </p>

        <div className="mt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-bold uppercase tracking-[0.17em] text-slate-500">
              时间游标 / Cursor
            </span>
            <span className="rounded-md border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
              {cursorLabel}
            </span>
          </div>
          <div className="relative mt-1.5 h-10 select-none">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex h-[8px] -translate-y-1/2 gap-[2px] overflow-hidden rounded-full border border-white/[0.05] bg-white/[0.03]">
              {caseDef.slices.map((slice) => (
                <div
                  key={slice.id}
                  style={{ flexGrow: slice.endMinute - slice.startMinute }}
                  className={`h-full transition-colors ${
                    slice.id === activeSliceId
                      ? 'bg-gradient-to-r from-cyan-400/90 to-sky-400/70'
                      : 'bg-slate-600/45'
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
                    inActive
                      ? 'bg-cyan-200 shadow-[0_0_6px_rgba(103,232,249,0.9)]'
                      : 'bg-slate-600'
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
          <div className="mt-0.5 flex items-center justify-between font-mono text-[9.5px] text-slate-600">
            <span>{caseDef.timeStartLabel}</span>
            <span className="text-slate-700">拖动定位事件 · 游标联动画布</span>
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
                    className={`font-mono text-[10.5px] font-semibold ${
                      isActive ? 'text-cyan-100/90' : 'text-slate-400'
                    }`}
                  >
                    {sliceRangeLabel(caseDef, slice.startMinute, slice.endMinute)}
                  </span>
                  <span className="rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-px font-mono text-[9px] text-slate-500">
                    {formatSliceDuration(slice.startMinute, slice.endMinute)}
                  </span>
                  <span className="ml-auto flex items-center gap-1.5 font-mono text-[9.5px] text-slate-500">
                    {sliceEvents.length}
                    {isActive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9]" />
                    )}
                  </span>
                </div>
                <div
                  className={`mt-1.5 pl-[32px] text-[12px] font-bold tracking-tight ${
                    isActive ? 'text-cyan-50' : 'text-slate-200'
                  }`}
                >
                  {slice.title}
                </div>
                <div className="mt-0.5 pl-[32px] text-[10.5px] leading-snug text-slate-500">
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
                        className="ml-0.5 shrink-0 text-slate-600 transition-colors group-hover:text-slate-400"
                      />
                      <SourceIcon type={event.sourceType} size={13} compact />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-semibold text-slate-400">
                            {event.timestamp}
                          </span>
                          {placedNodeId ? (
                            <span className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-emerald-300/85">
                              <CircleCheck size={10} />
                              已入画布
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[9.5px] font-medium text-amber-300/75">
                              <CircleDot size={9} />
                              未入画布
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[11.5px] font-semibold leading-[1.4] text-slate-200">
                          {event.title}
                        </div>
                      </div>
                      {placedNodeId ? (
                        <Crosshair
                          size={13}
                          className="mr-1 shrink-0 text-slate-600 transition-colors group-hover:text-cyan-300"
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

      <footer className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-black/15 px-4 py-2.5 text-[10px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <GripVertical size={12} />
          拖动事件到画布，或点击「加入」
        </span>
        <span className="font-mono text-[9.5px] text-slate-500">
          {unplacedCount} 未入画布
        </span>
      </footer>
    </aside>
  );
}
