import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

type ToastKind = 'info' | 'success' | 'error';

interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
}

interface ToastValue {
  push: (message: string, kind?: ToastKind, ms?: number) => void;
}

const ToastContext = createContext<ToastValue>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, kind: ToastKind = 'info', ms = 5200) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((tItem) => tItem.id !== id)), ms);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 end-4 z-50 flex w-[min(92vw,26rem)] flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-lg backdrop-blur ${
              item.kind === 'error'
                ? 'border-red-500/40 bg-red-950/85 text-red-100'
                : item.kind === 'success'
                ? 'border-emerald-500/35 bg-emerald-950/85 text-emerald-50'
                : 'border-line bg-surface/95 text-fg'
            }`}
          >
            {item.kind === 'error' ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-300" />
            ) : item.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" />
            ) : (
              <Info className="mt-0.5 size-4 shrink-0 text-accent" />
            )}
            <p className="flex-1 leading-relaxed break-words">{item.message}</p>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== item.id))}
              className="text-muted hover:text-fg"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
