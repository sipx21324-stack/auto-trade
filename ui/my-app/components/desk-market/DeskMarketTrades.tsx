"use client";

import { useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type MarketTrade,
  fmtBookPrice,
  fmtBookQty,
  fmtTradeTime,
} from "./types";

type Row = MarketTrade & { key: string; flash?: "up" | "down" };

const ROW_H = 26;

function tradeKey(tr: MarketTrade & { id?: string }) {
  return (
    (tr as { id?: string }).id ??
    `${tr.time}|${tr.price}|${tr.qty}|${tr.side}`
  );
}

export default function DeskMarketTrades({
  symbol,
  trades = [],
  labels,
}: {
  symbol: string;
  /** Live tape from parent market stream (Redis/WS hydrated). */
  trades?: MarketTrade[];
  labels: { price: string; qty: string; time: string };
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const primed = useRef(false);
  const seen = useRef<Set<string>>(new Set());
  const parentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    primed.current = false;
    seen.current = new Set();
    setRows([]);
  }, [symbol]);

  useEffect(() => {
    if (!trades.length) {
      if (!primed.current) setRows([]);
      return;
    }
    const next: Row[] = [];
    const nextSeen = new Set<string>();
    for (let i = 0; i < trades.length; i++) {
      const tr = trades[i]!;
      const id = tradeKey(tr);
      nextSeen.add(id);
      const isNew = primed.current && !seen.current.has(id);
      next.push({
        ...tr,
        key: `${id}-${i}`,
        flash: isNew ? (tr.side === "buy" ? "up" : "down") : undefined,
      });
    }
    seen.current = nextSeen;
    primed.current = true;
    setRows(next);

    if (next.some((r) => r.flash)) {
      const t = window.setTimeout(() => {
        setRows((prev) => prev.map((r) => ({ ...r, flash: undefined })));
      }, 480);
      return () => window.clearTimeout(t);
    }
  }, [trades]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  });

  return (
    <div className="flex h-full min-h-0 flex-col" dir="ltr">
      <div className="flex shrink-0 items-center border-b border-white/[0.04] px-2.5 py-1.5 text-[9px] font-medium uppercase tracking-wide text-zinc-600">
        <span className="w-[40%]">{labels.price}</span>
        <span className="w-[30%] text-end">{labels.qty}</span>
        <span className="w-[30%] text-end">{labels.time}</span>
      </div>
      <div
        ref={parentRef}
        className="min-h-0 flex-1 overflow-y-auto scroll-thin"
      >
        {rows.length === 0 ? (
          <p className="px-3 py-10 text-center text-[11px] text-zinc-600">
            Waiting for prints…
          </p>
        ) : (
          <div
            className="relative w-full font-mono text-[11px] leading-none tabular-nums"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((vRow) => {
              const tr = rows[vRow.index]!;
              const buy = tr.side === "buy";
              return (
                <div
                  key={tr.key}
                  className={`absolute start-0 top-0 flex w-full items-center px-2.5 transition-colors hover:bg-white/[0.03] ${
                    tr.flash === "up"
                      ? "desk-tick-up"
                      : tr.flash === "down"
                        ? "desk-tick-down"
                        : ""
                  }`}
                  style={{
                    height: vRow.size,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  <span
                    className={`w-[40%] font-medium ${
                      buy ? "text-brand-400" : "text-loss-500"
                    }`}
                  >
                    {fmtBookPrice(tr.price)}
                  </span>
                  <span className="w-[30%] text-end text-zinc-400">
                    {fmtBookQty(tr.qty, 4)}
                  </span>
                  <span className="w-[30%] text-end text-zinc-600">
                    {fmtTradeTime(tr.time)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
