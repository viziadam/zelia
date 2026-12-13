'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'info' | 'success' | 'error';
type ToastItem = { id: number; message: string; tone: ToastTone };
type ToastApi = { show: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastApi | null>(null);
const DURATION_MS = 5000;
let nextId = 1;

const tones: Record<ToastTone, string> = {
  info: 'border-l-accent-pine',
  success: 'border-l-success',
  error: 'border-l-error',
};

/** Toasts: bottom-right on desktop, top on mobile, auto-dismiss after 5 s (design-terv p14). */
export function ToastProvider({
  children,
  closeLabel,
}: {
  children: ReactNode;
  closeLabel: string;
}) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback(
    (id: number) => setItems((cur) => cur.filter((t) => t.id !== id)),
    [],
  );
  const show = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = nextId++;
      setItems((cur) => [...cur, { id, message, tone }]);
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-4 z-[60] flex flex-col gap-2 md:inset-x-auto md:top-auto md:right-6 md:bottom-6 md:w-96"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-md border border-border-subtle border-l-4 bg-surface px-4 py-3 text-body-sm shadow-md',
              tones[t.tone],
            )}
          >
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              aria-label={closeLabel}
              onClick={() => dismiss(t.id)}
              className="-m-2 inline-flex size-11 items-center justify-center rounded-md"
            >
              <X aria-hidden strokeWidth={1.5} className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
