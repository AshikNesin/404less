// Toast — non-blocking feedback. Renders bottom-right; auto-dismisses.
// Enters and exits through the bottom edge (the same path both ways), via CSS
// transitions so a rapid burst retargets instead of restarting.
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CircleCheck, TriangleAlert, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';

type Toast = { id: number; kind: 'success' | 'error' | 'info'; message: string; leaving?: boolean };
const ToastCtx = createContext<(kind: Toast['kind'], message: string) => void>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismissed = useRef(new Set<number>());
  const dismiss = useCallback((id: number) => {
    if (dismissed.current.has(id)) return;
    dismissed.current.add(id);
    setToasts((all) => all.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 200);
  }, []);
  const push = useCallback((kind: Toast['kind'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500);
  }, [dismiss]);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'enter-rise pointer-events-auto flex items-start gap-2.5 rounded-lg border border-border bg-popover px-3.5 py-2.5 text-[0.8125rem] text-popover-foreground shadow-lg',
              t.leaving && 'toast-leaving',
            )}
          >
            {t.kind === 'success' && <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />}
            {t.kind === 'error' && <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />}
            {t.kind === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-info" />}
            <span className="min-w-0 flex-1 break-words">{t.message}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="-m-1 rounded p-1 text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
