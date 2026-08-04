"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  type BookLevel,
  fmtBookPrice,
  fmtBookQty,
  groupLevels,
  precisionOptions,
  withCumulative,
} from "./types";

type ViewMode = "both" | "asks" | "bids";

function BookRows({
  levels,
  side,
  maxTotal,
  flashes,
  fill,
}: {
  levels: Array<BookLevel & { total: number }>;
  side: "bid" | "ask";
  maxTotal: number;
  flashes: Map<number, "up" | "down">;
  fill?: boolean;
}) {
  const barColor =
    side === "ask" ? "rgba(246, 70, 93, 0.28)" : "rgba(14, 203, 129, 0.28)";

  return (
    <ul
      className={
        fill
          ? "flex h-full min-h-0 flex-col font-mono text-[11px] leading-none tabular-nums"
          : "flex flex-col font-mono text-[11px] leading-none tabular-nums"
      }
    >
      {levels.map((lv) => {
        const pct =
          maxTotal > 0 ? Math.min(100, (lv.total / maxTotal) * 100) : 0;
        const flash = flashes.get(lv.price);
        return (
          <li
            key={`${side}-${lv.price}`}
            className={
              fill
                ? "relative min-h-[18px] flex-1"
                : "relative min-h-[20px]"
            }
          >
            <div
              className={`relative flex h-full w-full items-center px-2.5 ${
                flash === "up"
                  ? "desk-book-tick-up"
                  : flash === "down"
                    ? "desk-book-tick-down"
                    : "hover:bg-white/[0.02]"
              }`}
            >
              {/* Solid depth (Binance-style) — volume readable, not a faint fade */}
              <span
                aria-hidden
                className="desk-depth-bar pointer-events-none absolute inset-y-0 end-0 z-0"
                style={{
                  width: `${pct}%`,
                  backgroundColor: barColor,
                }}
              />
              <span
                className={`relative z-10 w-[38%] font-medium ${
                  side === "ask" ? "text-[#f6465d]" : "text-[#0ecb81]"
                }`}
              >
                {fmtBookPrice(lv.price)}
              </span>
              <span className="relative z-10 w-[31%] text-end font-medium text-zinc-100">
                {fmtBookQty(lv.qty, 4)}
              </span>
              <span className="relative z-10 w-[31%] text-end text-zinc-400">
                {fmtBookQty(lv.total, 2)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function DeskOrderBook({
  bids,
  asks,
  mid,
  mark,
  labels,
}: {
  bids: BookLevel[];
  asks: BookLevel[];
  mid: number;
  mark: number | null;
  labels: {
    price: string;
    qty: string;
    total: string;
    mark: string;
  };
}) {
  const [view, setView] = useState<ViewMode>("both");
  const ticks = useMemo(() => precisionOptions(mid), [mid]);
  const [tick, setTick] = useState<number | null>(null);
  const activeTick = tick ?? ticks[0] ?? 0.01;

  const rowCount = view === "both" ? 12 : 24;

  const asksGrouped = useMemo(() => {
    const g = groupLevels(asks, activeTick, "ask");
    const slice = g.slice(0, rowCount);
    const withCum = withCumulative(slice);
    return [...withCum].reverse();
  }, [asks, activeTick, rowCount]);

  const bidsGrouped = useMemo(() => {
    const g = groupLevels(bids, activeTick, "bid");
    const slice = g.slice(0, rowCount);
    return withCumulative(slice);
  }, [bids, activeTick, rowCount]);

  const maxTotal = useMemo(() => {
    const all = [...asksGrouped, ...bidsGrouped];
    return all.reduce((m, l) => Math.max(m, l.total), 0);
  }, [asksGrouped, bidsGrouped]);

  const bestAsk = asksGrouped.length
    ? asksGrouped[asksGrouped.length - 1]!.price
    : 0;
  const bestBid = bidsGrouped.length ? bidsGrouped[0]!.price : 0;
  const spread =
    bestAsk > 0 && bestBid > 0 ? Math.max(0, bestAsk - bestBid) : 0;
  const spreadPct =
    mid > 0 && spread > 0 ? (spread / mid) * 100 : 0;

  // Always from both sides (not current view) — deepest cumulative = visible depth
  const { bidPct, askPct } = useMemo(() => {
    const bidDepth = withCumulative(
      groupLevels(bids, activeTick, "bid").slice(0, 12),
    ).at(-1)?.total;
    const askDepth = withCumulative(
      groupLevels(asks, activeTick, "ask").slice(0, 12),
    ).at(-1)?.total;
    const b = Number.isFinite(bidDepth) ? (bidDepth as number) : 0;
    const a = Number.isFinite(askDepth) ? (askDepth as number) : 0;
    const t = a + b;
    if (!(t > 0)) return { bidPct: 50, askPct: 50 };
    const bp = Math.max(0, Math.min(100, (b / t) * 100));
    return { bidPct: bp, askPct: 100 - bp };
  }, [bids, asks, activeTick]);

  const showAsks = view === "both" || view === "asks";
  const showBids = view === "both" || view === "bids";

  const prevQty = useRef<Map<string, number>>(new Map());
  const [flashes, setFlashes] = useState<Map<number, "up" | "down">>(
    () => new Map(),
  );
  const prevMid = useRef<number | null>(null);
  const [midDir, setMidDir] = useState<"up" | "down" | null>(null);
  const [midFlash, setMidFlash] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    const next = new Map<number, "up" | "down">();
    const scan = (
      levels: Array<BookLevel & { total: number }>,
      side: string,
    ) => {
      for (const lv of levels) {
        const key = `${side}:${lv.price}`;
        const prev = prevQty.current.get(key);
        // Ignore tiny qty jitter on liquid books (BTC) — only flash meaningful moves
        if (prev != null && prev !== lv.qty) {
          const delta = Math.abs(lv.qty - prev);
          const rel = prev > 0 ? delta / prev : 1;
          if (delta >= 0.001 && rel >= 0.08) {
            next.set(lv.price, lv.qty > prev ? "up" : "down");
          }
        }
        prevQty.current.set(key, lv.qty);
      }
    };
    scan(asksGrouped, "ask");
    scan(bidsGrouped, "bid");
    if (next.size === 0) return;
    // Cap how many rows flash at once so the book doesn't strobe
    if (next.size > 4) {
      const kept = [...next.entries()].slice(0, 4);
      next.clear();
      for (const [p, d] of kept) next.set(p, d);
    }
    setFlashes(next);
    const t = window.setTimeout(() => setFlashes(new Map()), 280);
    return () => window.clearTimeout(t);
  }, [asksGrouped, bidsGrouped]);

  useEffect(() => {
    if (!(mid > 0)) return;
    const prev = prevMid.current;
    prevMid.current = mid;
    if (prev == null || prev === mid) return;
    const dir = mid > prev ? "up" : "down";
    setMidDir(dir);
    setMidFlash(dir);
    const t = window.setTimeout(() => setMidFlash(null), 420);
    return () => window.clearTimeout(t);
  }, [mid]);

  const midColor =
    midDir === "up"
      ? "text-[#0ecb81]"
      : midDir === "down"
        ? "text-[#f6465d]"
        : mid > 0
          ? "text-white"
          : "text-zinc-500";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#0b0b0d]" dir="ltr">
      <div className="flex shrink-0 items-center justify-between gap-1 border-b border-white/[0.05] px-2 py-1.5">
        <div className="flex items-center gap-0.5 rounded bg-white/[0.03] p-0.5">
          {(
            [
              ["both", "B/A"],
              ["asks", "Ask"],
              ["bids", "Bid"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`rounded px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition ${
                view === id
                  ? "bg-white/[0.1] text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={String(activeTick)}
          onChange={(e) => setTick(Number(e.target.value))}
          className="h-6 rounded border border-white/[0.08] bg-[#121214] px-1.5 font-mono text-[10px] text-zinc-300 outline-none"
          title="Price precision"
        >
          {ticks.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="flex shrink-0 items-center px-2.5 py-1 text-[9px] font-medium uppercase tracking-wide text-zinc-600">
        <span className="w-[38%]">{labels.price}</span>
        <span className="w-[31%] text-end">{labels.qty}</span>
        <span className="w-[31%] text-end">{labels.total}</span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {showAsks ? (
          <div
            className={`min-h-0 overflow-hidden ${
              view === "both" ? "flex-[1_1_0%]" : "flex-1"
            }`}
          >
            <BookRows
              levels={asksGrouped}
              side="ask"
              maxTotal={maxTotal}
              flashes={flashes}
              fill
            />
          </div>
        ) : null}

        {view === "both" ? (
          <div
            className={`shrink-0 border-y border-white/[0.07] bg-[#101012] px-2.5 py-2 ${
              midFlash === "up"
                ? "desk-book-tick-up"
                : midFlash === "down"
                  ? "desk-book-tick-down"
                  : ""
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span
                  className={`font-mono text-[15px] font-semibold tabular-nums tracking-tight ${midColor}`}
                >
                  {fmtBookPrice(mid)}
                </span>
                {midDir === "up" ? (
                  <span className="ms-1 text-[10px] text-[#0ecb81]">↑</span>
                ) : midDir === "down" ? (
                  <span className="ms-1 text-[10px] text-[#f6465d]">↓</span>
                ) : null}
              </div>
              <div className="text-end">
                <span className="block text-[9px] uppercase tracking-wide text-zinc-600">
                  {labels.mark}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                  {mark != null && mark > 0 ? fmtBookPrice(mark) : "—"}
                </span>
              </div>
            </div>
            {spread > 0 ? (
              <div className="mt-1 flex items-center justify-between font-mono text-[9px] tabular-nums text-zinc-600">
                <span>
                  Spread {fmtBookPrice(spread)}
                  {spreadPct > 0 ? ` (${spreadPct.toFixed(3)}%)` : ""}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {showBids ? (
          <div
            className={`min-h-0 overflow-hidden ${
              view === "both" ? "flex-[1_1_0%]" : "flex-1"
            }`}
          >
            <BookRows
              levels={bidsGrouped}
              side="bid"
              maxTotal={maxTotal}
              flashes={flashes}
              fill
            />
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-white/[0.06] px-2.5 py-2">
        <div className="flex items-center gap-2">
          <span className="w-11 shrink-0 font-mono text-[10px] tabular-nums text-[#0ecb81]">
            B {bidPct.toFixed(0)}%
          </span>
          <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-white/[0.08]">
            <div
              className="absolute inset-y-0 start-0 bg-[#0ecb81] transition-[width] duration-300 ease-out"
              style={{ width: `${bidPct}%` }}
            />
            <div
              className="absolute inset-y-0 end-0 bg-[#f6465d] transition-[width] duration-300 ease-out"
              style={{ width: `${askPct}%` }}
            />
          </div>
          <span className="w-11 shrink-0 text-end font-mono text-[10px] tabular-nums text-[#f6465d]">
            {askPct.toFixed(0)}% S
          </span>
        </div>
      </div>
    </div>
  );
}
