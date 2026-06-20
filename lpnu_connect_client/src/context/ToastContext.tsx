/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

type ToastType = 'success' | 'error';

interface ToastInput {
  title: string;
  message?: string;
  duration?: number;
}

interface Toast extends ToastInput {
  id: string;
  type: ToastType;
}

interface ToastContextValue {
  success: (toast: ToastInput | string) => void;
  error: (toast: ToastInput | string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const normalizeToast = (toast: ToastInput | string): ToastInput =>
  typeof toast === 'string' ? { title: toast } : toast;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Record<string, number>>({});

  const dismiss = useCallback((id: string) => {
    window.clearTimeout(timersRef.current[id]);
    delete timersRef.current[id];
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastType, input: ToastInput | string) => {
      const toast = normalizeToast(input);
      const id = window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
      const duration = toast.duration ?? 4200;

      setToasts((current) => [
        ...current.slice(-3),
        {
          ...toast,
          id,
          type,
        },
      ]);

      timersRef.current[id] = window.setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (toast) => pushToast('success', toast),
      error: (toast) => pushToast('error', toast),
      dismiss,
    }),
    [dismiss, pushToast],
  );

  useEffect(
    () => () => {
      Object.values(timersRef.current).forEach((timer) => window.clearTimeout(timer));
    },
    [],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 top-16 z-[80] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3 sm:right-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex gap-3 rounded-lg border bg-white p-4 shadow-xl ${
              toast.type === 'success' ? 'border-green-200' : 'border-red-200'
            }`}
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                toast.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
              }`}
              aria-hidden="true"
            >
              {toast.type === 'success' ? (
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#191919]">{toast.title}</p>
              {toast.message ? <p className="mt-1 text-sm text-[#666666]">{toast.message}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
              aria-label="Dismiss notification"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
};
