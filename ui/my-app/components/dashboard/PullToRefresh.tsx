"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

const THRESHOLD = 72;
const MAX_PULL = 110;

/**
 * Touch pull-to-refresh for mobile dashboard scroll regions.
 * Triggers Next.js router.refresh() when pulled past the threshold.
 */
export default function PullToRefresh({
  children,
  className = "",
  disabled = false,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const startY = useRef(0);
  const pulling = useRef(false);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const setPullBoth = useCallback((v: number) => {
    pullRef.current = v;
    setPull(v);
  }, []);

  const reset = useCallback(() => {
    pulling.current = false;
    startY.current = 0;
    setPullBoth(0);
  }, [setPullBoth]);

  const doRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setPullBoth(THRESHOLD);
    try {
      router.refresh();
      await new Promise((r) => window.setTimeout(r, 650));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
      reset();
    }
  }, [reset, router, setPullBoth]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || disabled) return;

    const onStart = (e: TouchEvent) => {
      if (refreshingRef.current) return;
      if (el.scrollTop > 0) return;
      startY.current = e.touches[0]?.clientY ?? 0;
      pulling.current = true;
    };

    const onMove = (e: TouchEvent) => {
      if (!pulling.current || refreshingRef.current) return;
      if (el.scrollTop > 0) {
        reset();
        return;
      }
      const y = e.touches[0]?.clientY ?? 0;
      const dy = y - startY.current;
      if (dy <= 0) {
        setPullBoth(0);
        return;
      }
      const resisted = Math.min(MAX_PULL, dy * 0.45);
      setPullBoth(resisted);
      if (resisted > 8) e.preventDefault();
    };

    const onEnd = () => {
      if (!pulling.current) return;
      if (pullRef.current >= THRESHOLD && !refreshingRef.current) {
        void doRefresh();
        return;
      }
      reset();
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);

    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [disabled, doRefresh, reset, setPullBoth]);

  const progress = Math.min(1, pull / THRESHOLD);
  const showIndicator = pull > 4 || refreshing;

  return (
    <div ref={scrollerRef} className={`relative touch-pan-y ${className}`}>
      <div
        aria-hidden={!showIndicator}
        className="pointer-events-none sticky top-0 z-20 flex justify-center overflow-hidden"
        style={{
          height: showIndicator ? Math.max(pull, refreshing ? 44 : 0) : 0,
          transition: pulling.current ? "none" : "height 180ms ease",
        }}
      >
        <div
          className={`mt-1 flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface shadow-sm transition-opacity ${
            showIndicator ? "opacity-100" : "opacity-0"
          }`}
          style={{
            transform: refreshing
              ? undefined
              : `scale(${0.65 + progress * 0.35}) rotate(${progress * 180}deg)`,
          }}
        >
          <Loader2
            size={18}
            className={`text-brand-500 ${refreshing ? "animate-spin" : ""}`}
            style={{ opacity: refreshing ? 1 : 0.35 + progress * 0.65 }}
          />
        </div>
      </div>
      {children}
    </div>
  );
}
