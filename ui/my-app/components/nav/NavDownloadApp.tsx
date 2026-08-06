"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Download, Smartphone, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const EASE = [0.22, 1, 0.36, 1] as const;

export default function NavDownloadApp() {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [canPrompt, setCanPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferred.current = e as BeforeInstallPromptEvent;
      setCanPrompt(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", () => {
      deferred.current = null;
      setCanPrompt(false);
      setOpen(false);
    });
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 24);
      let left = r.right - width;
      left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
      setCoords({
        top: Math.round(r.bottom + 8),
        left: Math.round(left),
      });
    };
    place();
    const onDoc = (e: MouseEvent) => {
      const n = e.target as Node;
      if (triggerRef.current?.contains(n) || panelRef.current?.contains(n)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", place);
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleInstall() {
    const ev = deferred.current;
    if (!ev) return;
    setBusy(true);
    try {
      await ev.prompt();
      await ev.userChoice;
      deferred.current = null;
      setCanPrompt(false);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const portal =
    typeof document !== "undefined" &&
    createPortal(
      <AnimatePresence>
        {open && coords ? (
          <motion.div
            key="download-panel"
            ref={panelRef}
            role="dialog"
            aria-label={t(lang, "nav.downloadApp")}
            style={{
              top: coords.top,
              left: coords.left,
              zIndex: 2147483002,
            }}
            className="fixed w-[min(320px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#1c1c1e] shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.18, ease: EASE }}
          >
            <div className="flex items-start justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                  <Smartphone size={18} strokeWidth={1.75} />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-white">
                    {t(lang, "nav.downloadApp")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {t(lang, "nav.downloadAppSub")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200"
                aria-label={t(lang, "pwa.dismiss")}
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 px-4 py-3.5">
              <p className="text-[12px] leading-relaxed text-zinc-400">
                {canPrompt
                  ? t(lang, "pwa.installHint")
                  : t(lang, "pwa.manualInstall")}
              </p>
              {canPrompt ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInstall()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-3 py-2.5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-50"
                >
                  <Download size={16} strokeWidth={2} />
                  {t(lang, "pwa.install")}
                </button>
              ) : (
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500">
                  {t(lang, "nav.downloadAppHint")}
                </div>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>,
      document.body,
    );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={t(lang, "nav.downloadApp")}
        onClick={() => setOpen((v) => !v)}
        className="grid h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-surface-sunken/60 hover:text-foreground"
      >
        <Download size={18} strokeWidth={1.75} />
      </button>
      {portal}
    </>
  );
}
