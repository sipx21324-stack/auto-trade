"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { Toaster, toast as sonnerToast } from "sonner";
import { CheckCircle2, AlertTriangle, XCircle, Info, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info" | "warning" | "loading";

type ToastContextValue = {
  /** Legacy-compatible: toast("Saved", "success") */
  toast: (message: string, tone?: ToastTone) => string | number;
  success: (message: string) => string | number;
  error: (message: string) => string | number;
  warning: (message: string) => string | number;
  info: (message: string) => string | number;
  loading: (message: string) => string | number;
  promise: typeof sonnerToast.promise;
  /** Undo action toast */
  undo: (
    message: string,
    onUndo: () => void,
    opts?: { label?: string; duration?: number },
  ) => string | number;
  dismiss: (id?: string | number) => void;
  raw: typeof sonnerToast;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

/** Direct Sonner API for advanced call sites (promise, custom JSX). */
export const toast = sonnerToast;

function toneToast(message: string, tone: ToastTone = "info") {
  switch (tone) {
    case "success":
      return sonnerToast.success(message);
    case "error":
      return sonnerToast.error(message);
    case "warning":
      return sonnerToast.warning(message);
    case "loading":
      return sonnerToast.loading(message);
    default:
      return sonnerToast(message);
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const api = useMemo<ToastContextValue>(() => {
    return {
      toast: toneToast,
      success: (m) => sonnerToast.success(m),
      error: (m) => sonnerToast.error(m),
      warning: (m) => sonnerToast.warning(m),
      info: (m) => sonnerToast(m),
      loading: (m) => sonnerToast.loading(m),
      promise: sonnerToast.promise.bind(sonnerToast),
      undo: (message, onUndo, opts) =>
        sonnerToast(message, {
          duration: opts?.duration ?? 6000,
          action: {
            label: opts?.label ?? "Undo",
            onClick: onUndo,
          },
        }),
      dismiss: (id) => sonnerToast.dismiss(id),
      raw: sonnerToast,
    };
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster
        position="top-center"
        theme="system"
        closeButton
        richColors={false}
        expand={false}
        visibleToasts={5}
        gap={10}
        offset={16}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast: cn(
              "group pointer-events-auto flex w-[min(22rem,calc(100vw-2rem))] items-start gap-3",
              "rounded-xl border border-white/[0.08] bg-[rgb(17_17_19_/_0.78)]",
              "px-3.5 py-3 text-[13px] text-zinc-100 shadow-floating",
              "backdrop-blur-md",
            ),
            title: "text-[13px] font-medium leading-snug text-zinc-50",
            description: "mt-0.5 text-[12px] leading-relaxed text-zinc-400",
            actionButton: cn(
              "ms-auto shrink-0 rounded-lg bg-brand-500 px-2.5 py-1",
              "text-[11px] font-semibold text-[#09090b] transition hover:bg-brand-400",
            ),
            cancelButton: cn(
              "shrink-0 rounded-lg border border-white/10 px-2.5 py-1",
              "text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.06]",
            ),
            closeButton: cn(
              "border border-white/10 bg-[#121214] text-zinc-400",
              "transition hover:bg-white/[0.08] hover:text-white",
            ),
            success: "border-brand-500/25",
            error: "border-loss-500/30",
            warning: "border-warn-500/30",
            info: "border-accent-500/25",
            loading: "border-white/10",
          },
        }}
        icons={{
          success: <CheckCircle2 size={16} className="mt-0.5 text-brand-400" />,
          error: <XCircle size={16} className="mt-0.5 text-loss-500" />,
          warning: <AlertTriangle size={16} className="mt-0.5 text-warn-500" />,
          info: <Info size={16} className="mt-0.5 text-accent-400" />,
          loading: (
            <Loader2 size={16} className="mt-0.5 animate-spin text-zinc-400" />
          ),
        }}
      />
    </ToastContext.Provider>
  );
}

/** Stable helper for non-hook modules (still prefer useToast in components). */
export function notify(message: string, tone: ToastTone = "info") {
  return toneToast(message, tone);
}

export function useNotify() {
  const { toast: t } = useToast();
  return useCallback((message: string, tone?: ToastTone) => t(message, tone), [t]);
}
