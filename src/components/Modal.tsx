import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="modal-backdrop"
      data-modal-open="true"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal-panel ${maxWidthClass}`}
      >
        <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-4">
          {icon && (
            <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent-line bg-accent-soft text-accent">
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold tracking-tight text-ink">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-2">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            className="icon-btn -mr-1.5 -mt-1 h-8 w-8"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={16} />
          </button>
        </header>
        <div className="scroll-slim min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-panel px-5 py-3.5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
