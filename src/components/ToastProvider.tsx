"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info, RotateCcw, X } from "lucide-react";

export type ToastTone = "default" | "success" | "danger";

export interface ToastInput {
  message: string;
  description?: string;
  countdownText?: (secondsLeft: number) => string;
  tone?: ToastTone;
  durationMs?: number;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

interface ToastItem extends ToastInput {
  id: string;
  durationMs: number;
  expiresAt: number;
}

function ToastCountdown({
  expiresAt,
  renderText,
}: {
  expiresAt: number;
  renderText: (secondsLeft: number) => string;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000))
  );

  useEffect(() => {
    const interval = setInterval(() => {
      const next = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(next);
      if (next <= 0) clearInterval(interval);
    }, 200);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return <span className="tabular-nums">{renderText(secondsLeft)}</span>;
}

interface ToastContextValue {
  toast: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const duration = input.durationMs ?? (input.onUndo ? 6000 : 3800);
      const expiresAt = Date.now() + duration;

      setToasts((prev) => [
        ...prev.slice(-3),
        { ...input, id, durationMs: duration, expiresAt },
      ]);

      const timer = setTimeout(() => {
        dismiss(id);
      }, duration);
      timersRef.current.set(id, timer);

      return id;
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(390px,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((item) => {
          const isDanger = item.tone === "danger";
          const isSuccess = item.tone === "success";

          return (
            <div
              key={item.id}
              role={isDanger ? "alert" : "status"}
              className={`animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg transition-all duration-200 ease-out ${
                isDanger
                  ? "border-[var(--status-danger)]/25 bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-obsidian)] text-white"
              }`}
            >
              {isDanger ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              ) : isSuccess ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  strokeWidth={1.75}
                />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-white/70" strokeWidth={1.75} />
              )}

              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium leading-snug">{item.message}</div>
                {(item.countdownText || item.description) && (
                  <div
                    className={`mt-0.5 text-[12px] ${
                      isDanger ? "text-[var(--status-danger)]/85" : "text-white/70"
                    }`}
                  >
                    {item.countdownText ? (
                      <ToastCountdown
                        expiresAt={item.expiresAt}
                        renderText={item.countdownText}
                      />
                    ) : (
                      item.description
                    )}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {item.onUndo && (
                  <button
                    type="button"
                    onClick={async () => {
                      dismiss(item.id);
                      await item.onUndo?.();
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium transition-colors ${
                      isDanger
                        ? "bg-[var(--status-danger)] text-white hover:opacity-90"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                    {item.undoLabel || "Undo"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className={`rounded-md p-1 transition-colors ${
                    isDanger
                      ? "text-[var(--status-danger)]/70 hover:bg-black/5"
                      : "text-white/60 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
