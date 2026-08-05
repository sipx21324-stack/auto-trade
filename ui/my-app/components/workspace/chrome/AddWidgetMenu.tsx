"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { listWidgets } from "../registry/register";
import { collectWidgetIds } from "../engine/layout-ops";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";
import type { WidgetCategory } from "../registry/types";

const CATEGORY_ORDER: WidgetCategory[] = [
  "market",
  "trading",
  "portfolio",
  "ai",
  "info",
  "marketplace",
];

const CATEGORY_LABEL: Record<WidgetCategory, string> = {
  market: "Market",
  trading: "Trading",
  portfolio: "Portfolio",
  ai: "AI",
  info: "Info",
  marketplace: "Marketplace",
};

export default function AddWidgetMenu() {
  const [open, setOpen] = useState(false);
  const addWidget = useUserWorkspaceStore((s) => s.addWidget);
  const layout = useUserWorkspaceStore((s) => s.layout);
  const floats = useUserWorkspaceStore((s) => s.floats);
  const openIds = useMemo(
    () => collectWidgetIds(layout, floats),
    [layout, floats],
  );
  const widgets = useMemo(() => listWidgets(), []);

  const grouped = useMemo(() => {
    const map = new Map<WidgetCategory, typeof widgets>();
    for (const w of widgets) {
      const cat = w.category ?? "info";
      const list = map.get(cat) ?? [];
      list.push(w);
      map.set(cat, list);
    }
    return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => ({
      category: c,
      items: map.get(c)!,
    }));
  }, [widgets]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-7 items-center gap-1 rounded-sm border border-white/[0.08] bg-white/[0.03] px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400 transition hover:border-white/[0.14] hover:text-zinc-200"
      >
        <Plus className="h-3.5 w-3.5" />
        Add Widget
      </button>
      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <div className="absolute end-0 top-full z-50 mt-1 max-h-[360px] min-w-[240px] overflow-y-auto rounded-md border border-white/[0.1] bg-[#121214] py-1 shadow-xl scroll-thin">
            {grouped.map((g) => (
              <div key={g.category}>
                <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.1em] text-zinc-600">
                  {CATEGORY_LABEL[g.category]}
                </div>
                {g.items.map((w) => {
                  const already = openIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={already && !w.marketplace}
                      onClick={() => {
                        addWidget(w.id, w.marketplace ? "float" : "right");
                        setOpen(false);
                      }}
                      className="flex w-full flex-col px-3 py-2 text-start transition hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                        {w.title}
                        {w.marketplace ? (
                          <span className="text-[8px] font-bold uppercase text-brand-400/80">
                            new
                          </span>
                        ) : already ? (
                          <span className="text-[9px] uppercase text-zinc-600">
                            open
                          </span>
                        ) : null}
                      </span>
                      {w.description ? (
                        <span className="text-[10px] text-zinc-600">
                          {w.description}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
