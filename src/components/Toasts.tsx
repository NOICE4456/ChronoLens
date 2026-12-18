import { CircleAlert, CircleCheck, Info } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const TONE_STYLE: Record<
  ToastTone,
  { icon: typeof CircleCheck; color: string }
> = {
  success: { icon: CircleCheck, color: '#4c785d' },
  info: { icon: Info, color: '#6b6257' },
  warning: { icon: CircleAlert, color: '#8f632f' },
};

export function Toasts({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => {
        const tone = TONE_STYLE[toast.tone];
        const Icon = tone.icon;
        return (
          <div key={toast.id} className="toast-item">
            <Icon size={15} style={{ color: tone.color }} />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
