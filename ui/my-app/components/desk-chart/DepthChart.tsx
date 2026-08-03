"use client";

import { useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import ChartModeMenu, { type DeskChartMode } from "./ChartModeMenu";

export type DepthLevel = { price: number; qty: number };

function fmtPx(n: number) {
  if (!(n > 0)) return "—";
  if (n >= 1000) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function fmtQty(n: number) {
  if (!(n > 0)) return "0";
  if (n >= 1000) return `${(n / 1000).toFixed(4).replace(/\.?0+$/, "")}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

export default function DepthChart({
  bids,
  asks,
  mode,
  onModeChange,
}: {
  bids: DepthLevel[];
  asks: DepthLevel[];
  mode: DeskChartMode;
  onModeChange: (mode: DeskChartMode) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const model = useMemo(() => {
    const bidSorted = [...bids]
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => b.price - a.price);
    const askSorted = [...asks]
      .filter((l) => l.price > 0 && l.qty > 0)
      .sort((a, b) => a.price - b.price);

    let cum = 0;
    const bidCum: { price: number; cum: number }[] = [];
    for (const l of bidSorted) {
      cum += l.qty;
      bidCum.push({ price: l.price, cum });
    }
    cum = 0;
    const askCum: { price: number; cum: number }[] = [];
    for (const l of askSorted) {
      cum += l.qty;
      askCum.push({ price: l.price, cum });
    }

    const max = Math.max(
      bidCum[bidCum.length - 1]?.cum ?? 0,
      askCum[askCum.length - 1]?.cum ?? 0,
      1,
    );
    const midPx =
      bidSorted[0]?.price && askSorted[0]?.price
        ? (bidSorted[0].price + askSorted[0].price) / 2
        : bidSorted[0]?.price || askSorted[0]?.price || 0;

    const bidLow = bidCum[bidCum.length - 1]?.price ?? midPx;
    const askHigh = askCum[askCum.length - 1]?.price ?? midPx;
    const lo = Math.min(bidLow, midPx);
    const hi = Math.max(askHigh, midPx);
    const span = Math.max(hi - lo, 1e-9);

    const toX = (price: number) => ((price - lo) / span) * 100;
    const toY = (c: number) => 100 - (c / max) * 88;

    // Low→high for bid fill (left side rising toward mid)
    const bidLine = bidCum
      .slice()
      .reverse()
      .map((p) => ({ x: toX(p.price), y: toY(p.cum) }));
    const askLine = askCum.map((p) => ({
      x: toX(p.price),
      y: toY(p.cum),
    }));

    const bidPoly =
      bidLine.length > 0
        ? [
            ...bidLine.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`),
            `${bidLine[bidLine.length - 1]!.x.toFixed(2)},100`,
            `${bidLine[0]!.x.toFixed(2)},100`,
          ].join(" ")
        : "";
    const askPoly =
      askLine.length > 0
        ? [
            ...askLine.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`),
            `${askLine[askLine.length - 1]!.x.toFixed(2)},100`,
            `${askLine[0]!.x.toFixed(2)},100`,
          ].join(" ")
        : "";
    const bidPts = bidLine
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");
    const askPts = askLine
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");

    const priceTicks = Array.from({ length: 6 }, (_, i) => lo + (span * i) / 5);
    const midX = toX(midPx);

    return {
      bidPoly,
      askPoly,
      bidPts,
      askPts,
      prices: priceTicks,
      maxCum: max,
      mid: midPx,
      midX,
    };
  }, [bids, asks]);

  const qtyTicks = useMemo(() => {
    return [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map(
      (f) => model.maxCum * f,
    );
  }, [model.maxCum]);

  const empty = !(bids.length || asks.length);

  return (
    <div
      ref={shellRef}
      className="flex h-full min-h-0 w-full flex-col bg-[#09090b]"
    >
      <div className="relative z-50 flex h-9 shrink-0 items-center justify-end gap-1 border-b border-white/[0.06] bg-[#0b0b0d] px-2">
        <ChartModeMenu value={mode} onChange={onModeChange} />
        <button
          type="button"
          onClick={() => {
            const el = shellRef.current;
            if (!el) return;
            if (document.fullscreenElement === el) {
              void document.exitFullscreen?.();
              setFullscreen(false);
            } else {
              void el.requestFullscreen?.().then(() => setFullscreen(true));
            }
          }}
          className="grid h-7 w-7 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200"
          title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        {empty ? (
          <p className="grid h-full place-items-center text-sm text-zinc-500">
            Waiting for order book…
          </p>
        ) : (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            {model.bidPoly ? (
              <polygon
                points={model.bidPoly}
                fill="rgba(4,172,121,0.28)"
                stroke="none"
              />
            ) : null}
            {model.bidPts ? (
              <polyline
                points={model.bidPts}
                fill="none"
                stroke="#04ac79"
                strokeWidth="0.35"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}

            {model.askPoly ? (
              <polygon
                points={model.askPoly}
                fill="rgba(244,63,94,0.28)"
                stroke="none"
              />
            ) : null}
            {model.askPts ? (
              <polyline
                points={model.askPts}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="0.35"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}

            {model.mid > 0 ? (
              <line
                x1={model.midX}
                y1="0"
                x2={model.midX}
                y2="100"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="0.2"
                vectorEffect="non-scaling-stroke"
                strokeDasharray="1 1"
              />
            ) : null}
          </svg>
        )}

        {!empty ? (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-1 flex justify-between px-3 font-mono text-[10px] tabular-nums text-zinc-500">
              {model.prices.map((p) => (
                <span key={p}>{fmtPx(p)}</span>
              ))}
            </div>
            <div className="pointer-events-none absolute inset-y-8 end-2 flex flex-col justify-between font-mono text-[10px] tabular-nums text-zinc-500">
              {[...qtyTicks].reverse().map((q) => (
                <span key={q}>{fmtQty(q)}</span>
              ))}
            </div>
            {model.mid > 0 ? (
              <div
                className="pointer-events-none absolute bottom-6 -translate-x-1/2 rounded bg-[#121216]/90 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-200 ring-1 ring-white/10"
                style={{ left: `${model.midX}%` }}
              >
                {fmtPx(model.mid)}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
