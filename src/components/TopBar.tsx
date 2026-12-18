import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileText,
  FolderOpen,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { CaseDefinition, CaseWorkspace } from '../types/chronolens';

interface TopBarProps {
  cases: CaseDefinition[];
  activeCase: CaseDefinition;
  workspaces: Record<string, CaseWorkspace>;
  recording: boolean;
  onToggleRecording: () => void;
  onChangeCase: (caseId: string) => void;
  onNewHypothesis: () => void;
  onOpenExport: () => void;
  onRequestReset: () => void;
}

function BrandLogo() {
  return (
    <div className="brand-mark grid h-9 w-9 shrink-0 place-items-center rounded-[11px] border border-accent-line bg-accent-soft">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.2" stroke="#a45c3f" strokeWidth="1.8" />
        <path
          d="M6.9 8.2h7.2M6 10.5h9M6.9 12.8h7.2"
          stroke="#c48d75"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M15.3 15.3L20 20"
          stroke="#57534e"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function TopBar({
  cases,
  activeCase,
  workspaces,
  recording,
  onToggleRecording,
  onChangeCase,
  onNewHypothesis,
  onOpenExport,
  onRequestReset,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="app-topbar relative z-40 flex h-[60px] shrink-0 items-center gap-3 border-b border-line px-3.5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex shrink-0 items-center gap-2.5">
          <BrandLogo />
          <div className="leading-none">
            <div className="text-[15px] font-bold tracking-tight text-ink">
              ChronoLens
            </div>
            <div className="topbar-brand-sub mt-1 hidden text-[9px] font-bold tracking-[0.22em] text-accent/75 min-[1180px]:block">
              时光切面
            </div>
          </div>
        </div>

        <div className="hidden h-6 w-px shrink-0 bg-line md:block" />

        <div ref={menuRef} className="relative min-w-0 flex-1">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`group flex h-10 w-full max-w-[340px] min-w-0 items-center gap-2 rounded-xl border px-2.5 text-left transition-colors ${
              menuOpen
                ? 'border-accent-line bg-accent-soft'
                : 'border-line bg-panel hover:border-line-strong hover:bg-panel-2'
            }`}
          >
            <FolderOpen size={15} className="shrink-0 text-accent" />
            <span className="font-mono text-[10.5px] font-bold tracking-wide text-accent">
              {activeCase.code}
            </span>
            <span className="hidden h-3.5 w-px shrink-0 bg-line sm:block" />
            <span className="hidden min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink sm:block">
              {activeCase.title}
            </span>
            <span className="hidden min-w-0 flex-1 truncate text-[12px] font-semibold text-ink max-sm:block">
              Case
            </span>
            <ChevronDown
              size={14}
              className={`shrink-0 text-muted transition-transform ${
                menuOpen ? 'rotate-180 text-accent' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="listbox"
              aria-label="切换 Case"
              className="case-menu absolute left-0 top-[calc(100%+8px)] z-50 w-[370px] max-w-[calc(100vw-28px)] overflow-hidden rounded-2xl border border-line-strong bg-paper"
            >
              <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">
                  切换当前 Case
                </span>
                <span className="rounded-md border border-line bg-panel px-1.5 py-0.5 font-mono text-[9.5px] text-ink-2">
                  MOCK DATA
                </span>
              </div>
              <div className="p-1.5">
                {cases.map((caseItem) => {
                  const isActive = caseItem.id === activeCase.id;
                  const ws = workspaces[caseItem.id];
                  return (
                    <button
                      key={caseItem.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        onChangeCase(caseItem.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'border-accent-line bg-accent-soft'
                          : 'border-transparent hover:bg-panel-2'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-accent">
                            {caseItem.code}
                          </span>
                          {isActive && (
                            <span className="rounded-full border border-accent-line bg-accent-soft px-1.5 py-px text-[9px] font-bold text-accent">
                              当前
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-[12.5px] font-semibold text-ink">
                          {caseItem.title}
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] text-muted">
                          {caseItem.subtitle}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 font-mono text-[9.5px] text-muted">
                          <span>{ws?.nodes.length ?? 0} 节点</span>
                          <span className="text-stone-300">/</span>
                          <span>{ws?.edges.length ?? 0} 连线</span>
                          <span className="text-stone-300">/</span>
                          <span>{caseItem.events.length} 时间事件</span>
                        </div>
                      </div>
                      <span
                        className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                          isActive
                            ? 'border-accent bg-accent text-white'
                            : 'border-line text-transparent'
                        }`}
                      >
                        <Check size={12} strokeWidth={3} />
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="border-t border-line bg-panel px-3.5 py-2 text-[10px] text-muted">
                本地 mock 工作区 · 画布、连线与笔记自动保存在浏览器
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={recording}
          onClick={onToggleRecording}
          title="仅 UI 状态，不触发真实监听或录制"
          className={`rec-toggle flex h-9 items-center gap-2 rounded-xl border px-2.5 ${
            recording
              ? 'border-rec-line bg-rec-soft hover:bg-[#f7e8e2]'
              : 'border-line bg-panel hover:bg-panel-2'
          }`}
        >
          {recording ? (
            <span className="rec-dot" />
          ) : (
            <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-stone-400" />
          )}
          <span
            className={`text-[11px] font-semibold ${
              recording ? 'text-rec' : 'text-ink-2'
            }`}
          >
            {recording ? 'Mock Recording' : 'Paused'}
          </span>
          <span
            className={`relative h-[16px] w-[28px] shrink-0 rounded-full border transition-colors ${
              recording
                ? 'border-rec-line bg-rec-soft'
                : 'border-line-strong bg-panel-2'
            }`}
          >
            <span
              className={`absolute top-[2px] h-[10px] w-[10px] rounded-full transition-all ${
                recording
                  ? 'left-[14px] bg-rec'
                  : 'left-[2px] bg-stone-400'
              }`}
            />
          </span>
        </button>

        <div className="mx-0.5 hidden h-5 w-px bg-line sm:block" />

        <button
          type="button"
          className="btn-secondary"
          onClick={onNewHypothesis}
          title="在当前画布中央新建一张待验证假设卡"
        >
          <Plus size={15} strokeWidth={2.4} />
          <span>新建假设卡</span>
        </button>

        <button
          type="button"
          className="btn-primary"
          onClick={onOpenExport}
          title="预览并复制带时间锚点与连线关系的 Markdown 复盘"
        >
          <FileText size={14} strokeWidth={2.2} />
          <span>导出 Markdown 复盘</span>
        </button>

        <button
          type="button"
          className="icon-btn ml-0.5"
          onClick={onRequestReset}
          title="重置示例数据"
          aria-label="重置示例数据"
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </header>
  );
}
