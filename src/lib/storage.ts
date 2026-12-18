import { createInitialPersistedState } from '../data/mockCases';
import { CASES } from '../data/mockCases';
import type { CaseWorkspace, PersistedState } from '../types/chronolens';

const STORAGE_KEY = 'chronolens:v1:state';

function isWorkspace(value: unknown): value is CaseWorkspace {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CaseWorkspace>;
  return Array.isArray(candidate.nodes) && Array.isArray(candidate.edges);
}

export function loadPersistedState(): PersistedState {
  const base = createInitialPersistedState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!parsed || parsed.version !== 1) return base;

    if (CASES.some((item) => item.id === parsed.activeCaseId)) {
      base.activeCaseId = parsed.activeCaseId as string;
    }
    if (typeof parsed.recording === 'boolean') {
      base.recording = parsed.recording;
    }
    if (parsed.workspaces && typeof parsed.workspaces === 'object') {
      for (const caseDef of CASES) {
        const candidate = parsed.workspaces[caseDef.id];
        if (isWorkspace(candidate)) {
          base.workspaces[caseDef.id] = {
            nodes: candidate.nodes,
            edges: candidate.edges,
            looseEventNotes: candidate.looseEventNotes ?? {},
          };
        }
      }
    }
    return base;
  } catch {
    return base;
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 本地存储不可用时保持纯内存运行，不阻断交互。
  }
}

export function clearPersistedState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
