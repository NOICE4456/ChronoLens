import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Layers, Maximize2, Minus, Plus, Scan } from 'lucide-react';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../lib/constants';
import {
  clamp,
  computeCurve,
  getHandlePoint,
  nearestHandleSide,
  screenToWorld,
  type Point,
} from '../lib/geometry';
import type {
  CaseDefinition,
  CaseWorkspace,
  HandleSide,
  SelectionState,
  Viewport,
} from '../types/chronolens';
import { EdgeLayer } from './EdgeLayer';
import { NodeCard } from './NodeCard';

export interface CanvasHandle {
  getCenterWorld: (reserveRight?: number) => Point;
  focusNode: (nodeId: string, reserveRight?: number) => void;
  revealWorldRect: (
    x: number,
    y: number,
    width: number,
    height: number,
    reserveRight?: number,
  ) => void;
  fitView: () => void;
}

interface CanvasProps {
  caseDef: CaseDefinition;
  workspace: CaseWorkspace;
  selection: SelectionState;
  disabled: boolean;
  fitSignal: number;
  timelineSeedNodeIds: Set<string>;
  timelineLinkedNodeIds: Set<string>;
  timelineLinkedEdgeIds: Set<string>;
  onSelectNode: (nodeId: string, additive?: boolean) => void;
  onSelectEdge: (edgeId: string) => void;
  onClearSelection: () => void;
  onBoxSelect: (nodeIds: string[]) => void;
  onUpdateNodePosition: (nodeId: string, x: number, y: number) => void;
  onConnect: (
    sourceId: string,
    sourceHandle: HandleSide,
    targetId: string,
    targetHandle: HandleSide,
  ) => void;
  onAddEventAt: (eventId: string, x: number, y: number) => void;
}

interface ConnectDraft {
  sourceId: string;
  sourceHandle: HandleSide;
  cursor: Point;
  target: { nodeId: string; handle: HandleSide } | null;
}

interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GestureHandlers {
  onMove: (event: PointerEvent) => void;
  onEnd: (event: PointerEvent) => void;
  onCancel?: (event: PointerEvent) => void;
}

const EVENT_MIME = 'application/x-chronolens-event';

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(
  {
    caseDef,
    workspace,
    selection,
    disabled,
    fitSignal,
    timelineSeedNodeIds,
    timelineLinkedNodeIds,
    timelineLinkedEdgeIds,
    onSelectNode,
    onSelectEdge,
    onClearSelection,
    onBoxSelect,
    onUpdateNodePosition,
    onConnect,
    onAddEventAt,
  },
  ref,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Viewport>({ x: 0, y: 0, zoom: 0.88 });
  const viewRef = useRef(view);
  viewRef.current = view;

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const [spacePressed, setSpacePressed] = useState(false);
  const [interaction, setInteraction] = useState<
    'idle' | 'pan' | 'node' | 'box' | 'connect'
  >('idle');
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [tool, setTool] = useState<'select' | 'box'>('select');
  const [draft, setDraft] = useState<ConnectDraft | null>(null);
  const [boxRect, setBoxRect] = useState<BoxRect | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const gestureCleanupRef = useRef<(() => void) | null>(null);

  const nodeMap = useMemo(
    () => new Map(workspace.nodes.map((node) => [node.id, node])),
    [workspace.nodes],
  );
  const eventMap = useMemo(
    () => new Map(caseDef.events.map((event) => [event.id, event])),
    [caseDef.events],
  );

  useEffect(() => {
    return () => {
      gestureCleanupRef.current?.();
    };
  }, []);

  const beginGesture = useCallback((handlers: GestureHandlers) => {
    gestureCleanupRef.current?.();
    let active = true;
    const detach = () => {
      active = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (gestureCleanupRef.current === detach) {
        gestureCleanupRef.current = null;
      }
    };
    const onMove = (event: PointerEvent) => {
      if (active) handlers.onMove(event);
    };
    const onUp = (event: PointerEvent) => {
      if (!active) return;
      detach();
      handlers.onEnd(event);
    };
    const onCancel = (event: PointerEvent) => {
      if (!active) return;
      detach();
      (handlers.onCancel ?? handlers.onEnd)(event);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    gestureCleanupRef.current = detach;
  }, []);

  const fitView = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (width <= 0 || height <= 0) return;
    const nodes = workspaceRef.current.nodes;
    if (nodes.length === 0) {
      setView({ x: Math.round(width / 2), y: Math.round(height / 2), zoom: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + NODE_WIDTH);
      maxY = Math.max(maxY, node.y + NODE_HEIGHT[node.nodeType]);
    }
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const padLeft = 64;
    const padRight = 72;
    const padTop = 112;
    const padBottom = 82;
    const availW = Math.max(180, width - padLeft - padRight);
    const availH = Math.max(160, height - padTop - padBottom);
    const zoom = clamp(Math.min(availW / bw, availH / bh), 0.34, 1.0);
    const x = padLeft + (availW - bw * zoom) / 2 - minX * zoom;
    const y = padTop + (availH - bh * zoom) / 2 - minY * zoom;
    setView({ x, y, zoom });
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => fitView());
    return () => window.cancelAnimationFrame(frame);
  }, [caseDef.id, fitSignal, fitView]);

  const getCenterWorld = useCallback((reserveRight = 0): Point => {
    const el = viewportRef.current;
    if (!el) return { x: 420, y: 320 };
    const width = el.clientWidth;
    const height = el.clientHeight;
    const usableW = Math.max(260, width - Math.min(reserveRight, width * 0.48));
    const current = viewRef.current;
    return {
      x: (usableW / 2 - current.x) / current.zoom,
      y: (height / 2 + 6 - current.y) / current.zoom,
    };
  }, []);

  const focusNode = useCallback((nodeId: string, reserveRight = 380) => {
    const el = viewportRef.current;
    if (!el) return;
    const node = workspaceRef.current.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    const usableW = Math.max(260, width - Math.min(reserveRight, width * 0.48));
    const current = viewRef.current;
    const zoom = clamp(current.zoom < 0.72 ? 0.86 : current.zoom, 0.55, 1.08);
    const cx = node.x + NODE_WIDTH / 2;
    const cy = node.y + NODE_HEIGHT[node.nodeType] / 2;
    setView({
      zoom,
      x: usableW / 2 - cx * zoom,
      y: height / 2 + 4 - cy * zoom,
    });
  }, []);

  const revealWorldRect = useCallback(
    (
      x: number,
      y: number,
      width: number,
      height: number,
      reserveRight = 384,
    ) => {
      const el = viewportRef.current;
      if (!el) return;
      const viewW = el.clientWidth;
      const viewH = el.clientHeight;
      if (viewW <= 0 || viewH <= 0) return;
      const current = viewRef.current;
      const reserve = Math.min(reserveRight, viewW * 0.48);
      const safeLeft = 26;
      const safeRight = Math.max(safeLeft + 140, viewW - reserve - 22);
      const safeTop = 86;
      const safeBottom = Math.max(safeTop + 120, viewH - 56);
      const safeW = safeRight - safeLeft;
      const safeH = safeBottom - safeTop;

      let zoom = current.zoom;
      if (width * zoom > safeW || height * zoom > safeH) {
        zoom = clamp(
          Math.min(current.zoom, safeW / width, safeH / height),
          0.34,
          current.zoom,
        );
      }
      const cx = x + width / 2;
      const cy = y + height / 2;
      const halfW = (width * zoom) / 2;
      const halfH = (height * zoom) / 2;
      const screenCx = clamp(
        current.x + cx * current.zoom,
        safeLeft + halfW,
        safeRight - halfW,
      );
      const screenCy = clamp(
        current.y + cy * current.zoom,
        safeTop + halfH,
        safeBottom - halfH,
      );
      const nextX = screenCx - cx * zoom;
      const nextY = screenCy - cy * zoom;
      if (
        Math.abs(nextX - current.x) < 0.5 &&
        Math.abs(nextY - current.y) < 0.5 &&
        Math.abs(zoom - current.zoom) < 0.001
      ) {
        return;
      }
      setView({ zoom, x: nextX, y: nextY });
    },
    [],
  );

  useImperativeHandle(
    ref,
    () => ({ getCenterWorld, focusNode, revealWorldRect, fitView }),
    [getCenterWorld, focusNode, revealWorldRect, fitView],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (disabledRef.current) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const factor = Math.exp(-delta * 0.0014);
      setView((prev) => {
        const zoom = clamp(prev.zoom * factor, 0.32, 2.0);
        if (zoom === prev.zoom) return prev;
        const worldX = (mx - prev.x) / prev.zoom;
        const worldY = (my - prev.y) / prev.zoom;
        return {
          zoom,
          x: mx - worldX * zoom,
          y: my - worldY * zoom,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (disabled) {
      setSpacePressed(false);
      return;
    }
    const isEditableTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !isEditableTarget(event.target)) {
        event.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpacePressed(false);
    };
    const onBlur = () => setSpacePressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [disabled]);

  const zoomAtCenter = useCallback((factor: number) => {
    const el = viewportRef.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    setView((prev) => {
      const zoom = clamp(prev.zoom * factor, 0.32, 2.0);
      if (zoom === prev.zoom) return prev;
      const worldX = (width / 2 - prev.x) / prev.zoom;
      const worldY = (height / 2 - prev.y) / prev.zoom;
      return { zoom, x: width / 2 - worldX * zoom, y: height / 2 - worldY * zoom };
    });
  }, []);

  const zoomTo100 = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    setView((prev) => {
      const worldX = (width / 2 - prev.x) / prev.zoom;
      const worldY = (height / 2 - prev.y) / prev.zoom;
      return { zoom: 1, x: width / 2 - worldX, y: height / 2 - worldY };
    });
  }, []);

  const startPan = useCallback(
    (event: { clientX: number; clientY: number }) => {
      const startView = viewRef.current;
      const startX = event.clientX;
      const startY = event.clientY;
      setInteraction('pan');
      beginGesture({
        onMove: (moveEvent) => {
          setView({
            ...startView,
            x: startView.x + (moveEvent.clientX - startX),
            y: startView.y + (moveEvent.clientY - startY),
          });
        },
        onEnd: () => setInteraction('idle'),
        onCancel: () => setInteraction('idle'),
      });
    },
    [beginGesture],
  );

  const handleNodePointerDown = useCallback(
    (nodeId: string, event: ReactPointerEvent<HTMLDivElement>) => {
      if (disabledRef.current || event.button !== 0) return;
      const node = workspaceRef.current.nodes.find((item) => item.id === nodeId);
      if (!node) return;
      event.preventDefault();
      const additive = event.shiftKey;
      const startNodeX = node.x;
      const startNodeY = node.y;
      const startX = event.clientX;
      const startY = event.clientY;
      const zoom = viewRef.current.zoom;
      const nodeHeight = NODE_HEIGHT[node.nodeType];
      let moved = false;
      let selectionMade = false;
      setInteraction('node');
      beginGesture({
        onMove: (moveEvent) => {
          const dxScreen = moveEvent.clientX - startX;
          const dyScreen = moveEvent.clientY - startY;
          if (!moved && Math.hypot(dxScreen, dyScreen) > 3) {
            moved = true;
            setDraggingNodeId(nodeId);
          }
          if (!moved) return;
          if (!selectionMade) {
            selectionMade = true;
            onSelectNode(nodeId, additive);
          }
          onUpdateNodePosition(
            nodeId,
            clamp(startNodeX + dxScreen / zoom, 8, WORLD_WIDTH - NODE_WIDTH - 8),
            clamp(
              startNodeY + dyScreen / zoom,
              8,
              WORLD_HEIGHT - nodeHeight - 8,
            ),
          );
        },
        onEnd: () => {
          setDraggingNodeId(null);
          setInteraction('idle');
          if (!selectionMade) {
            onSelectNode(nodeId, additive);
            if (!additive) {
              revealWorldRect(node.x, node.y, NODE_WIDTH, nodeHeight);
            }
          } else if (!additive) {
            window.requestAnimationFrame(() => {
              const latest = workspaceRef.current.nodes.find(
                (item) => item.id === nodeId,
              );
              if (latest) {
                revealWorldRect(latest.x, latest.y, NODE_WIDTH, nodeHeight);
              }
            });
          }
        },
        onCancel: () => {
          setDraggingNodeId(null);
          setInteraction('idle');
        },
      });
    },
    [beginGesture, onSelectNode, onUpdateNodePosition, revealWorldRect],
  );

  const handleStartConnect = useCallback(
    (
      nodeId: string,
      side: HandleSide,
      event: ReactPointerEvent<HTMLButtonElement>,
    ) => {
      if (disabledRef.current || event.button !== 0) return;
      event.preventDefault();
      const source = workspaceRef.current.nodes.find((item) => item.id === nodeId);
      if (!source) return;
      const startPoint = getHandlePoint(source, side);

      const resolveTarget = (
        clientX: number,
        clientY: number,
        cursor: Point,
      ): { nodeId: string; handle: HandleSide } | null => {
        const under = document.elementFromPoint(clientX, clientY) as Element | null;
        const anchorEl = under?.closest('[data-anchor-node]') as HTMLElement | null;
        if (anchorEl) {
          const targetId = anchorEl.dataset.anchorNode;
          const targetSide = anchorEl.dataset.anchorSide as HandleSide | undefined;
          if (targetId && targetSide && targetId !== nodeId) {
            return { nodeId: targetId, handle: targetSide };
          }
        }
        const nodeEl = under?.closest('[data-node-id]') as HTMLElement | null;
        if (nodeEl) {
          const targetId = nodeEl.dataset.nodeId;
          if (targetId && targetId !== nodeId) {
            const targetNode = workspaceRef.current.nodes.find(
              (item) => item.id === targetId,
            );
            if (targetNode) {
              return { nodeId: targetId, handle: nearestHandleSide(targetNode, cursor) };
            }
          }
        }
        return null;
      };

      setInteraction('connect');
      setDraft({
        sourceId: nodeId,
        sourceHandle: side,
        cursor: startPoint,
        target: null,
      });

      beginGesture({
        onMove: (moveEvent) => {
          const el = viewportRef.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const cursor = screenToWorld(
            moveEvent.clientX,
            moveEvent.clientY,
            rect,
            viewRef.current,
          );
          const target = resolveTarget(moveEvent.clientX, moveEvent.clientY, cursor);
          setDraft({ sourceId: nodeId, sourceHandle: side, cursor, target });
        },
        onEnd: (upEvent) => {
          const el = viewportRef.current;
          let finalTarget: { nodeId: string; handle: HandleSide } | null = null;
          if (el) {
            const rect = el.getBoundingClientRect();
            const cursor = screenToWorld(
              upEvent.clientX,
              upEvent.clientY,
              rect,
              viewRef.current,
            );
            finalTarget = resolveTarget(upEvent.clientX, upEvent.clientY, cursor);
          }
          setDraft(null);
          setInteraction('idle');
          if (finalTarget) {
            onConnect(nodeId, side, finalTarget.nodeId, finalTarget.handle);
          }
        },
        onCancel: () => {
          setDraft(null);
          setInteraction('idle');
        },
      });
    },
    [beginGesture, onConnect],
  );

  const startBoxSelect = useCallback(
    (event: { clientX: number; clientY: number }) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const startX = clamp(event.clientX - rect.left, 0, rect.width);
      const startY = clamp(event.clientY - rect.top, 0, rect.height);
      const computeBox = (clientX: number, clientY: number): BoxRect => {
        const x = clamp(clientX - rect.left, 0, rect.width);
        const y = clamp(clientY - rect.top, 0, rect.height);
        return {
          x: Math.min(startX, x),
          y: Math.min(startY, y),
          w: Math.abs(x - startX),
          h: Math.abs(y - startY),
        };
      };
      setInteraction('box');
      setBoxRect({ x: startX, y: startY, w: 0, h: 0 });
      beginGesture({
        onMove: (moveEvent) => {
          setBoxRect(computeBox(moveEvent.clientX, moveEvent.clientY));
        },
        onEnd: (upEvent) => {
          const box = computeBox(upEvent.clientX, upEvent.clientY);
          setBoxRect(null);
          setInteraction('idle');
          if (box.w < 5 || box.h < 5) {
            onClearSelection();
            return;
          }
          const current = viewRef.current;
          const x1 = (box.x - current.x) / current.zoom;
          const y1 = (box.y - current.y) / current.zoom;
          const x2 = (box.x + box.w - current.x) / current.zoom;
          const y2 = (box.y + box.h - current.y) / current.zoom;
          const ids = workspaceRef.current.nodes
            .filter((node) => {
              const h = NODE_HEIGHT[node.nodeType];
              return (
                node.x < x2 &&
                node.x + NODE_WIDTH > x1 &&
                node.y < y2 &&
                node.y + h > y1
              );
            })
            .map((node) => node.id);
          onBoxSelect(ids);
        },
        onCancel: () => {
          setBoxRect(null);
          setInteraction('idle');
        },
      });
    },
    [beginGesture, onBoxSelect, onClearSelection],
  );

  const handleRootPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabledRef.current) return;
    const target = event.target as Element;
    if (target.closest('[data-canvas-ui]')) return;
    const isMiddle = event.button === 1;
    const isLeft = event.button === 0;
    if (isMiddle || (isLeft && spacePressed)) {
      event.preventDefault();
      startPan(event);
      return;
    }
    if (!isLeft) return;
    if (event.shiftKey || tool === 'box') {
      event.preventDefault();
      startBoxSelect(event);
      return;
    }
    onClearSelection();
    startPan(event);
  };

  const hasEventPayload = (dataTransfer: DataTransfer) =>
    Array.from(dataTransfer.types).includes(EVENT_MIME);

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (disabledRef.current || !hasEventPayload(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (disabledRef.current || !hasEventPayload(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasEventPayload(event.dataTransfer)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (disabledRef.current) return;
    const eventId =
      event.dataTransfer.getData(EVENT_MIME) ||
      event.dataTransfer.getData('text/plain');
    dragDepthRef.current = 0;
    setDragOver(false);
    if (!eventId || !eventMap.has(eventId)) return;
    event.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const world = screenToWorld(
      event.clientX,
      event.clientY,
      rect,
      viewRef.current,
    );
    onAddEventAt(
      eventId,
      clamp(world.x - NODE_WIDTH / 2, 8, WORLD_WIDTH - NODE_WIDTH - 8),
      clamp(
        world.y - NODE_HEIGHT.event / 2,
        8,
        WORLD_HEIGHT - NODE_HEIGHT.event - 8,
      ),
    );
  };

  const draftGeometry = (() => {
    if (!draft) return null;
    const source = nodeMap.get(draft.sourceId);
    if (!source) return null;
    const p1 = getHandlePoint(source, draft.sourceHandle);
    let p2 = draft.cursor;
    let targetHandle: HandleSide = 'left';
    let hasTarget = false;
    if (draft.target) {
      const targetNode = nodeMap.get(draft.target.nodeId);
      if (targetNode) {
        targetHandle = draft.target.handle;
        p2 = getHandlePoint(targetNode, targetHandle);
        hasTarget = true;
      }
    }
    const curve = computeCurve(p1, p2, draft.sourceHandle, targetHandle);
    return { d: curve.d, end: p2, hasTarget };
  })();

  const linkActive = timelineSeedNodeIds.size > 0;
  const cursorClass =
    interaction === 'pan'
      ? 'canvas-space-pan is-panning cursor-grabbing'
      : spacePressed
        ? 'canvas-space-pan cursor-grab'
        : tool === 'box'
          ? 'cursor-crosshair'
          : 'cursor-default';

  return (
    <div
      ref={viewportRef}
      data-canvas-viewport="true"
      className={`canvas-viewport relative h-full min-w-0 flex-1 overflow-clip ${cursorClass}`}
      onPointerDown={handleRootPointerDown}
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className="canvas-grid pointer-events-none absolute inset-0"
        style={{
          backgroundSize: `${28 * view.zoom}px ${28 * view.zoom}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
      />
      <div className="canvas-glow pointer-events-none absolute inset-0" />
      <div className="canvas-vignette pointer-events-none absolute inset-0" />

      <div
        className="world-layer absolute left-0 top-0"
        style={{
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
          transformOrigin: '0 0',
        }}
      >
        <EdgeLayer
          edges={workspace.edges}
          nodeMap={nodeMap}
          selectedEdgeId={selection.edgeId}
          linkedEdgeIds={timelineLinkedEdgeIds}
          linkActive={linkActive}
          worldWidth={WORLD_WIDTH}
          worldHeight={WORLD_HEIGHT}
          onSelectEdge={onSelectEdge}
        />

        {draftGeometry && (
          <svg
            className="pointer-events-none absolute left-0 top-0 z-[3]"
            width={WORLD_WIDTH}
            height={WORLD_HEIGHT}
            viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="arrow-draft"
                viewBox="0 0 12 12"
                markerWidth="12"
                markerHeight="12"
                refX="10"
                refY="6"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path d="M 1 1.4 L 10 6 L 1 10.6 L 3.2 6 Z" fill="#67e8f9" />
              </marker>
            </defs>
            <path
              d={draftGeometry.d}
              fill="none"
              stroke="#67e8f9"
              strokeWidth={2.2}
              strokeDasharray="6 5"
              strokeLinecap="round"
              markerEnd="url(#arrow-draft)"
            />
            {!draftGeometry.hasTarget && (
              <circle
                cx={draftGeometry.end.x}
                cy={draftGeometry.end.y}
                r={5}
                fill="#08131f"
                stroke="#67e8f9"
                strokeWidth={2}
              />
            )}
          </svg>
        )}

        {workspace.nodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            event={
              node.nodeType === 'event' ? eventMap.get(node.eventId) : undefined
            }
            selected={selection.nodeIds.includes(node.id)}
            seedHighlight={timelineSeedNodeIds.has(node.id)}
            linkedHighlight={
              !timelineSeedNodeIds.has(node.id) &&
              timelineLinkedNodeIds.has(node.id)
            }
            draftTarget={draft?.target?.nodeId === node.id}
            draft={draft}
            dragging={draggingNodeId === node.id}
            spacePressed={spacePressed}
            onNodePointerDown={handleNodePointerDown}
            onStartConnect={handleStartConnect}
          />
        ))}
      </div>

      <div className="pointer-events-none absolute left-4 top-3.5 z-20 max-w-[min(48%,460px)]">
        <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.18em] text-slate-500">
          <Layers size={12} className="text-cyan-400/75" />
          Case Canvas
          <span className="text-slate-700">/</span>
          <span className="font-mono text-cyan-300/75">{caseDef.code}</span>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <h1 className="truncate text-[16px] font-bold tracking-tight text-slate-100">
            {caseDef.title}
          </h1>
          <span className="hidden shrink-0 rounded-full border border-emerald-300/20 bg-emerald-400/[0.07] px-2 py-0.5 text-[9.5px] font-semibold text-emerald-200/85 xl:inline-flex">
            本地 Mock
          </span>
        </div>
      </div>

      <div
        data-canvas-ui="true"
        className="canvas-toolbar absolute right-3 top-3 z-30 flex items-center gap-0.5 rounded-xl p-1"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={`tool-btn ${tool === 'box' ? 'is-active' : ''}`}
          aria-pressed={tool === 'box'}
          title="框选工具：在空白处拖动框选节点（Shift + 拖动始终可用）"
          onClick={() => setTool((prev) => (prev === 'box' ? 'select' : 'box'))}
        >
          <Scan size={14} />
          <span>框选</span>
        </button>
        <div className="mx-1 h-4 w-px bg-white/10" />
        <button
          type="button"
          className="tool-btn"
          title="缩小"
          aria-label="缩小画布"
          onClick={() => zoomAtCenter(0.86)}
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          className="tool-btn min-w-[46px] font-mono text-[10.5px]"
          title="重置缩放为 100%"
          onClick={zoomTo100}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <button
          type="button"
          className="tool-btn"
          title="放大"
          aria-label="放大画布"
          onClick={() => zoomAtCenter(1.16)}
        >
          <Plus size={14} />
        </button>
        <div className="mx-1 h-4 w-px bg-white/10" />
        <button
          type="button"
          className="tool-btn"
          title="适应画布"
          aria-label="适应画布"
          onClick={fitView}
        >
          <Maximize2 size={14} />
        </button>
      </div>

      <div className="canvas-hints pointer-events-none absolute bottom-3 left-3 z-20 hidden max-w-[calc(100%-24px)] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-3 py-2 text-[10px] text-slate-400 md:flex">
        <span className="flex items-center gap-1">
          <span className="kbd">Space</span>
          <span className="text-slate-600">/</span>
          <span className="kbd">中键</span>
          平移
        </span>
        <span className="text-slate-700">·</span>
        <span>滚轮缩放</span>
        <span className="text-slate-700">·</span>
        <span>拖拽锚点连线</span>
        <span className="text-slate-700">·</span>
        <span>
          <span className="kbd">Shift</span> 框选
        </span>
        <span className="text-slate-700">·</span>
        <span>
          <span className="kbd">Del</span> 删除
        </span>
        <span className="ml-0.5 rounded-md border border-white/[0.08] bg-white/[0.035] px-1.5 py-0.5 font-mono text-[9.5px] text-slate-400">
          {workspace.nodes.length}N · {workspace.edges.length}E
        </span>
      </div>

      {workspace.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="max-w-[320px] rounded-2xl border border-dashed border-white/[0.14] bg-[#0a131f]/80 px-6 py-5 text-center">
            <div className="text-[13px] font-bold text-slate-200">
              画布暂时为空
            </div>
            <div className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
              从左侧拖入时间线事件，或点击顶部「新建假设卡」重新开始推理。
            </div>
          </div>
        </div>
      )}

      {boxRect && interaction === 'box' && (
        <div
          className="box-select-rect pointer-events-none absolute z-40 rounded-[3px]"
          style={{
            left: boxRect.x,
            top: boxRect.y,
            width: boxRect.w,
            height: boxRect.h,
          }}
        />
      )}

      {dragOver && !disabled && (
        <div className="drop-overlay pointer-events-none absolute inset-2.5 z-50 flex items-center justify-center rounded-2xl">
          <div className="flex items-center gap-3 rounded-2xl border border-cyan-300/30 bg-[#07131f]/95 px-5 py-3 text-[13px] font-bold text-cyan-100 shadow-2xl">
            <span className="grid h-8 w-8 place-items-center rounded-xl border border-cyan-300/25 bg-cyan-400/15 text-cyan-200">
              <Plus size={17} strokeWidth={2.4} />
            </span>
            松开鼠标，将事件加入画布作为证据节点
          </div>
        </div>
      )}
    </div>
  );
});
