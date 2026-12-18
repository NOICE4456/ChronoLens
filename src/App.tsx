import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CASES,
  createSeedWorkspace,
  getCaseDefinition,
} from './data/mockCases';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  RELATION_META,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  defaultRelationForTarget,
} from './lib/constants';
import { clamp, computeCurve, findOpenSpot, getHandlePoint } from './lib/geometry';
import { buildReviewMarkdown } from './lib/markdown';
import { getDesktopBridge } from './lib/desktopBridge';
import { loadPersistedState, savePersistedState } from './lib/storage';
import type { DesktopSearchResult } from './types/bridge';
import type {
  CanvasEdge,
  CaseWorkspace,
  EventNode,
  HandleSide,
  HypothesisNode,
  NodeFieldPatch,
  PersistedState,
  RelationType,
  SelectionState,
  TimelineEvent,
} from './types/chronolens';
import { Canvas, type CanvasHandle } from './components/Canvas';
import { ExportModal } from './components/ExportModal';
import { Inspector } from './components/Inspector';
import { LocalDataModal } from './components/LocalDataModal';
import { RecallModal } from './components/RecallModal';
import { ResetModal } from './components/ResetModal';
import { TimelineSidebar } from './components/TimelineSidebar';
import { Toasts, type ToastItem, type ToastTone } from './components/Toasts';
import { TopBar } from './components/TopBar';

const EMPTY_WORKSPACE: CaseWorkspace = {
  nodes: [],
  edges: [],
  looseEventNotes: {},
};

function emptySelection(): SelectionState {
  return { nodeIds: [], edgeId: null, eventId: null };
}

export default function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() =>
    loadPersistedState(),
  );
  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;

  const [selection, setSelection] = useState<SelectionState>(emptySelection);
  const [cursorMinute, setCursorMinute] = useState(1);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [modal, setModal] = useState<'export' | 'reset' | null>(null);
  const [localDataOpen, setLocalDataOpen] = useState(false);
  const [recallOpen, setRecallOpen] = useState(false);
  const [storageBackend, setStorageBackend] = useState<
    'loading' | 'sqlite' | 'localStorage'
  >(() => (getDesktopBridge() ? 'loading' : 'localStorage'));
  const [fitSignal, setFitSignal] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(0);
  const canvasRef = useRef<CanvasHandle>(null);

  const caseDef = useMemo(
    () => getCaseDefinition(persisted.activeCaseId),
    [persisted.activeCaseId],
  );
  const workspace = persisted.workspaces[caseDef.id] ?? EMPTY_WORKSPACE;
  const eventMap = useMemo(
    () => new Map(caseDef.events.map((event) => [event.id, event])),
    [caseDef.events],
  );

  const pushToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = ++toastSeqRef.current;
      setToasts((prev) => [...prev.slice(-1), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 2800);
    },
    [],
  );

  const updateWorkspace = useCallback(
    (updater: (current: CaseWorkspace) => CaseWorkspace) => {
      const caseId = persistedRef.current.activeCaseId;
      setPersisted((prev) => {
        const current = prev.workspaces[caseId];
        if (!current) return prev;
        return {
          ...prev,
          workspaces: {
            ...prev.workspaces,
            [caseId]: updater(current),
          },
        };
      });
    },
    [],
  );

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setStorageBackend('localStorage');
      return;
    }
    let cancelled = false;
    bridge
      .loadState()
      .then(({ state }) => {
        if (cancelled) return;
        setPersisted(state);
        setStorageBackend('sqlite');
      })
      .catch((error: unknown) => {
        console.error('[ChronoLens] Failed to load desktop database', error);
        if (cancelled) return;
        setStorageBackend('localStorage');
        pushToast('桌面数据库连接失败，已临时使用浏览器存储', 'warning');
      });
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  useEffect(() => {
    if (storageBackend === 'loading') return;
    const timer = window.setTimeout(() => {
      if (storageBackend === 'sqlite') {
        const bridge = getDesktopBridge();
        if (bridge) {
          bridge.saveState(persisted).catch((error: unknown) => {
            console.error('[ChronoLens] Failed to save to desktop database', error);
            savePersistedState(persistedRef.current);
            setStorageBackend('localStorage');
            pushToast('本地 SQLite 保存失败，已回退到浏览器存储', 'warning');
          });
          return;
        }
      }
      savePersistedState(persisted);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [persisted, storageBackend, pushToast]);

  useEffect(() => {
    const flush = () => {
      if (storageBackend === 'sqlite') {
        try {
          getDesktopBridge()?.saveStateSync(persistedRef.current);
        } catch (error) {
          console.error('[ChronoLens] Failed to flush desktop database', error);
        }
        return;
      }
      if (storageBackend === 'localStorage') {
        savePersistedState(persistedRef.current);
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [storageBackend]);

  const placedEventNodeIds = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of workspace.nodes) {
      if (node.nodeType === 'event') map.set(node.eventId, node.id);
    }
    return map;
  }, [workspace.nodes]);

  const timelineLink = useMemo(() => {
    const slice =
      caseDef.slices.find(
        (item) =>
          cursorMinute >= item.startMinute &&
          (cursorMinute < item.endMinute ||
            (cursorMinute >= caseDef.durationMinutes &&
              cursorMinute <= item.endMinute)),
      ) ?? caseDef.slices[caseDef.slices.length - 1];

    const seedEventIds = new Set<string>();
    if (activeEventId && eventMap.has(activeEventId)) {
      seedEventIds.add(activeEventId);
    } else if (slice) {
      for (const event of caseDef.events) {
        if (
          event.sliceId === slice.id ||
          (event.offsetMinute >= slice.startMinute &&
            event.offsetMinute < slice.endMinute)
        ) {
          seedEventIds.add(event.id);
        }
      }
    }

    const seedNodeIds = new Set<string>();
    for (const node of workspace.nodes) {
      if (node.nodeType === 'event' && seedEventIds.has(node.eventId)) {
        seedNodeIds.add(node.id);
      }
    }

    const linkedNodeIds = new Set<string>(seedNodeIds);
    const linkedEdgeIds = new Set<string>();
    for (const edge of workspace.edges) {
      if (seedNodeIds.has(edge.source) || seedNodeIds.has(edge.target)) {
        linkedEdgeIds.add(edge.id);
        linkedNodeIds.add(edge.source);
        linkedNodeIds.add(edge.target);
      }
    }
    return { activeSlice: slice, seedNodeIds, linkedNodeIds, linkedEdgeIds };
  }, [caseDef, cursorMinute, activeEventId, workspace.nodes, workspace.edges, eventMap]);

  const activeSliceId = timelineLink.activeSlice?.id ?? '';

  const handleSelectNode = useCallback(
    (nodeId: string, additive = false) => {
      if (additive) {
        setSelection((prev) => {
          const exists = prev.nodeIds.includes(nodeId);
          const nodeIds = exists
            ? prev.nodeIds.filter((id) => id !== nodeId)
            : [...prev.nodeIds, nodeId];
          return { nodeIds, edgeId: null, eventId: null };
        });
        setActiveEventId(null);
        return;
      }
      setSelection({ nodeIds: [nodeId], edgeId: null, eventId: null });
      const node = workspace.nodes.find((item) => item.id === nodeId);
      if (node?.nodeType === 'event') {
        const event = eventMap.get(node.eventId);
        if (event) {
          setCursorMinute(event.offsetMinute);
          setActiveEventId(event.id);
        }
      } else {
        setActiveEventId(null);
      }
    },
    [workspace.nodes, eventMap],
  );

  const revealEdgeIfNeeded = useCallback((edge: CanvasEdge) => {
    const current =
      persistedRef.current.workspaces[persistedRef.current.activeCaseId];
    if (!current) return;
    const source = current.nodes.find((node) => node.id === edge.source);
    const target = current.nodes.find((node) => node.id === edge.target);
    if (!source || !target) return;
    const curve = computeCurve(
      getHandlePoint(source, edge.sourceHandle),
      getHandlePoint(target, edge.targetHandle),
      edge.sourceHandle,
      edge.targetHandle,
    );
    canvasRef.current?.revealWorldRect(curve.mid.x - 80, curve.mid.y - 30, 160, 60);
  }, []);

  const handleSelectEdge = useCallback(
    (edgeId: string) => {
      setSelection({ nodeIds: [], edgeId, eventId: null });
      setActiveEventId(null);
      const current =
        persistedRef.current.workspaces[persistedRef.current.activeCaseId];
      const edge = current?.edges.find((item) => item.id === edgeId);
      if (edge) revealEdgeIfNeeded(edge);
    },
    [revealEdgeIfNeeded],
  );

  const handleClearSelection = useCallback(() => {
    setSelection((prev) =>
      prev.nodeIds.length || prev.edgeId || prev.eventId ? emptySelection() : prev,
    );
    setActiveEventId(null);
  }, []);

  const handleCloseInspector = useCallback(() => {
    setSelection(emptySelection());
    setActiveEventId(null);
  }, []);

  const handleUpdateNodePosition = useCallback(
    (nodeId: string, x: number, y: number) => {
      updateWorkspace((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === nodeId ? { ...node, x, y } : node,
        ),
      }));
    },
    [updateWorkspace],
  );

  const handleConnect = useCallback(
    (
      sourceId: string,
      sourceHandle: HandleSide,
      targetId: string,
      targetHandle: HandleSide,
    ) => {
      const current = persistedRef.current.workspaces[persistedRef.current.activeCaseId];
      if (!current || sourceId === targetId) return;
      const source = current.nodes.find((node) => node.id === sourceId);
      const target = current.nodes.find((node) => node.id === targetId);
      if (!source || !target) return;

      const duplicate = current.edges.find(
        (edge) => edge.source === sourceId && edge.target === targetId,
      );
      if (duplicate) {
        setSelection({ nodeIds: [], edgeId: duplicate.id, eventId: null });
        setActiveEventId(null);
        revealEdgeIfNeeded(duplicate);
        pushToast('这两个节点之间已存在连线，已选中它，可在右侧修改关系', 'info');
        return;
      }

      const relation = defaultRelationForTarget(target.nodeType);
      const newEdge: CanvasEdge = {
        id: `ed-${Date.now().toString(36)}-${Math.floor(Math.random() * 46656).toString(36)}`,
        source: sourceId,
        target: targetId,
        sourceHandle,
        targetHandle,
        relation,
      };
      updateWorkspace((ws) => ({ ...ws, edges: [...ws.edges, newEdge] }));
      setSelection({ nodeIds: [], edgeId: newEdge.id, eventId: null });
      setActiveEventId(null);
      pushToast(
        `已建立连线：${RELATION_META[relation].label} · 可在右侧修改关系`,
        'success',
      );
    },
    [pushToast, revealEdgeIfNeeded, updateWorkspace],
  );

  const handleBoxSelect = useCallback((nodeIds: string[]) => {
    setSelection({ nodeIds, edgeId: null, eventId: null });
    setActiveEventId(null);
  }, []);

  const addEventToCanvas = (
    eventId: string,
    explicitPosition?: { x: number; y: number },
  ) => {
    const event = eventMap.get(eventId);
    if (!event) return;
    const current = persistedRef.current.workspaces[persistedRef.current.activeCaseId];
    if (!current) return;
    const existing = current.nodes.find(
      (node) => node.nodeType === 'event' && node.eventId === eventId,
    );
    if (existing) {
      handleSelectNode(existing.id);
      canvasRef.current?.focusNode(existing.id);
      pushToast('该事件已在画布中，已为你定位', 'info');
      return;
    }

    const baseId = `n-${eventId}`;
    let nodeId = baseId;
    let suffix = 2;
    while (current.nodes.some((node) => node.id === nodeId)) {
      nodeId = `${baseId}-${suffix++}`;
    }

    let position: { x: number; y: number };
    if (explicitPosition) {
      position = {
        x: clamp(explicitPosition.x, 8, WORLD_WIDTH - NODE_WIDTH - 8),
        y: clamp(
          explicitPosition.y,
          8,
          WORLD_HEIGHT - NODE_HEIGHT.event - 8,
        ),
      };
    } else {
      const center = canvasRef.current?.getCenterWorld(384) ?? { x: 420, y: 320 };
      position = findOpenSpot(
        current.nodes,
        {
          x: center.x - NODE_WIDTH / 2 - 24,
          y: center.y - NODE_HEIGHT.event / 2,
        },
        NODE_WIDTH,
        NODE_HEIGHT.event,
      );
    }

    const newNode: EventNode = {
      id: nodeId,
      nodeType: 'event',
      eventId,
      x: position.x,
      y: position.y,
      note: current.looseEventNotes[eventId] ?? '',
    };

    updateWorkspace((ws) => {
      const looseEventNotes = { ...ws.looseEventNotes };
      delete looseEventNotes[eventId];
      return {
        ...ws,
        nodes: [...ws.nodes, newNode],
        looseEventNotes,
      };
    });
    setSelection({ nodeIds: [nodeId], edgeId: null, eventId: null });
    setCursorMinute(event.offsetMinute);
    setActiveEventId(eventId);
    if (explicitPosition) {
      canvasRef.current?.revealWorldRect(
        position.x,
        position.y,
        NODE_WIDTH,
        NODE_HEIGHT.event,
      );
    }
    pushToast(`已加入画布：${event.title}`, 'success');
  };

  const handleNewHypothesis = () => {
    const current = persistedRef.current.workspaces[persistedRef.current.activeCaseId];
    if (!current) return;
    const center = canvasRef.current?.getCenterWorld(384) ?? { x: 420, y: 320 };
    const position = findOpenSpot(
      current.nodes,
      {
        x: center.x - NODE_WIDTH / 2,
        y: center.y - NODE_HEIGHT.hypothesis / 2,
      },
      NODE_WIDTH,
      NODE_HEIGHT.hypothesis,
    );
    let index = 1;
    while (
      current.nodes.some(
        (node) => node.nodeType === 'hypothesis' && node.title === `新假设 ${index}`,
      )
    ) {
      index += 1;
    }
    const baseId = `n-hyp-${Date.now().toString(36)}`;
    let nodeId = baseId;
    let suffix = 2;
    while (current.nodes.some((node) => node.id === nodeId)) {
      nodeId = `${baseId}-${suffix++}`;
    }
    const newNode: HypothesisNode = {
      id: nodeId,
      nodeType: 'hypothesis',
      title: `新假设 ${index}`,
      summary: '补充假设描述与验证标准，并从证据节点拖出连线来支持或反驳。',
      status: 'pending',
      note: '',
      x: position.x,
      y: position.y,
      createdAt: Date.now(),
    };
    updateWorkspace((ws) => ({ ...ws, nodes: [...ws.nodes, newNode] }));
    setSelection({ nodeIds: [nodeId], edgeId: null, eventId: null });
    setActiveEventId(null);
    canvasRef.current?.revealWorldRect(
      position.x,
      position.y,
      NODE_WIDTH,
      NODE_HEIGHT.hypothesis,
    );
    pushToast('已新建假设卡，在右侧设置状态并补充描述', 'success');
  };

  const handleUpdateNodeFields = (nodeId: string, fields: NodeFieldPatch) => {
    updateWorkspace((current) => ({
      ...current,
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        if (node.nodeType === 'event') {
          return fields.note !== undefined ? { ...node, note: fields.note } : node;
        }
        if (node.nodeType === 'hypothesis') {
          return {
            ...node,
            title: fields.title ?? node.title,
            summary: fields.summary ?? node.summary,
            note: fields.note ?? node.note,
            status: fields.status ?? node.status,
          };
        }
        return {
          ...node,
          title: fields.title ?? node.title,
          summary: fields.summary ?? node.summary,
          note: fields.note ?? node.note,
        };
      }),
    }));
  };

  const handleUpdateLooseEventNote = (eventId: string, note: string) => {
    updateWorkspace((current) => ({
      ...current,
      looseEventNotes: { ...current.looseEventNotes, [eventId]: note },
    }));
  };

  const handleRemoveEventNode = (nodeId: string) => {
    const current = persistedRef.current.workspaces[persistedRef.current.activeCaseId];
    const node = current?.nodes.find((item) => item.id === nodeId);
    if (!node || node.nodeType !== 'event') return;
    updateWorkspace((ws) => ({
      ...ws,
      nodes: ws.nodes.filter((item) => item.id !== nodeId),
      edges: ws.edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId,
      ),
      looseEventNotes: { ...ws.looseEventNotes, [node.eventId]: node.note },
    }));
    setSelection(emptySelection());
    setActiveEventId(null);
    pushToast('已移出画布，事件与笔记保留在时间线中', 'info');
  };

  const handleDeleteNodes = (nodeIds: string[]) => {
    if (nodeIds.length === 0) return;
    const ids = new Set(nodeIds);
    updateWorkspace((ws) => {
      const looseEventNotes = { ...ws.looseEventNotes };
      for (const node of ws.nodes) {
        if (ids.has(node.id) && node.nodeType === 'event') {
          looseEventNotes[node.eventId] = node.note;
        }
      }
      return {
        ...ws,
        nodes: ws.nodes.filter((node) => !ids.has(node.id)),
        edges: ws.edges.filter(
          (edge) => !ids.has(edge.source) && !ids.has(edge.target),
        ),
        looseEventNotes,
      };
    });
    setSelection(emptySelection());
    setActiveEventId(null);
    pushToast(
      nodeIds.length > 1
        ? `已删除 ${nodeIds.length} 个节点及关联连线`
        : '已删除节点及关联连线',
      'info',
    );
  };

  const handleUpdateEdgeRelation = (edgeId: string, relation: RelationType) => {
    updateWorkspace((ws) => ({
      ...ws,
      edges: ws.edges.map((edge) =>
        edge.id === edgeId ? { ...edge, relation } : edge,
      ),
    }));
    pushToast(`连线关系已更新为「${RELATION_META[relation].label}」`, 'info');
  };

  const handleDeleteEdge = (edgeId: string) => {
    updateWorkspace((ws) => ({
      ...ws,
      edges: ws.edges.filter((edge) => edge.id !== edgeId),
    }));
    setSelection(emptySelection());
    pushToast('已删除连线', 'info');
  };

  const handleTimelineCursorChange = (minute: number) => {
    setCursorMinute(minute);
    setActiveEventId(null);
  };

  const handleSliceClick = (sliceId: string) => {
    const slice = caseDef.slices.find((item) => item.id === sliceId);
    if (!slice) return;
    setCursorMinute(slice.startMinute + 0.5);
    setActiveEventId(null);
  };

  const handleTimelineEventClick = (
    event: TimelineEvent,
    placedNodeId?: string,
  ) => {
    setCursorMinute(event.offsetMinute);
    setActiveEventId(event.id);
    if (placedNodeId) {
      setSelection({ nodeIds: [placedNodeId], edgeId: null, eventId: null });
      canvasRef.current?.focusNode(placedNodeId);
    } else {
      setSelection({ nodeIds: [], edgeId: null, eventId: event.id });
    }
  };

  const handleToggleRecording = () => {
    const next = !persistedRef.current.recording;
    setPersisted((prev) => ({ ...prev, recording: next }));
    pushToast(
      next ? '已切换为 Mock Recording（仅 UI 状态）' : '已暂停记录（仅 UI 状态）',
      'info',
    );
  };

  const handleChangeCase = (caseId: string) => {
    if (caseId === persistedRef.current.activeCaseId) return;
    setPersisted((prev) => ({ ...prev, activeCaseId: caseId }));
    setSelection(emptySelection());
    setActiveEventId(null);
    setCursorMinute(1);
    setFitSignal((value) => value + 1);
  };

  const handleConfirmReset = () => {
    const caseId = persistedRef.current.activeCaseId;
    updateWorkspace(() => createSeedWorkspace(caseId));
    setSelection(emptySelection());
    setActiveEventId(null);
    setCursorMinute(1);
    setModal(null);
    setFitSignal((value) => value + 1);
    pushToast('已重置当前 Case 的示例数据', 'success');
  };

  const handleLocateSearchResult = (result: DesktopSearchResult) => {
    setLocalDataOpen(false);
    const sameCase = persistedRef.current.activeCaseId === result.caseId;
    if (!sameCase) {
      setPersisted((prev) =>
        CASES.some((item) => item.id === result.caseId)
          ? { ...prev, activeCaseId: result.caseId }
          : prev,
      );
      setSelection(emptySelection());
      setActiveEventId(null);
      setCursorMinute(1);
      setFitSignal((value) => value + 1);
    }
    // 等 Case 切换与画布重绘完成后，再选中并居中目标节点。
    window.setTimeout(
      () => {
        const ws = persistedRef.current.workspaces[result.caseId];
        const def = getCaseDefinition(result.caseId);
        if (!ws || !def) return;
        if (result.entityType === 'event') {
          const event = def.events.find((item) => item.id === result.entityId);
          const node = ws.nodes.find(
            (item) => item.nodeType === 'event' && item.eventId === result.entityId,
          );
          if (event) {
            setCursorMinute(event.offsetMinute);
            setActiveEventId(event.id);
          }
          if (node) {
            setSelection({ nodeIds: [node.id], edgeId: null, eventId: null });
            setActiveEventId(event?.id ?? null);
            canvasRef.current?.focusNode(node.id);
            pushToast(`已定位证据节点「${event?.title ?? result.title}」`, 'success');
          } else {
            setSelection({ nodeIds: [], edgeId: null, eventId: result.entityId });
            pushToast(`事件「${result.title}」尚未加入画布，已在时间线中定位`, 'info');
          }
          return;
        }
        const node = ws.nodes.find((item) => item.id === result.entityId);
        if (!node) {
          pushToast('该条目已不在画布中', 'info');
          return;
        }
        setActiveEventId(null);
        setSelection({ nodeIds: [node.id], edgeId: null, eventId: null });
        canvasRef.current?.focusNode(node.id);
        pushToast(`已定位「${result.title}」`, 'success');
      },
      sameCase ? 0 : 280,
    );
  };

  const exportMarkdown = useMemo(() => {
    if (modal !== 'export') return '';
    return buildReviewMarkdown(caseDef, workspace, persisted.recording);
  }, [modal, caseDef, workspace, persisted.recording]);

  const handleSaveExportToDisk = async (): Promise<string | null> => {
    const bridge = getDesktopBridge();
    if (!bridge) return null;
    try {
      const markdown = buildReviewMarkdown(caseDef, workspace, persisted.recording);
      const result = await bridge.saveExport({
        filename: `${caseDef.code}-review.md`,
        content: markdown,
      });
      pushToast(`复盘已保存：${result.filename}`, 'success');
      return result.filePath;
    } catch (error) {
      pushToast(
        `保存复盘失败：${error instanceof Error ? error.message : String(error)}`,
        'warning',
      );
      return null;
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        if (!modal && !localDataOpen && !recallOpen) {
          event.preventDefault();
          setLocalDataOpen(true);
        }
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault();
        if (!modal && !localDataOpen && !recallOpen) {
          setRecallOpen(true);
        }
        return;
      }
      if (modal || localDataOpen || recallOpen) return;
      if (event.key === 'Escape') {
        if (selection.nodeIds.length || selection.edgeId || selection.eventId) {
          event.preventDefault();
          setSelection(emptySelection());
          setActiveEventId(null);
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
        }
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection.edgeId) {
          event.preventDefault();
          handleDeleteEdge(selection.edgeId);
        } else if (selection.nodeIds.length > 0) {
          event.preventDefault();
          handleDeleteNodes(selection.nodeIds);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-paper text-ink">
      <TopBar
        cases={CASES}
        activeCase={caseDef}
        workspaces={persisted.workspaces}
        recording={persisted.recording}
        onToggleRecording={handleToggleRecording}
        onChangeCase={handleChangeCase}
        onNewHypothesis={handleNewHypothesis}
        onOpenExport={() => setModal('export')}
        onRequestReset={() => setModal('reset')}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <TimelineSidebar
          caseDef={caseDef}
          workspace={workspace}
          cursorMinute={cursorMinute}
          activeSliceId={activeSliceId}
          activeEventId={activeEventId}
          selectedEventId={selection.eventId}
          placedEventNodeIds={placedEventNodeIds}
          onCursorChange={handleTimelineCursorChange}
          onSliceClick={handleSliceClick}
          onEventClick={handleTimelineEventClick}
          onAddEvent={(eventId) => addEventToCanvas(eventId)}
          onOpenLocalData={() => setLocalDataOpen(true)}
          onOpenRecall={() => setRecallOpen(true)}
        />

        <section className="relative flex min-h-0 min-w-0 flex-1">
          <Canvas
            ref={canvasRef}
            caseDef={caseDef}
            workspace={workspace}
            selection={selection}
            disabled={modal !== null || localDataOpen || recallOpen}
            fitSignal={fitSignal}
            timelineSeedNodeIds={timelineLink.seedNodeIds}
            timelineLinkedNodeIds={timelineLink.linkedNodeIds}
            timelineLinkedEdgeIds={timelineLink.linkedEdgeIds}
            onSelectNode={handleSelectNode}
            onSelectEdge={handleSelectEdge}
            onClearSelection={handleClearSelection}
            onBoxSelect={handleBoxSelect}
            onUpdateNodePosition={handleUpdateNodePosition}
            onConnect={handleConnect}
            onAddEventAt={(eventId, x, y) =>
              addEventToCanvas(eventId, { x, y })
            }
          />

          <Inspector
            caseDef={caseDef}
            workspace={workspace}
            selection={selection}
            onClose={handleCloseInspector}
            onUpdateNodeFields={handleUpdateNodeFields}
            onUpdateLooseEventNote={handleUpdateLooseEventNote}
            onAddEvent={(eventId) => addEventToCanvas(eventId)}
            onRemoveEventNode={handleRemoveEventNode}
            onDeleteNodes={handleDeleteNodes}
            onUpdateEdgeRelation={handleUpdateEdgeRelation}
            onDeleteEdge={handleDeleteEdge}
          />
        </section>
      </main>

      <ExportModal
        open={modal === 'export'}
        caseCode={caseDef.code}
        markdown={exportMarkdown}
        onClose={() => setModal(null)}
        onToast={pushToast}
      />
      <ResetModal
        open={modal === 'reset'}
        caseCode={caseDef.code}
        caseTitle={caseDef.title}
        onCancel={() => setModal(null)}
        onConfirm={handleConfirmReset}
      />
      <LocalDataModal
        open={localDataOpen}
        onClose={() => setLocalDataOpen(false)}
        onToast={pushToast}
        onSaveExport={handleSaveExportToDisk}
        onSelectResult={handleLocateSearchResult}
      />
      <RecallModal
        open={recallOpen}
        onClose={() => setRecallOpen(false)}
        onToast={pushToast}
        onLocateCaseResult={(result) => {
          setRecallOpen(false);
          handleLocateSearchResult(result);
        }}
      />
      <Toasts toasts={toasts} />
    </div>
  );
}
