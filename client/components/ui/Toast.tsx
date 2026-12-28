import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLE: Record<ToastTone, string> = {
  info: 'bg-[#20404A] text-white',
  success: 'bg-[#245C36] text-white',
  warning: 'bg-[#FDF3DF] text-[#8A5200] border border-[#8A5200]/30',
  error: 'bg-[#B42A1B] text-white',
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') {
    return <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />;
  }
  if (tone === 'warning' || tone === 'error') {
    return <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />;
  }
  return <Info className="w-5 h-5 shrink-0" aria-hidden="true" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info', action?: ToastAction) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, tone, message, action }]);
      setTimeout(() => {
        dismiss(id);
      }, action ? 6500 : 4000);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed top-14 right-3 left-3 md:left-auto md:w-[26rem] z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center justify-between gap-2 px-4 py-3 rounded-[12px] shadow-lg text-sm font-medium ${TONE_STYLE[toast.tone]}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <ToastIcon tone={toast.tone} />
              <span className="break-words">{toast.message}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    dismiss(toast.id);
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
                >
                  {toast.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Đóng thông báo"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast phải được dùng bên trong ToastProvider.');
  }
  return ctx;
}
