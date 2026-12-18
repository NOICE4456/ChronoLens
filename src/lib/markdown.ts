import { SOURCE_META, STATUS_META, RELATION_META } from './constants';
import type {
  CanvasNode,
  CaseDefinition,
  CaseWorkspace,
  TimelineEvent,
} from '../types/chronolens';

function tableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
}

function inline(value: string): string {
  return value.replace(/\s*\n\s*/g, ' ').trim();
}

function mermaidLabel(value: string): string {
  return value.replace(/"/g, "'").replace(/\s*\n\s*/g, ' ').trim();
}

function eventNoteOf(
  eventId: string,
  workspace: CaseWorkspace,
): { note: string; nodeId?: string } {
  const node = workspace.nodes.find(
    (item) => item.nodeType === 'event' && item.eventId === eventId,
  );
  if (node) return { note: node.note.trim(), nodeId: node.id };
  return { note: (workspace.looseEventNotes[eventId] ?? '').trim() };
}

function formatLocalTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/**
 * 生成带时间锚点、假设/结论状态、连线关系表与 Mermaid 图的 Markdown 复盘。
 */
export function buildReviewMarkdown(
  caseDef: CaseDefinition,
  workspace: CaseWorkspace,
  recording: boolean,
  now = new Date(),
): string {
  const eventMap = new Map<string, TimelineEvent>(
    caseDef.events.map((event) => [event.id, event]),
  );
  const sliceMap = new Map(caseDef.slices.map((slice) => [slice.id, slice]));
  const nodeMap = new Map(workspace.nodes.map((node) => [node.id, node]));
  const placedEventNodes = workspace.nodes.filter(
    (node) => node.nodeType === 'event',
  );

  const titleOf = (node: CanvasNode): string => {
    if (node.nodeType === 'event') {
      return eventMap.get(node.eventId)?.title ?? '未知事件';
    }
    return node.title;
  };
  const typeTag = (node: CanvasNode): string => {
    if (node.nodeType === 'event') {
      const event = eventMap.get(node.eventId);
      return `E · ${event?.timestamp ?? '--:--:--'}`;
    }
    if (node.nodeType === 'hypothesis') return 'H · 假设';
    return 'C · 结论';
  };
  const displayRef = (node: CanvasNode): string =>
    `[${typeTag(node)}] ${tableCell(titleOf(node))}`;
  const typePrefix = (node: CanvasNode): string =>
    node.nodeType === 'event' ? 'E' : node.nodeType === 'hypothesis' ? 'H' : 'C';

  const lines: string[] = [];
  lines.push(`# ChronoLens 复盘 · ${caseDef.title}`);
  lines.push('');
  lines.push(`> Case：\`${caseDef.code}\` · ${caseDef.subtitle}`);
  lines.push(
    `> 导出时间：${formatLocalTime(now)} · 记录状态：${
      recording ? 'Mock Recording' : 'Paused'
    }`,
  );
  lines.push(
    `> 概览：${workspace.nodes.length} 个画布节点 · ${workspace.edges.length} 条连线 · ${placedEventNodes.length}/${caseDef.events.length} 个时间线事件已入画布`,
  );
  lines.push('');
  lines.push('## 1. 结论与假设');
  lines.push('');
  lines.push('### 结论卡');
  lines.push('');
  const conclusions = workspace.nodes.filter(
    (node) => node.nodeType === 'conclusion',
  );
  if (conclusions.length === 0) {
    lines.push('_暂无结论卡。_');
  } else {
    for (const node of conclusions) {
      if (node.nodeType !== 'conclusion') continue;
      lines.push(`- **${inline(node.title)}**`);
      lines.push(`  - 摘要：${inline(node.summary) || '—'}`);
      lines.push(`  - 笔记：${inline(node.note) || '—'}`);
    }
  }
  lines.push('');
  lines.push('### 假设卡状态');
  lines.push('');
  const hypotheses = workspace.nodes.filter(
    (node) => node.nodeType === 'hypothesis',
  );
  if (hypotheses.length === 0) {
    lines.push('_暂无假设卡。_');
  } else {
    lines.push('| 假设 | 状态 | 摘要 | 复盘笔记 |');
    lines.push('| --- | --- | --- | --- |');
    for (const node of hypotheses) {
      if (node.nodeType !== 'hypothesis') continue;
      lines.push(
        `| ${tableCell(node.title)} | ${STATUS_META[node.status].label} \`${
          node.status
        }\` | ${tableCell(node.summary) || '—'} | ${tableCell(node.note) || '—'} |`,
      );
    }
  }
  lines.push('');
  lines.push('## 2. 连线关系');
  lines.push('');
  if (workspace.edges.length === 0) {
    lines.push('_画布上暂无连线。_');
  } else {
    lines.push('| 来源 | 关系 | 目标 |');
    lines.push('| --- | --- | --- |');
    for (const edge of workspace.edges) {
      const source = nodeMap.get(edge.source);
      const target = nodeMap.get(edge.target);
      if (!source || !target) continue;
      const meta = RELATION_META[edge.relation];
      lines.push(
        `| ${displayRef(source)} | \`${meta.en}\` ${meta.label} | ${displayRef(target)} |`,
      );
    }
    lines.push('');
    lines.push('```mermaid');
    lines.push('flowchart LR');
    const nodeVar = new Map<string, string>();
    workspace.nodes.forEach((node, index) => {
      const id = `n${index}`;
      nodeVar.set(node.id, id);
      const label = mermaidLabel(`[${typePrefix(node)}] ${titleOf(node)}`);
      lines.push(`  ${id}["${label}"]`);
    });
    for (const edge of workspace.edges) {
      const from = nodeVar.get(edge.source);
      const to = nodeVar.get(edge.target);
      if (!from || !to) continue;
      const arrow =
        edge.relation === 'contradicts'
          ? '-.->'
          : edge.relation === 'causes'
            ? '==>'
            : '-->';
      lines.push(`  ${from} ${arrow}|${edge.relation}| ${to}`);
    }
    lines.push('```');
  }
  lines.push('');
  lines.push('## 3. 时间锚点');
  lines.push('');
  const sortedEvents = [...caseDef.events].sort(
    (a, b) => a.offsetMinute - b.offsetMinute,
  );
  for (const event of sortedEvents) {
    const slice = sliceMap.get(event.sliceId);
    const sourceMeta = SOURCE_META[event.sourceType];
    const { note, nodeId } = eventNoteOf(event.id, workspace);
    const placement = nodeId ? `已入画布（\`${nodeId}\`）` : '未入画布';
    lines.push(
      `- **${event.timestamp}** · \`S${slice?.order ?? '?'} ${slice?.title ?? ''}\` · ${
        sourceMeta.label
      }/${event.sourceLabel} · **${inline(event.title)}** · ${placement}`,
    );
    lines.push(`  - 摘要：${inline(event.summary) || '—'}`);
    if (note) {
      lines.push(`  - 笔记：${inline(note)}`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('_由 ChronoLens v1 前端原型生成 · 仅使用当前本地 Mock 数据_');
  lines.push('');
  return lines.join('\n');
}
