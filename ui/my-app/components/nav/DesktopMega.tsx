"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { MegaPanel } from "@/components/nav/MegaPanel";
import type { MegaChild, MegaPanelKind } from "@/components/nav/types";

const EASE = [0.22, 1, 0.36, 1] as const;

export function DesktopMega({
  id,
  label,
  items,
  panel,
  active,
}: {
  id: string;
  label: string;
  items: MegaChild[];
  panel: MegaPanelKind;
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLLIElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduceMotion = useReducedMotion();

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 16;
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const width = Math.min(980, vw - pad * 2);
    let left = r.left + r.width / 2 - width / 2;
    left = Math.max(pad, Math.min(left, vw - width - pad));
    const top = Math.round(r.bottom + 8);
    const maxHeight = Math.max(260, Math.min(520, vh - top - pad));
    setCoords({ top, left, width, maxHeight });
  }, []);

  const closeNow = useCallback(() => {
    clearTimers();
    setOpen(false);
  }, [clearTimers]);

  useEffect(() => {
    clearTimers();
    setOpen(false);
  }, [pathname, clearTimers]);

  useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    place();
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeNow();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNow();
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, closeNow]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  function openSoon() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (open) {
      place();
      return;
    }
    if (openTimer.current) return;
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      window.dispatchEvent(
        new CustomEvent("celorax:mega-open", { detail: { id } }),
      );
      place();
      setOpen(true);
    }, 140);
  }

  function closeSoon() {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, 240);
  }

  function toggleClick() {
    clearTimers();
    if (open) {
      setOpen(false);
      return;
    }
    window.dispatchEvent(
      new CustomEvent("celorax:mega-open", { detail: { id } }),
    );
    place();
    setOpen(true);
  }

  useEffect(() => {
    const onPeer = (e: Event) => {
      const peerId = (e as CustomEvent<{ id: string }>).detail?.id;
      if (peerId && peerId !== id) closeNow();
    };
    window.addEventListener("celorax:mega-open", onPeer);
    return () => window.removeEventListener("celorax:mega-open", onPeer);
  }, [id, closeNow]);

  const portal =
    typeof document !== "undefined" &&
    createPortal(
      <AnimatePresence>
        {open && coords ? (
          <>
            <motion.div
              key={`${id}-dim`}
              aria-hidden
              className="pointer-events-none fixed inset-0 bg-black/35"
              style={{ zIndex: 2147483000 }}
              initial={{ opacity: reduceMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.14 }}
            />
            <div
              aria-hidden
              className="fixed"
              style={{
                top: Math.max(0, coords.top - 12),
                left: coords.left,
                width: coords.width,
                height: 16,
                zIndex: 2147483001,
              }}
              onMouseEnter={openSoon}
              onMouseLeave={closeSoon}
            />
            <motion.div
              key={`${id}-panel`}
              ref={menuRef}
              style={{
                top: coords.top,
                left: coords.left,
                width: coords.width,
                maxHeight: coords.maxHeight,
                zIndex: 2147483002,
              }}
              className="fixed flex flex-col overflow-hidden rounded-2xl bg-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.35),0_12px_32px_rgba(0,0,0,0.5)]"
              onMouseEnter={openSoon}
              onMouseLeave={closeSoon}
              initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{
                duration: reduceMotion ? 0.1 : 0.18,
                ease: EASE,
              }}
            >
              <MegaPanel items={items} panel={panel} onNavigate={closeNow} />
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>,
      document.body,
    );

  return (
    <li
      ref={triggerRef}
      className="relative"
      onMouseEnter={openSoon}
      onMouseLeave={closeSoon}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={toggleClick}
        className={`relative flex items-center gap-1 rounded-xl px-3.5 py-2 text-[13px] font-medium tracking-wide transition-colors duration-150 ${
          active || open
            ? "bg-white/[0.08] text-foreground"
            : "text-muted hover:bg-white/[0.05] hover:text-foreground"
        }`}
      >
        {label}
        <ChevronDown
          size={14}
          className={`opacity-70 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {portal}
    </li>
  );
}
