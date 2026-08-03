"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type DeskChartMode = "original" | "tradingview" | "depth";

const MODES: { id: DeskChartMode; label: string }[] = [
  { id: "original", label: "Original" },
  { id: "tradingview", label: "TradingView" },
  { id: "depth", label: "Depth" },
];

export default function ChartModeMenu({
  value,
  onChange,
  className,
  tone = "dark",
}: {
  value: DeskChartMode;
  onChange: (mode: DeskChartMode) => void;
  className?: string;
  /** Match chart chrome — Original is light. */
  tone?: "dark" | "light";
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number } | null>(
    null,
  );
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const label = MODES.find((m) => m.id === value)?.label ?? "Original";

  const updateCoords = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCoords({
      top: r.bottom + 4,
      right: window.innerWidth - r.right,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onReposition = () => updateCoords();
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  return (
    <div className={cn("relative z-50", className)}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition",
          tone === "light"
            ? "text-[#1e2329] hover:bg-[#f5f5f5]"
            : "text-zinc-300 hover:bg-white/[0.06] hover:text-white",
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {label}
        <ChevronDown size={12} className="opacity-70" />
      </button>
      {open && coords
        ? createPortal(
            <ul
              ref={menuRef}
              role="listbox"
              style={{ top: coords.top, right: coords.right }}
              className={cn(
                "fixed z-[9999] min-w-[9.5rem] overflow-hidden rounded-lg py-1 shadow-lg",
                tone === "light"
                  ? "border border-black/10 bg-white"
                  : "border border-white/[0.1] bg-[#121216] shadow-floating",
              )}
            >
              {MODES.map((m) => {
                const active = m.id === value;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(m.id);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-[12px] transition",
                        tone === "light"
                          ? active
                            ? "bg-[#f5f5f5] font-medium text-[#1e2329]"
                            : "text-[#848e9c] hover:bg-[#fafafa] hover:text-[#1e2329]"
                          : active
                            ? "bg-white/[0.06] text-white"
                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100",
                      )}
                    >
                      {m.label}
                      {active ? (
                        <Check
                          size={13}
                          className={
                            tone === "light" ? "text-[#0ecb81]" : "text-brand-400"
                          }
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}
