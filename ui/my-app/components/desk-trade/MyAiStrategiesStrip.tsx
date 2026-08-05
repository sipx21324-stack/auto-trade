"use client";

import { useCallback, useEffect, useState } from "react";
import {
  mineAiStrategies,
  pauseAiStrategy,
  resumeAiStrategy,
  stopAiStrategy,
  type AiStrategyInstance,
} from "@/lib/ai-strategy";

export default function MyAiStrategiesStrip({
  lang = "en",
  refreshKey = 0,
}: {
  lang?: string;
  refreshKey?: number;
}) {
  const isFa = lang === "fa";
  const [rows, setRows] = useState<AiStrategyInstance[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await mineAiStrategies("draft,armed,running,paused,error");
      setRows(
        (data ?? []).filter((r) =>
          ["armed", "running", "paused", "error"].includes(r.status),
        ),
      );
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(t);
  }, [load, refreshKey]);

  if (!rows.length) return null;

  return (
    <div className="border-t border-white/[0.06] bg-[#0a0a0c] px-3 py-2">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-400">
        {isFa ? "استراتژی‌های AI من" : "My AI Strategies"}
      </p>
      <ul className="flex gap-2 overflow-x-auto scroll-thin pb-0.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className="min-w-[200px] shrink-0 rounded-lg border border-white/[0.07] bg-[#111114] px-2.5 py-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-white">
                  {r.name}
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  {r.symbol.replace(/-SWAP-/, "")} · {r.status}
                  {r.positionId ? ` · #${r.positionId}` : ""}
                </p>
                {r.lastError ? (
                  <p className="mt-0.5 line-clamp-1 text-[9px] text-amber-400/90">
                    {r.lastError}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                {r.status === "paused" ? (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => {
                      setBusyId(r.id);
                      void resumeAiStrategy(r.id)
                        .then(() => load())
                        .finally(() => setBusyId(null));
                    }}
                    className="rounded px-1.5 py-0.5 text-[9px] font-bold text-brand-400 hover:bg-white/[0.06]"
                  >
                    {isFa ? "ادامه" : "Resume"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === r.id || r.status === "error"}
                    onClick={() => {
                      setBusyId(r.id);
                      void pauseAiStrategy(r.id)
                        .then(() => load())
                        .finally(() => setBusyId(null));
                    }}
                    className="rounded px-1.5 py-0.5 text-[9px] font-bold text-zinc-400 hover:bg-white/[0.06]"
                  >
                    {isFa ? "توقف موقت" : "Pause"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => {
                    setBusyId(r.id);
                    void stopAiStrategy(r.id)
                      .then(() => load())
                      .finally(() => setBusyId(null));
                  }}
                  className="rounded px-1.5 py-0.5 text-[9px] font-bold text-loss-500 hover:bg-white/[0.06]"
                >
                  {isFa ? "توقف" : "Stop"}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
