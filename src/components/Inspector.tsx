import type { ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  FlaskConical,
  Gavel,
  Image as ImageIcon,
  Info,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  NODE_TYPE_LABEL,
  RELATION_META,
  RELATION_TYPES,
  SOURCE_META,
  STATUS_META,
} from '../lib/constants';
import { sliceRangeLabel } from '../lib/time';
import type {
  CanvasNode,
  CaseDefinition,
  CaseWorkspace,
  HypothesisStatus,
  NodeFieldPatch,
  RelationType,
  SelectionState,
  TimelineEvent,
} from '../types/chronolens';

interface InspectorProps {
  caseDef: CaseDefinition;
  workspace: CaseWorkspace;
  selection: SelectionState;
  onClose: () => void;
  onUpdateNodeFields: (nodeId: string, fields: NodeFieldPatch) => void;
  onUpdateLooseEventNote: (eventId: string, note: string) => void;
  onAddEvent: (eventId: string) => void;
  onRemoveEventNode: (nodeId: string) => void;
  onDeleteNodes: (nodeIds: string[]) => void;
  onUpdateEdgeRelation: (edgeId: string, relation: RelationType) => void;
  onDeleteEdge: (edgeId: string) => void;
}

const STATUS_ORDER: HypothesisStatus[] = ['pending', 'supported', 'refuted'];

function DrawerHeader({
  eyebrow,
  title,
  icon,
  toneClass = 'border-cyan-300/20 bg-cyan-400/10 text-cyan-300',
  onClose,
}: {
  eyebrow: string;
  title: string;
  icon: ReactNode;
  toneClass?: string;
  onClose: () => void;
}) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${toneClass}`}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">
            Inspector · {eyebrow}
          </div>
          <div className="mt-0.5 truncate text-[13px] font-bold tracking-tight text-slate-100">
            {title}
          </div>
        </div>
      </div>
      <button
        type="button"
        className="icon-btn h-8 w-8 shrink-0"
        onClick={onClose}
        aria-label="关闭详情抽屉"
        title="关闭（Esc）"
      >
        <X size={16} />
      </button>
    </header>
  );
}

function AutoSaved() {
  return (
    <span className="flex items-center gap-1 text-[9.5px] font-medium normal-case tracking-normal text-emerald-300/65">
      <Check size={10} />
      自动保存到本地
    </span>
  );
}

function NoteField({
  value,
  onChange,
  rows = 4,
}: {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <div>
      <div className="field-label">
        <span>复盘笔记</span>
        <AutoSaved />
      </div>
      <textarea
        className="inspector-input"
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="记录判断依据、待验证点或下一步排查动作..."
      />
    </div>
  );
}

function EventDetailFields({
  event,
  sliceText,
  note,
  onNoteChange,
}: {
  event: TimelineEvent;
  sliceText: string;
  note: string;
  onNoteChange: (value: string) => void;
}) {
  const sourceMeta = SOURCE_META[event.sourceType];
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[22px] font-bold leading-none tracking-tight text-slate-50">
          {event.timestamp}
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-bold"
          style={{
            color: sourceMeta.color,
            backgroundColor: sourceMeta.bg,
            borderColor: `${sourceMeta.color}35`,
          }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: sourceMeta.color }}
          />
          {sourceMeta.label} · {event.sourceLabel}
        </span>
      </div>

      <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-2 text-[10.5px] text-slate-400">
        <Clock3 size={12} className="shrink-0 text-cyan-300/70" />
        <span className="truncate">{sliceText}</span>
      </div>

      <div>
        <div className="field-label">
          <span>事件摘要</span>
          <span className="font-mono text-[9px] normal-case tracking-normal text-slate-600">
            {event.id}
          </span>
        </div>
        <h3 className="text-[14px] font-bold leading-snug tracking-tight text-slate-50">
          {event.title}
        </h3>
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
          {event.summary}
        </p>
      </div>

      <NoteField value={note} onChange={onNoteChange} rows={4} />

      <div className="inspector-divider" />

      <details className="raw-details">
        <summary>
          <ChevronRight size={14} className="raw-chevron" />
          <FileText size={13} />
          原始日志与截图占位
          <span className="ml-auto font-mono text-[9px] font-medium tracking-wide text-slate-600">
            RAW · {event.sourceType.toUpperCase()}
          </span>
        </summary>
        <div className="raw-body">
          {event.rawLog ? (
            <pre className="raw-log scroll-slim">{event.rawLog}</pre>
          ) : (
            <div className="text-[11px] text-slate-500">暂无原始日志片段。</div>
          )}
          {event.screenshotHint ? (
            <div className="raw-shot">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-cyan-300/20 bg-cyan-400/[0.08] text-cyan-300">
                <ImageIcon size={16} />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-slate-300">
                  截图占位
                </div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                  {event.screenshotHint}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-white/10 px-3 py-2 text-[10.5px] leading-relaxed text-slate-600">
              本条事件没有截图附件。v1 仅保留占位，不加载真实图片。
            </div>
          )}
        </div>
      </details>
    </>
  );
}

function RelatedEdges({
  nodeId,
  workspace,
  nodeMap,
  eventMap,
}: {
  nodeId: string;
  workspace: CaseWorkspace;
  nodeMap: Map<string, CanvasNode>;
  eventMap: Map<string, TimelineEvent>;
}) {
  const related = workspace.edges.filter(
    (edge) => edge.source === nodeId || edge.target === nodeId,
  );
  const labelOf = (node: CanvasNode | undefined) => {
    if (!node) return '未知节点';
    if (node.nodeType === 'event') {
      return eventMap.get(node.eventId)?.title ?? '未知事件';
    }
    return node.title.trim() || '未命名节点';
  };
  return (
    <div>
      <div className="field-label">
        <span>关联连线</span>
        <span className="font-mono text-[9px] normal-case tracking-normal text-slate-600">
          {related.length}
        </span>
      </div>
      {related.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-[11px] leading-relaxed text-slate-500">
          暂无连线。从节点右侧锚点按住拖到另一个节点，即可建立有向关系。
        </div>
      ) : (
        <div className="space-y-1.5">
          {related.map((edge) => {
            const meta = RELATION_META[edge.relation];
            const isOutgoing = edge.source === nodeId;
            const other = nodeMap.get(isOutgoing ? edge.target : edge.source);
            return (
              <div
                key={edge.id}
                className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-[11px]"
              >
                <span className="shrink-0 font-mono text-[9px] font-semibold uppercase text-slate-600">
                  {isOutgoing ? 'OUT' : 'IN'}
                </span>
                <span
                  className="relation-dot shrink-0"
                  style={{ color: meta.color, backgroundColor: meta.color }}
                />
                <span className="shrink-0 font-semibold" style={{ color: meta.color }}>
                  {meta.label}
                </span>
                <ArrowRight size={11} className="shrink-0 text-slate-600" />
                <span className="min-w-0 flex-1 truncate text-slate-300">
                  {labelOf(other)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NodeRefBlock({
  label,
  node,
  eventMap,
}: {
  label: string;
  node: CanvasNode;
  eventMap: Map<string, TimelineEvent>;
}) {
  const title =
    node.nodeType === 'event'
      ? eventMap.get(node.eventId)?.title ?? '未知事件'
      : node.title.trim() || '未命名节点';
  const typeCode =
    node.nodeType === 'event' ? 'E' : node.nodeType === 'hypothesis' ? 'H' : 'C';
  const tone =
    node.nodeType === 'event'
      ? 'border-sky-300/25 bg-sky-400/10 text-sky-200'
      : node.nodeType === 'hypothesis'
        ? 'border-emerald-300/25 bg-emerald-400/10 text-emerald-200'
        : 'border-amber-300/25 bg-amber-400/10 text-amber-200';
  const sub =
    node.nodeType === 'event'
      ? `${eventMap.get(node.eventId)?.timestamp ?? '--:--:--'} · ${eventMap.get(node.eventId)?.sourceLabel ?? '时间线证据'}`
      : node.nodeType === 'hypothesis'
        ? `假设卡 · ${STATUS_META[node.status].label}`
        : '结论卡';
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
      <span
        className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border font-mono text-[11px] font-bold ${tone}`}
      >
        {typeCode}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-600">
          {label}
        </div>
        <div className="mt-0.5 truncate text-[12px] font-semibold text-slate-100">
          {title}
        </div>
        <div className="mt-0.5 truncate text-[10px] text-slate-500">{sub}</div>
      </div>
    </div>
  );
}

export function Inspector({
  caseDef,
  workspace,
  selection,
  onClose,
  onUpdateNodeFields,
  onUpdateLooseEventNote,
  onAddEvent,
  onRemoveEventNode,
  onDeleteNodes,
  onUpdateEdgeRelation,
  onDeleteEdge,
}: InspectorProps) {
  const nodeMap = new Map(workspace.nodes.map((node) => [node.id, node]));
  const eventMap = new Map(caseDef.events.map((event) => [event.id, event]));
  const sliceMap = new Map(caseDef.slices.map((slice) => [slice.id, slice]));

  const activeEdge = selection.edgeId
    ? workspace.edges.find((edge) => edge.id === selection.edgeId)
    : undefined;
  const looseEvent = selection.eventId
    ? eventMap.get(selection.eventId)
    : undefined;
  const selectedNodes = selection.nodeIds
    .map((id) => nodeMap.get(id))
    .filter((node): node is CanvasNode => Boolean(node));
  const singleNode = selectedNodes.length === 1 ? selectedNodes[0] : undefined;

  if (!activeEdge && !looseEvent && selectedNodes.length === 0) return null;

  let header: ReactNode = null;
  let body: ReactNode = null;
  let footer: ReactNode = null;

  if (activeEdge) {
    const source = nodeMap.get(activeEdge.source);
    const target = nodeMap.get(activeEdge.target);
    const meta = RELATION_META[activeEdge.relation];
    header = (
      <DrawerHeader
        eyebrow="EDGE / RELATION"
        title="有向连线详情"
        icon={<ArrowRight size={15} />}
        onClose={onClose}
      />
    );
    body = (
      <>
        {source && target ? (
          <div
            className="space-y-2 rounded-xl border p-3"
            style={{
              borderColor: `${meta.color}38`,
              background: `linear-gradient(180deg, ${meta.color}0d, rgba(6,12,20,0.35))`,
            }}
          >
            <NodeRefBlock label="来源 · SOURCE" node={source} eventMap={eventMap} />
            <div className="flex items-center gap-2 px-2">
              <span
                className="h-px flex-1"
                style={{
                  background: `linear-gradient(90deg, transparent, ${meta.color}66)`,
                }}
              />
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold"
                style={{
                  color: meta.color,
                  borderColor: `${meta.color}55`,
                  backgroundColor: `${meta.color}14`,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: meta.color,
                    boxShadow: `0 0 7px ${meta.color}`,
                  }}
                />
                {meta.en} · {meta.label}
              </span>
              <span
                className="h-px flex-1"
                style={{
                  background: `linear-gradient(90deg, ${meta.color}66, transparent)`,
                }}
              />
            </div>
            <NodeRefBlock label="目标 · TARGET" node={target} eventMap={eventMap} />
          </div>
        ) : (
          <div className="rounded-xl border border-rose-300/20 bg-rose-400/[0.06] px-3 py-2.5 text-[11.5px] text-rose-200">
            连线端点缺失，建议删除该连线后重新连接。
          </div>
        )}

        <div>
          <div className="field-label">
            <span>关系语义 / RELATION</span>
            <AutoSaved />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {RELATION_TYPES.map((relation) => {
              const relMeta = RELATION_META[relation];
              const active = activeEdge.relation === relation;
              return (
                <button
                  key={relation}
                  type="button"
                  aria-pressed={active}
                  className="relation-option"
                  style={
                    active
                      ? {
                          color: relMeta.color,
                          borderColor: `${relMeta.color}66`,
                          backgroundColor: `${relMeta.color}14`,
                          boxShadow: `0 0 0 1px ${relMeta.color}22`,
                        }
                      : undefined
                  }
                  onClick={() => onUpdateEdgeRelation(activeEdge.id, relation)}
                >
                  <span
                    className="relation-dot"
                    style={{ color: relMeta.color, backgroundColor: relMeta.color }}
                  />
                  <span>{relMeta.label}</span>
                  <small>{relMeta.en}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-[11px] leading-relaxed text-slate-500">
          <Info size={13} className="-mt-0.5 mr-1 inline text-cyan-300/70" />
          关系类型会同步更新画布上的箭头颜色与虚线样式，并写入 Markdown
          复盘。按 Delete 可快速删除当前连线。
        </div>
      </>
    );
    footer = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-slate-500">删除后不可撤销</span>
        <button
          type="button"
          className="btn-danger btn-sm"
          onClick={() => onDeleteEdge(activeEdge.id)}
        >
          <Trash2 size={13} />
          删除连线
        </button>
      </div>
    );
  } else if (looseEvent && selectedNodes.length === 0) {
    const slice = sliceMap.get(looseEvent.sliceId);
    const sliceText = slice
      ? `S${slice.order} · ${sliceRangeLabel(
          caseDef,
          slice.startMinute,
          slice.endMinute,
        )} · ${slice.title}`
      : '未归属切片';
    header = (
      <DrawerHeader
        eyebrow="TIMELINE EVENT"
        title="时间线事件详情"
        icon={<FileText size={15} />}
        onClose={onClose}
      />
    );
    body = (
      <EventDetailFields
        event={looseEvent}
        sliceText={sliceText}
        note={workspace.looseEventNotes[looseEvent.id] ?? ''}
        onNoteChange={(value) => onUpdateLooseEventNote(looseEvent.id, value)}
      />
    );
    footer = (
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] leading-snug text-slate-500">
          尚未加入画布
          <br />
          加入后会作为证据节点出现
        </span>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={() => onAddEvent(looseEvent.id)}
        >
          <Plus size={14} strokeWidth={2.4} />
          加入画布
        </button>
      </div>
    );
  } else if (singleNode && singleNode.nodeType === 'event') {
    const event = eventMap.get(singleNode.eventId);
    const slice = event ? sliceMap.get(event.sliceId) : undefined;
    const sliceText = slice
      ? `S${slice.order} · ${sliceRangeLabel(
          caseDef,
          slice.startMinute,
          slice.endMinute,
        )} · ${slice.title}`
      : '未归属切片';
    header = (
      <DrawerHeader
        eyebrow="EVIDENCE NODE"
        title={`${NODE_TYPE_LABEL.event} · 已入画布`}
        icon={<FileText size={15} />}
        onClose={onClose}
      />
    );
    body = event ? (
      <>
        <EventDetailFields
          event={event}
          sliceText={sliceText}
          note={singleNode.note}
          onNoteChange={(value) =>
            onUpdateNodeFields(singleNode.id, { note: value })
          }
        />
        <RelatedEdges
          nodeId={singleNode.id}
          workspace={workspace}
          nodeMap={nodeMap}
          eventMap={eventMap}
        />
      </>
    ) : (
      <div className="rounded-xl border border-rose-300/20 bg-rose-400/[0.06] px-3 py-2.5 text-[11.5px] text-rose-200">
        未找到该证据节点对应的时间线事件。
      </div>
    );
    footer = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] leading-snug text-slate-500">
          移出画布后，事件与笔记保留在时间线
        </span>
        <button
          type="button"
          className="btn-danger btn-sm shrink-0"
          onClick={() => onRemoveEventNode(singleNode.id)}
        >
          <Trash2 size={13} />
          移出画布
        </button>
      </div>
    );
  } else if (singleNode && singleNode.nodeType === 'hypothesis') {
    const statusMeta = STATUS_META[singleNode.status];
    header = (
      <DrawerHeader
        eyebrow="HYPOTHESIS NODE"
        title={NODE_TYPE_LABEL.hypothesis}
        icon={<FlaskConical size={15} />}
        toneClass="border-white/10 bg-white/[0.05] text-emerald-300"
        onClose={onClose}
      />
    );
    body = (
      <>
        <div>
          <div className="field-label">
            <span>验证状态 / STATUS</span>
            <AutoSaved />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STATUS_ORDER.map((status) => {
              const meta = STATUS_META[status];
              const active = singleNode.status === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  className="status-option"
                  style={
                    active
                      ? {
                          color: meta.color,
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                          boxShadow: `0 0 0 1px ${meta.border}`,
                        }
                      : undefined
                  }
                  onClick={() =>
                    onUpdateNodeFields(singleNode.id, { status })
                  }
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: meta.color,
                      boxShadow: active ? `0 0 7px ${meta.color}` : 'none',
                      opacity: active ? 1 : 0.6,
                    }}
                  />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="field-label" htmlFor="inspector-hyp-title">
            <span>假设标题</span>
            <span className="font-mono text-[9px] normal-case tracking-normal text-slate-600">
              {statusMeta.en}
            </span>
          </label>
          <input
            id="inspector-hyp-title"
            className="inspector-input font-semibold"
            value={singleNode.title}
            onChange={(event) =>
              onUpdateNodeFields(singleNode.id, { title: event.target.value })
            }
            placeholder="用一句话写出可验证的假设"
          />
        </div>

        <div>
          <label className="field-label" htmlFor="inspector-hyp-summary">
            <span>摘要与验证标准</span>
          </label>
          <textarea
            id="inspector-hyp-summary"
            className="inspector-input"
            rows={3}
            value={singleNode.summary}
            onChange={(event) =>
              onUpdateNodeFields(singleNode.id, { summary: event.target.value })
            }
            placeholder="说明因果机制，以及哪些证据会支持或反驳它..."
          />
        </div>

        <NoteField
          value={singleNode.note}
          onChange={(value) =>
            onUpdateNodeFields(singleNode.id, { note: value })
          }
          rows={4}
        />

        <div className="inspector-divider" />

        <RelatedEdges
          nodeId={singleNode.id}
          workspace={workspace}
          nodeMap={nodeMap}
          eventMap={eventMap}
        />
      </>
    );
    footer = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] leading-snug text-slate-500">
          删除节点会同时移除关联连线
        </span>
        <button
          type="button"
          className="btn-danger btn-sm shrink-0"
          onClick={() => onDeleteNodes([singleNode.id])}
        >
          <Trash2 size={13} />
          删除假设卡
        </button>
      </div>
    );
  } else if (singleNode && singleNode.nodeType === 'conclusion') {
    header = (
      <DrawerHeader
        eyebrow="CONCLUSION NODE"
        title={NODE_TYPE_LABEL.conclusion}
        icon={<Gavel size={15} />}
        toneClass="border-amber-300/25 bg-amber-400/10 text-amber-300"
        onClose={onClose}
      />
    );
    body = (
      <>
        <div>
          <label className="field-label" htmlFor="inspector-conc-title">
            <span>结论标题</span>
            <AutoSaved />
          </label>
          <input
            id="inspector-conc-title"
            className="inspector-input font-semibold"
            value={singleNode.title}
            onChange={(event) =>
              onUpdateNodeFields(singleNode.id, { title: event.target.value })
            }
            placeholder="写下一句可被证据支撑的结论"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="inspector-conc-summary">
            <span>结论摘要</span>
          </label>
          <textarea
            id="inspector-conc-summary"
            className="inspector-input"
            rows={3}
            value={singleNode.summary}
            onChange={(event) =>
              onUpdateNodeFields(singleNode.id, { summary: event.target.value })
            }
            placeholder="概括因果链，以及验证结论成立的关键观察..."
          />
        </div>
        <NoteField
          value={singleNode.note}
          onChange={(value) =>
            onUpdateNodeFields(singleNode.id, { note: value })
          }
          rows={4}
        />

        <div className="inspector-divider" />

        <RelatedEdges
          nodeId={singleNode.id}
          workspace={workspace}
          nodeMap={nodeMap}
          eventMap={eventMap}
        />
      </>
    );
    footer = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] leading-snug text-slate-500">
          删除节点会同时移除关联连线
        </span>
        <button
          type="button"
          className="btn-danger btn-sm shrink-0"
          onClick={() => onDeleteNodes([singleNode.id])}
        >
          <Trash2 size={13} />
          删除结论卡
        </button>
      </div>
    );
  } else if (selectedNodes.length > 1) {
    header = (
      <DrawerHeader
        eyebrow="MULTI SELECT"
        title={`已选择 ${selectedNodes.length} 个节点`}
        icon={<Layers size={15} />}
        onClose={onClose}
      />
    );
    body = (
      <>
        <div className="space-y-1.5">
          {selectedNodes.map((node) => {
            const title =
              node.nodeType === 'event'
                ? eventMap.get(node.eventId)?.title ?? '未知事件'
                : node.title.trim() || '未命名节点';
            const typeLabel =
              node.nodeType === 'event'
                ? '证据'
                : node.nodeType === 'hypothesis'
                  ? '假设'
                  : '结论';
            const tone =
              node.nodeType === 'event'
                ? 'text-sky-300'
                : node.nodeType === 'hypothesis'
                  ? 'text-emerald-300'
                  : 'text-amber-300';
            return (
              <div
                key={node.id}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5"
              >
                <span
                  className={`shrink-0 font-mono text-[9.5px] font-bold uppercase tracking-wide ${tone}`}
                >
                  {typeLabel}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-200">
                  {title}
                </span>
              </div>
            );
          })}
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-[11px] leading-relaxed text-slate-500">
          <Info size={13} className="-mt-0.5 mr-1 inline text-cyan-300/70" />
          框选后可批量删除节点。按
          <span className="kbd mx-1">Delete</span>
          或点击下方按钮，所选节点及其关联连线会一并移除。
        </div>
      </>
    );
    footer = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-slate-500">
          {selectedNodes.length} 个节点将同时删除
        </span>
        <button
          type="button"
          className="btn-danger btn-sm shrink-0"
          onClick={() => onDeleteNodes(selectedNodes.map((node) => node.id))}
        >
          <Trash2 size={13} />
          删除所选节点
        </button>
      </div>
    );
  }

  return (
    <aside
      className="inspector-drawer absolute bottom-3 right-3 top-3 z-40 flex w-[362px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border border-white/[0.1]"
      aria-label="详情抽屉"
    >
      {header}
      <div className="scroll-slim flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {body}
      </div>
      {footer && (
        <footer className="border-t border-white/[0.07] bg-black/20 px-4 py-3">
          {footer}
        </footer>
      )}
    </aside>
  );
}
