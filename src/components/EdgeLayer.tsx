import type { CSSProperties } from 'react';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  RELATION_META,
  RELATION_TYPES,
} from '../lib/constants';
import { computeCurve } from '../lib/geometry';
import type { CanvasEdge, CanvasNode } from '../types/chronolens';

interface EdgeLayerProps {
  edges: CanvasEdge[];
  nodeMap: Map<string, CanvasNode>;
  selectedEdgeId: string | null;
  linkedEdgeIds: Set<string>;
  linkActive: boolean;
  worldWidth: number;
  worldHeight: number;
  onSelectEdge: (edgeId: string) => void;
}

interface RenderedEdge {
  edge: CanvasEdge;
  color: string;
  d: string;
  midX: number;
  midY: number;
}

export function EdgeLayer({
  edges,
  nodeMap,
  selectedEdgeId,
  linkedEdgeIds,
  linkActive,
  worldWidth,
  worldHeight,
  onSelectEdge,
}: EdgeLayerProps) {
  const rendered: RenderedEdge[] = [];
  for (const edge of edges) {
    const source = nodeMap.get(edge.source);
    const target = nodeMap.get(edge.target);
    if (!source || !target) continue;
    const p1 = {
      x: source.x + (edge.sourceHandle === 'right' ? NODE_WIDTH : edge.sourceHandle === 'left' ? 0 : NODE_WIDTH / 2),
      y:
        source.y +
        (edge.sourceHandle === 'bottom'
          ? NODE_HEIGHT[source.nodeType]
          : edge.sourceHandle === 'top'
            ? 0
            : NODE_HEIGHT[source.nodeType] / 2),
    };
    const p2 = {
      x: target.x + (edge.targetHandle === 'right' ? NODE_WIDTH : edge.targetHandle === 'left' ? 0 : NODE_WIDTH / 2),
      y:
        target.y +
        (edge.targetHandle === 'bottom'
          ? NODE_HEIGHT[target.nodeType]
          : edge.targetHandle === 'top'
            ? 0
            : NODE_HEIGHT[target.nodeType] / 2),
    };
    const curve = computeCurve(p1, p2, edge.sourceHandle, edge.targetHandle);
    rendered.push({
      edge,
      color: RELATION_META[edge.relation].color,
      d: curve.d,
      midX: curve.mid.x,
      midY: curve.mid.y,
    });
  }

  return (
    <>
      <svg
        className="pointer-events-none absolute left-0 top-0"
        width={worldWidth}
        height={worldHeight}
        viewBox={`0 0 ${worldWidth} ${worldHeight}`}
        aria-hidden="true"
      >
        <defs>
          {RELATION_TYPES.map((relation) => (
            <marker
              key={relation}
              id={`arrow-${relation}`}
              viewBox="0 0 12 12"
              markerWidth="12"
              markerHeight="12"
              refX="10"
              refY="6"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M 1 1.4 L 10 6 L 1 10.6 L 3.2 6 Z"
                fill={RELATION_META[relation].color}
              />
            </marker>
          ))}
        </defs>

        {rendered.map(({ edge, color, d }) => {
          const meta = RELATION_META[edge.relation];
          const isSelected = edge.id === selectedEdgeId;
          const isLinked = linkedEdgeIds.has(edge.id);
          const dimmed = linkActive && !isLinked && !isSelected;
          return (
            <g key={edge.id}>
              {isSelected && (
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={9}
                  strokeOpacity={0.2}
                  strokeLinecap="round"
                />
              )}
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={isSelected ? 2.5 : 2.1}
                strokeOpacity={dimmed ? 0.4 : isSelected ? 1 : 0.94}
                strokeLinecap="round"
                strokeDasharray={meta.dash}
                markerEnd={`url(#arrow-${edge.relation})`}
              />
              <path
                d={d}
                fill="none"
                stroke="transparent"
                strokeWidth={20}
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  onSelectEdge(edge.id);
                }}
              />
            </g>
          );
        })}
      </svg>

      {rendered.map(({ edge, color, midX, midY }) => {
        const meta = RELATION_META[edge.relation];
        const isSelected = edge.id === selectedEdgeId;
        const isLinked = linkedEdgeIds.has(edge.id);
        const dimmed = linkActive && !isLinked && !isSelected;
        const style = {
          left: midX,
          top: midY,
          '--edge-color': color,
        } as CSSProperties;
        return (
          <button
            key={`label-${edge.id}`}
            type="button"
            data-edge-label={edge.id}
            className={`edge-label ${isSelected ? 'is-selected' : ''} ${
              dimmed ? 'is-dimmed' : ''
            }`}
            style={style}
            title={`${meta.en} · ${meta.label}（点击选中，Delete 删除）`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelectEdge(edge.id);
            }}
          >
            <span className="edge-label-dot" />
            {meta.label}
          </button>
        );
      })}
    </>
  );
}
