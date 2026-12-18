import { NODE_HEIGHT, NODE_WIDTH, WORLD_HEIGHT, WORLD_WIDTH } from './constants';
import type { CanvasNode, HandleSide, Viewport } from '../types/chronolens';

export interface Point {
  x: number;
  y: number;
}

export function getNodeHeight(node: CanvasNode): number {
  return NODE_HEIGHT[node.nodeType];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function getHandlePoint(node: CanvasNode, side: HandleSide): Point {
  const w = NODE_WIDTH;
  const h = getNodeHeight(node);
  switch (side) {
    case 'top':
      return { x: node.x + w / 2, y: node.y };
    case 'right':
      return { x: node.x + w, y: node.y + h / 2 };
    case 'bottom':
      return { x: node.x + w / 2, y: node.y + h };
    case 'left':
      return { x: node.x, y: node.y + h / 2 };
  }
}

function handleNormal(side: HandleSide): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

export interface CurveGeometry {
  d: string;
  mid: Point;
  p1: Point;
  p2: Point;
}

export function computeCurve(
  p1: Point,
  p2: Point,
  sourceHandle: HandleSide,
  targetHandle: HandleSide,
): CurveGeometry {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);
  let offset = clamp(dist * 0.36, 36, 136);

  const horizontalFacing =
    (sourceHandle === 'right' && targetHandle === 'left') ||
    (sourceHandle === 'left' && targetHandle === 'right');
  const verticalFacing =
    (sourceHandle === 'bottom' && targetHandle === 'top') ||
    (sourceHandle === 'top' && targetHandle === 'bottom');

  if (horizontalFacing) {
    offset = Math.min(offset, Math.max(22, Math.abs(dx) * 0.5));
  }
  if (verticalFacing) {
    offset = Math.min(offset, Math.max(22, Math.abs(dy) * 0.5));
  }

  const n1 = handleNormal(sourceHandle);
  const n2 = handleNormal(targetHandle);
  const c1 = { x: p1.x + n1.x * offset, y: p1.y + n1.y * offset };
  const c2 = { x: p2.x + n2.x * offset, y: p2.y + n2.y * offset };

  const mid = {
    x:
      0.125 * p1.x +
      0.375 * c1.x +
      0.375 * c2.x +
      0.125 * p2.x,
    y:
      0.125 * p1.y +
      0.375 * c1.y +
      0.375 * c2.y +
      0.125 * p2.y,
  };

  return {
    d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
    mid,
    p1,
    p2,
  };
}

export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  viewport: Viewport,
): Point {
  return {
    x: (clientX - rect.left - viewport.x) / viewport.zoom,
    y: (clientY - rect.top - viewport.y) / viewport.zoom,
  };
}

export function findOpenSpot(
  nodes: CanvasNode[],
  preferred: Point,
  width: number,
  height: number,
  gap = 18,
): Point {
  const maxX = WORLD_WIDTH - width - 8;
  const maxY = WORLD_HEIGHT - height - 8;
  const baseX = clamp(preferred.x, 8, maxX);
  const baseY = clamp(preferred.y, 8, maxY);
  const stepX = width + 28;
  const stepY = Math.max(172, height + 24);
  const isFree = (x: number, y: number) =>
    !nodes.some((node) => {
      const nodeHeight = getNodeHeight(node);
      return (
        x < node.x + NODE_WIDTH + gap &&
        x + width + gap > node.x &&
        y < node.y + nodeHeight + gap &&
        y + height + gap > node.y
      );
    });
  if (isFree(baseX, baseY)) return { x: baseX, y: baseY };

  for (let ring = 1; ring <= 10; ring += 1) {
    const cells: Array<[number, number]> = [];
    for (let gy = -ring; gy <= ring; gy += 1) {
      for (let gx = -ring; gx <= ring; gx += 1) {
        if (Math.max(Math.abs(gx), Math.abs(gy)) === ring) {
          cells.push([gx, gy]);
        }
      }
    }
    cells.sort(
      (a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]),
    );
    for (const [gx, gy] of cells) {
      const x = clamp(baseX + gx * stepX, 8, maxX);
      const y = clamp(baseY + gy * stepY, 8, maxY);
      if (isFree(x, y)) return { x, y };
    }
  }
  return { x: baseX, y: baseY };
}

export function nearestHandleSide(
  node: CanvasNode,
  worldPoint: Point,
): HandleSide {
  const cx = node.x + NODE_WIDTH / 2;
  const cy = node.y + getNodeHeight(node) / 2;
  const dx = worldPoint.x - cx;
  const dy = worldPoint.y - cy;
  if (Math.abs(dx) / NODE_WIDTH > Math.abs(dy) / getNodeHeight(node)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'bottom' : 'top';
}
