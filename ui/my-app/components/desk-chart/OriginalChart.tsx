"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { useLivePrice } from "@/lib/useLivePrice";
import ChartModeMenu, { type DeskChartMode } from "./ChartModeMenu";

type Kline = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const INTERVALS = [
  { id: "1m", label: "1m" },
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "30m", label: "30m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
] as const;

const UP = "#0ecb81";
const DOWN = "#f6465d";
const MA7_C = "#f0b90b";
const MA25_C = "#b15bff";
const MA99_C = "#2ec7ec";
const GRID = "rgba(255,255,255,0.06)";
const AXIS = "#71717a";
const BG = "#09090b";
const MIN_BARS = 20;
const DEFAULT_BARS = 120;

function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    out.push(i >= period - 1 ? sum / period : null);
  }
  return out;
}

function fmtPx(n: number) {
  if (!(n > 0) || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: n >= 100 ? 1 : 2,
    maximumFractionDigits: n >= 100 ? 1 : 4,
  });
}

function fmtVol(n: number) {
  if (!(n > 0)) return "0";
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function fmtTime(ms: number) {
  const d = new Date(ms < 1e12 ? ms * 1000 : ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  if (d.getHours() === 0 && d.getMinutes() < 30) return `${mo}-${day}`;
  return `${hh}:${mm}`;
}

function findExtremes(klines: Kline[], window = 6) {
  const highs: { i: number; price: number }[] = [];
  const lows: { i: number; price: number }[] = [];
  for (let i = window; i < klines.length - window; i++) {
    const h = klines[i]!.high;
    const l = klines[i]!.low;
    let isHigh = true;
    let isLow = true;
    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      if (klines[j]!.high >= h) isHigh = false;
      if (klines[j]!.low <= l) isLow = false;
    }
    if (isHigh) highs.push({ i, price: h });
    if (isLow) lows.push({ i, price: l });
  }
  return {
    highs: [...highs].sort((a, b) => b.price - a.price).slice(0, 4),
    lows: [...lows].sort((a, b) => a.price - b.price).slice(0, 4),
  };
}

export default function OriginalChart({
  symbol,
  mode,
  onModeChange,
}: {
  symbol: string;
  mode: DeskChartMode;
  onModeChange: (mode: DeskChartMode) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<{
    chartW: number;
    padL: number;
    padR: number;
    from: number;
    to: number;
  } | null>(null);
  const viewRef = useRef({ size: DEFAULT_BARS, end: 0, follow: true });
  const dragRef = useRef<{ x: number; end: number } | null>(null);

  const [interval, setIntervalId] =
    useState<(typeof INTERVALS)[number]["id"]>("5m");
  const [klines, setKlines] = useState<Kline[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  /** Visible window: [end - size, end) */
  const [viewSize, setViewSize] = useState(DEFAULT_BARS);
  const [viewEnd, setViewEnd] = useState(0);
  const [followLive, setFollowLive] = useState(true);
  const livePx = useLivePrice(symbol);

  viewRef.current = { size: viewSize, end: viewEnd, follow: followLive };

  const load = useCallback(async () => {
    if (!symbol) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        symbol,
        interval,
        limit: "500",
      });
      const res = await fetch(`/api/toobit/market/klines?${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("klines");
      const raw = (await res.json()) as unknown;
      let rows: unknown[] = [];
      if (Array.isArray(raw)) rows = raw;
      else if (
        raw &&
        typeof raw === "object" &&
        Array.isArray((raw as { bars?: unknown }).bars)
      ) {
        rows = (raw as { bars: unknown[] }).bars;
      }
      const parsed: Kline[] = rows
        .map((r) => {
          if (Array.isArray(r) && r.length >= 6) {
            return {
              time: Number(r[0]),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5]),
            };
          }
          if (r && typeof r === "object") {
            const o = r as Record<string, unknown>;
            return {
              time: Number(o.time),
              open: Number(o.open),
              high: Number(o.high),
              low: Number(o.low),
              close: Number(o.close),
              volume: Number(o.volume ?? 0),
            };
          }
          return null;
        })
        .filter((k): k is Kline => !!k && k.close > 0 && Number.isFinite(k.time))
        .sort((a, b) => a.time - b.time);
      setKlines(parsed);
    } catch {
      setKlines([]);
    } finally {
      setLoading(false);
    }
  }, [symbol, interval]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  // Live tip: morph last candle from mark stream
  useEffect(() => {
    if (!(livePx != null && livePx > 0)) return;
    setKlines((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      if (last.close === livePx) return prev;
      const next = prev.slice();
      next[next.length - 1] = {
        ...last,
        close: livePx,
        high: Math.max(last.high, livePx),
        low: Math.min(last.low, livePx),
      };
      return next;
    });
  }, [livePx]);

  // Reset / pin view when data or interval changes
  useEffect(() => {
    if (klines.length === 0) return;
    const size = Math.min(viewRef.current.size || DEFAULT_BARS, klines.length);
    if (viewRef.current.follow || viewRef.current.end <= 0) {
      setViewSize(size);
      setViewEnd(klines.length);
      setFollowLive(true);
    } else {
      setViewEnd((end) => Math.min(Math.max(end, size), klines.length));
    }
  }, [klines.length, interval, symbol]);

  const from = Math.max(0, viewEnd - viewSize);
  const to = Math.min(klines.length, Math.max(from + MIN_BARS, viewEnd));
  const visible = useMemo(() => klines.slice(from, to), [klines, from, to]);

  const closesAll = useMemo(() => klines.map((k) => k.close), [klines]);
  const ma7All = useMemo(() => sma(closesAll, 7), [closesAll]);
  const ma25All = useMemo(() => sma(closesAll, 25), [closesAll]);
  const ma99All = useMemo(() => sma(closesAll, 99), [closesAll]);
  const volMa20All = useMemo(
    () => sma(klines.map((k) => k.volume), 20),
    [klines],
  );

  const extremes = useMemo(() => findExtremes(visible), [visible]);

  const last = klines[klines.length - 1];
  const activeGlobal =
    hoverIdx != null && klines[hoverIdx] ? klines[hoverIdx]! : last;
  const a7 =
    hoverIdx != null ? ma7All[hoverIdx] : ma7All[ma7All.length - 1];
  const a25 =
    hoverIdx != null ? ma25All[hoverIdx] : ma25All[ma25All.length - 1];
  const a99 =
    hoverIdx != null ? ma99All[hoverIdx] : ma99All[ma99All.length - 1];

  const changePct =
    activeGlobal && hoverIdx != null && hoverIdx > 0
      ? ((activeGlobal.close - klines[hoverIdx - 1]!.close) /
          klines[hoverIdx - 1]!.close) *
        100
      : last && klines.length > 1 && klines[klines.length - 2]!.close > 0
        ? ((last.close - klines[klines.length - 2]!.close) /
            klines[klines.length - 2]!.close) *
          100
        : 0;
  const volatility =
    activeGlobal && activeGlobal.low > 0
      ? ((activeGlobal.high - activeGlobal.low) / activeGlobal.low) * 100
      : 0;
  const volActive =
    hoverIdx != null
      ? volMa20All[hoverIdx]
      : volMa20All[volMa20All.length - 1];
  const volBar = activeGlobal?.volume ?? 0;

  const clampView = useCallback(
    (size: number, end: number, total: number) => {
      const s = Math.max(MIN_BARS, Math.min(size, Math.max(total, MIN_BARS)));
      const e = Math.max(s, Math.min(end, total));
      return { size: s, end: e };
    },
    [],
  );

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || visible.length === 0) return;

    const draw = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w < 40 || h < 40) return;

      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      {/* Extra right gutter so price axis isn't glued to the desk edge */}
      const padR = 88;
      const padL = 10;
      const padT = 8;
      const timeH = 22;
      const volH = Math.max(64, Math.floor(h * 0.18));
      const priceH = Math.max(40, h - volH - timeH - padT);
      const chartW = Math.max(40, w - padR - padL);

      layoutRef.current = { chartW, padL, padR, from, to };

      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);

      let minP = Infinity;
      let maxP = -Infinity;
      for (let i = from; i < to; i++) {
        const k = klines[i]!;
        minP = Math.min(minP, k.low);
        maxP = Math.max(maxP, k.high);
        for (const m of [ma7All[i], ma25All[i], ma99All[i]]) {
          if (m != null) {
            minP = Math.min(minP, m);
            maxP = Math.max(maxP, m);
          }
        }
      }
      const span = Math.max(maxP - minP, 1e-9);
      const pad = span * 0.08;
      minP -= pad;
      maxP += pad;
      const priceSpan = maxP - minP;

      const n = to - from;
      const gap = chartW / n;
      const candleW = Math.max(1.5, gap * 0.72);
      const yOf = (p: number) => padT + ((maxP - p) / priceSpan) * priceH;
      const xOf = (globalI: number) =>
        padL + gap * (globalI - from) + gap / 2;

      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.fillStyle = AXIS;
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      for (let i = 0; i <= 5; i++) {
        const y = padT + (priceH * i) / 5;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + chartW, y);
        ctx.stroke();
        const p = maxP - (priceSpan * i) / 5;
        ctx.fillText(fmtPx(p), padL + chartW + 8, y + 4);
      }

      for (let i = from; i < to; i++) {
        const k = klines[i]!;
        const x = xOf(i);
        const up = k.close >= k.open;
        const color = up ? UP : DOWN;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yOf(k.high));
        ctx.lineTo(x, yOf(k.low));
        ctx.stroke();
        const bodyTop = yOf(Math.max(k.open, k.close));
        const bodyBot = yOf(Math.min(k.open, k.close));
        ctx.fillRect(x - candleW / 2, bodyTop, candleW, Math.max(1, bodyBot - bodyTop));
      }

      const drawMa = (series: (number | null)[], color: string) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        let started = false;
        for (let i = from; i < to; i++) {
          const v = series[i];
          if (v == null) continue;
          const x = xOf(i);
          const y = yOf(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawMa(ma7All, MA7_C);
      drawMa(ma25All, MA25_C);
      drawMa(ma99All, MA99_C);

      const mark = (localI: number, price: number, kind: "high" | "low") => {
        const i = from + localI;
        const x = xOf(i);
        const y = yOf(price);
        ctx.fillStyle = "#e4e4e7";
        ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        const label = fmtPx(price);
        if (kind === "high") {
          ctx.fillText(label, x, y - 10);
          ctx.beginPath();
          ctx.moveTo(x, y - 2);
          ctx.lineTo(x - 3.5, y - 7);
          ctx.lineTo(x + 3.5, y - 7);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, y + 2);
          ctx.lineTo(x - 3.5, y + 7);
          ctx.lineTo(x + 3.5, y + 7);
          ctx.closePath();
          ctx.fill();
          ctx.fillText(label, x, y + 18);
        }
      };
      for (const h of extremes.highs) mark(h.i, h.price, "high");
      for (const l of extremes.lows) mark(l.i, l.price, "low");

      if (last && to >= klines.length) {
        const y = yOf(last.close);
        const up = last.close >= last.open;
        ctx.strokeStyle = up ? "rgba(14,203,129,0.45)" : "rgba(246,70,93,0.45)";
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + chartW, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = up ? UP : DOWN;
        ctx.fillRect(padL + chartW + 4, y - 10, padR - 16, 20);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 11px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.fillText(fmtPx(last.close), padL + chartW + 8, y + 4);
      }

      if (hoverIdx != null && hoverIdx >= from && hoverIdx < to) {
        const x = xOf(hoverIdx);
        ctx.strokeStyle = "rgba(255,255,255,0.2)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + priceH + volH);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const volTop = padT + priceH + 4;
      ctx.strokeStyle = GRID;
      ctx.beginPath();
      ctx.moveTo(padL, volTop);
      ctx.lineTo(padL + chartW, volTop);
      ctx.stroke();

      let maxVol = 1;
      for (let i = from; i < to; i++) maxVol = Math.max(maxVol, klines[i]!.volume);
      for (let i = from; i < to; i++) {
        const k = klines[i]!;
        const x = xOf(i);
        const barH = (k.volume / maxVol) * (volH - 20);
        const up = k.close >= k.open;
        ctx.fillStyle = up ? "rgba(14,203,129,0.5)" : "rgba(246,70,93,0.5)";
        ctx.fillRect(x - candleW / 2, volTop + volH - 4 - barH, candleW, barH);
      }

      const timeY = h - 6;
      ctx.fillStyle = AXIS;
      ctx.font = "10px ui-monospace, monospace";
      ctx.textAlign = "center";
      const step = Math.max(1, Math.floor(n / 7));
      for (let i = from; i < to; i += step) {
        ctx.fillText(fmtTime(klines[i]!.time), xOf(i), timeY);
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas.parentElement!);
    return () => ro.disconnect();
  }, [
    visible,
    klines,
    ma7All,
    ma25All,
    ma99All,
    last,
    extremes,
    hoverIdx,
    from,
    to,
  ]);

  const idxFromClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    const layout = layoutRef.current;
    if (!canvas || !layout) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left - layout.padL;
    const local = Math.floor((x / layout.chartW) * (layout.to - layout.from));
    return Math.min(
      layout.to - 1,
      Math.max(layout.from, layout.from + local),
    );
  };

  // Non-passive wheel so zoom doesn't scroll the page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const total = klines.length;
      if (total < MIN_BARS) return;

      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const delta =
          Math.sign(e.deltaY || e.deltaX) *
          Math.max(1, Math.round(viewRef.current.size * 0.05));
        const next = clampView(
          viewRef.current.size,
          viewRef.current.end + delta,
          total,
        );
        setViewEnd(next.end);
        setFollowLive(next.end >= total);
        return;
      }

      const layout = layoutRef.current;
      const rect = canvas.getBoundingClientRect();
      if (!layout) return;
      const cursorX = e.clientX - rect.left - layout.padL;
      const ratio = Math.min(1, Math.max(0, cursorX / layout.chartW));
      const curFrom = Math.max(0, viewRef.current.end - viewRef.current.size);
      const curTo = Math.min(total, viewRef.current.end);
      const anchor = curFrom + ratio * (curTo - curFrom);

      const zoomIn = e.deltaY < 0;
      const factor = zoomIn ? 0.85 : 1.18;
      const newSize = Math.round(viewRef.current.size * factor);
      const clamped = clampView(newSize, viewRef.current.end, total);
      const newFrom = Math.round(anchor - ratio * clamped.size);
      let newEnd = newFrom + clamped.size;
      if (newEnd > total) newEnd = total;
      if (newEnd - clamped.size < 0) newEnd = clamped.size;
      const final = clampView(clamped.size, newEnd, total);
      setViewSize(final.size);
      setViewEnd(final.end);
      setFollowLive(final.end >= total);
    };
    canvas.addEventListener("wheel", handler, { passive: false });
    return () => canvas.removeEventListener("wheel", handler);
  }, [klines.length, clampView]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, end: viewEnd };
    setFollowLive(false);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = idxFromClientX(e.clientX);
    if (idx != null) setHoverIdx(idx);

    const drag = dragRef.current;
    const layout = layoutRef.current;
    if (!drag || !layout) return;
    const dx = e.clientX - drag.x;
    const barsPerPx = (to - from) / layout.chartW;
    const shift = Math.round(-dx * barsPerPx);
    const next = clampView(viewSize, drag.end + shift, klines.length);
    setViewEnd(next.end);
    setFollowLive(next.end >= klines.length);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    try {
      (e.target as HTMLCanvasElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      ref={shellRef}
      dir="ltr"
      className="flex h-full min-h-0 w-full flex-col bg-[#09090b] text-zinc-200"
    >
      <div className="relative z-50 flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0b0b0d] px-2 pe-4">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {INTERVALS.map((iv) => (
            <button
              key={iv.id}
              type="button"
              onClick={() => setIntervalId(iv.id)}
              className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                interval === iv.id
                  ? "bg-white/[0.08] font-semibold text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {iv.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <ChartModeMenu value={mode} onChange={onModeChange} tone="dark" />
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
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-[#09090b]">
        <div className="pointer-events-none absolute start-3 top-2 z-10 max-w-[min(100%,42rem)] space-y-0.5 text-[11px] leading-relaxed">
          {activeGlobal ? (
            <>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums text-zinc-500">
                <span>
                  Open:{" "}
                  <span className="text-zinc-200">{fmtPx(activeGlobal.open)}</span>
                </span>
                <span>
                  High:{" "}
                  <span className="text-zinc-200">{fmtPx(activeGlobal.high)}</span>
                </span>
                <span>
                  Low:{" "}
                  <span className="text-zinc-200">{fmtPx(activeGlobal.low)}</span>
                </span>
                <span>
                  Close:{" "}
                  <span className="text-zinc-200">{fmtPx(activeGlobal.close)}</span>
                </span>
                <span className={changePct >= 0 ? "text-[#0ecb81]" : "text-[#f6465d]"}>
                  Price change: {changePct >= 0 ? "+" : ""}
                  {changePct.toFixed(2)}%
                </span>
                <span className={volatility >= 0 ? "text-[#0ecb81]" : "text-[#f6465d]"}>
                  Volatility: {volatility.toFixed(2)}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                <span className="font-medium text-zinc-200">MA(7,25,99)</span>
                {a7 != null ? (
                  <span style={{ color: MA7_C }}>MA7: {fmtPx(a7)}</span>
                ) : null}
                {a25 != null ? (
                  <span style={{ color: MA25_C }}>MA25: {fmtPx(a25)}</span>
                ) : null}
                {a99 != null ? (
                  <span style={{ color: MA99_C }}>MA99: {fmtPx(a99)}</span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-2.5 tabular-nums text-zinc-500">
                <span className="text-zinc-200">VOL(20)</span>
                <span
                  className={
                    activeGlobal.close >= activeGlobal.open
                      ? "text-[#0ecb81]"
                      : "text-[#f6465d]"
                  }
                >
                  {fmtVol(volBar)}
                </span>
                {volActive != null ? (
                  <span style={{ color: MA7_C }}>MA20: {fmtVol(volActive)}</span>
                ) : null}
              </div>
            </>
          ) : loading ? (
            <span className="text-zinc-500">Loading…</span>
          ) : (
            <span className="text-zinc-500">No data</span>
          )}
        </div>

        {/* end-4: leave gap before order-book column / page edge */}
        <div className="absolute inset-y-0 start-0 end-4">
          <canvas
            ref={canvasRef}
            className="h-full w-full cursor-crosshair touch-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              if (!dragRef.current) setHoverIdx(null);
            }}
          />
        </div>
        {loading && klines.length === 0 ? (
          <p className="absolute inset-0 grid place-items-center text-sm text-zinc-500">
            Loading chart…
          </p>
        ) : null}
      </div>
    </div>
  );
}
