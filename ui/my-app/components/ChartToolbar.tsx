"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  CandlestickChart,
  ChevronDown,
  LineChart,
  Maximize2,
  Minimize2,
  Redo2,
  Settings2,
  TrendingUp,
  Undo2,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type ChartInterval =
  | "1"
  | "3"
  | "5"
  | "15"
  | "30"
  | "60"
  | "120"
  | "240"
  | "360"
  | "720"
  | "1D"
  | "1W"
  | "1M";

const PRIMARY_INTERVALS: { id: ChartInterval; label: string }[] = [
  { id: "1", label: "1m" },
  { id: "5", label: "5m" },
  { id: "15", label: "15m" },
  { id: "30", label: "30m" },
  { id: "60", label: "1H" },
  { id: "240", label: "4H" },
  { id: "1D", label: "1D" },
];

const MORE_INTERVALS: { id: ChartInterval; label: string }[] = [
  { id: "3", label: "3m" },
  { id: "120", label: "2H" },
  { id: "360", label: "6H" },
  { id: "720", label: "12H" },
  { id: "1W", label: "1W" },
  { id: "1M", label: "1M" },
];

/** TradingView series style ids */
export type ChartStyle =
  | "bars"
  | "candles"
  | "hollow"
  | "heikin"
  | "line"
  | "lineMarkers"
  | "stepline"
  | "area"
  | "hlcArea"
  | "baseline"
  | "columns"
  | "hilo";

const STYLES: {
  id: ChartStyle;
  label: string;
  icon: typeof CandlestickChart;
}[] = [
  { id: "bars", label: "Bars", icon: BarChart3 },
  { id: "candles", label: "Candles", icon: CandlestickChart },
  { id: "hollow", label: "Hollow candles", icon: CandlestickChart },
  { id: "heikin", label: "Heikin Ashi", icon: CandlestickChart },
  { id: "line", label: "Line", icon: LineChart },
  { id: "lineMarkers", label: "Line with markers", icon: LineChart },
  { id: "stepline", label: "Step line", icon: LineChart },
  { id: "area", label: "Area", icon: Waves },
  { id: "hlcArea", label: "HLC area", icon: Waves },
  { id: "baseline", label: "Baseline", icon: TrendingUp },
  { id: "columns", label: "Columns", icon: BarChart3 },
  { id: "hilo", label: "High-low", icon: BarChart3 },
];

type Props = {
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  chartStyle: ChartStyle;
  onChartStyleChange: (style: ChartStyle) => void;
  onIndicators: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSettings: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  ready?: boolean;
  modeSlot?: ReactNode;
  /** Toggle Long / Sell buttons overlaid on the chart */
  tradeButtons?: boolean;
  onToggleTradeButtons?: () => void;
};

function HoverMenu({
  trigger,
  children,
  align = "start",
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const btnRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);

  const clearClose = () => {
    if (closeTimer.current != null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const scheduleClose = () => {
    clearClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 160);
  };

  const updateCoords = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCoords({
      top: r.bottom + 4,
      left: align === "end" ? r.right : r.left,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onReposition = () => updateCoords();
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  useEffect(() => () => clearClose(), []);

  return (
    <div
      ref={btnRef}
      className="relative"
      onMouseEnter={() => {
        clearClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
    >
      {trigger}
      {open && coords
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                top: coords.top,
                left: align === "end" ? undefined : coords.left,
                right:
                  align === "end"
                    ? window.innerWidth - coords.left
                    : undefined,
              }}
              className="fixed z-[9999] min-w-[11rem] overflow-hidden rounded-lg border border-white/[0.1] bg-[#121216] py-1 shadow-floating"
              onMouseEnter={clearClose}
              onMouseLeave={scheduleClose}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export default function ChartToolbar({
  interval,
  onIntervalChange,
  chartStyle,
  onChartStyleChange,
  onIndicators,
  onUndo,
  onRedo,
  onSettings,
  fullscreen,
  onToggleFullscreen,
  ready = true,
  modeSlot,
  tradeButtons = false,
  onToggleTradeButtons,
}: Props) {
  const moreActive = MORE_INTERVALS.some((i) => i.id === interval);
  const moreLabel =
    MORE_INTERVALS.find((i) => i.id === interval)?.label ?? "More";
  const ActiveStyleIcon =
    STYLES.find((s) => s.id === chartStyle)?.icon ?? CandlestickChart;

  return (
    <div className="relative z-50 flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-[#0b0b0d] px-2 scrollbar-none">
      <div className="flex items-center gap-0.5">
        {PRIMARY_INTERVALS.map((item) => {
          const active = interval === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!ready}
              onClick={() => onIntervalChange(item.id)}
              className={`h-7 min-w-[2rem] rounded-md px-2 text-[11px] font-semibold tabular-nums transition disabled:opacity-40 ${
                active
                  ? "bg-white/10 text-white"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {item.label}
            </button>
          );
        })}

        <HoverMenu
          trigger={
            <button
              type="button"
              disabled={!ready}
              className={cn(
                "inline-flex h-7 items-center gap-0.5 rounded-md px-2 text-[11px] font-semibold transition disabled:opacity-40",
                moreActive
                  ? "bg-white/10 text-white"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200",
              )}
            >
              {moreLabel}
              <ChevronDown size={12} className="opacity-70" />
            </button>
          }
        >
          {MORE_INTERVALS.map((item) => {
            const active = interval === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onIntervalChange(item.id)}
                className={cn(
                  "flex w-full items-center px-3 py-2 text-start text-[12px] transition",
                  active
                    ? "bg-white/[0.06] text-white"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </HoverMenu>
      </div>

      <span className="mx-1 h-4 w-px shrink-0 bg-white/10" aria-hidden />

      <HoverMenu
        trigger={
          <button
            type="button"
            disabled={!ready}
            title="Chart type"
            className="grid h-7 w-7 place-items-center rounded-md bg-white/10 text-white transition disabled:opacity-40"
          >
            <ActiveStyleIcon size={14} strokeWidth={1.8} />
          </button>
        }
      >
        {STYLES.map((item) => {
          const Icon = item.icon;
          const active = chartStyle === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChartStyleChange(item.id)}
              className={cn(
                "flex w-full items-center gap-2.5 px-3 py-2 text-start text-[12px] transition",
                active
                  ? "bg-white/[0.06] text-white"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100",
              )}
            >
              <Icon size={14} strokeWidth={1.8} className="shrink-0 opacity-80" />
              {item.label}
            </button>
          );
        })}
      </HoverMenu>

      <span className="mx-1 h-4 w-px shrink-0 bg-white/10" aria-hidden />

      <button
        type="button"
        disabled={!ready}
        onClick={onIndicators}
        className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold text-zinc-400 transition hover:bg-white/[0.04] hover:text-white disabled:opacity-40"
        title="Indicators"
      >
        <TrendingUp size={14} strokeWidth={1.8} />
        <span className="hidden sm:inline">Indicators</span>
      </button>

      {onToggleTradeButtons ? (
        <button
          type="button"
          disabled={!ready}
          onClick={onToggleTradeButtons}
          title="Long / Sell on chart"
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition disabled:opacity-40",
            tradeButtons
              ? "bg-white/10 text-white"
              : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200",
          )}
        >
          <ArrowUpFromLine size={13} className="text-brand-400" />
          <ArrowDownToLine size={13} className="text-loss-500" />
          <span className="hidden lg:inline">L/S</span>
        </button>
      ) : null}

      <button
        type="button"
        disabled={!ready}
        onClick={onUndo}
        className="grid h-7 w-7 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200 disabled:opacity-40"
        title="Undo"
      >
        <Undo2 size={14} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        disabled={!ready}
        onClick={onRedo}
        className="grid h-7 w-7 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200 disabled:opacity-40"
        title="Redo"
      >
        <Redo2 size={14} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        disabled={!ready}
        onClick={onSettings}
        className="grid h-7 w-7 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200 disabled:opacity-40"
        title="Settings"
      >
        <Settings2 size={14} strokeWidth={1.8} />
      </button>

      <div className="ms-auto flex items-center gap-0.5">
        {modeSlot}
        <button
          type="button"
          onClick={onToggleFullscreen}
          className="grid h-7 w-7 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200"
          title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {fullscreen ? (
            <Minimize2 size={14} strokeWidth={1.8} />
          ) : (
            <Maximize2 size={14} strokeWidth={1.8} />
          )}
        </button>
      </div>
    </div>
  );
}

export function chartStyleToTv(style: ChartStyle): number {
  switch (style) {
    case "bars":
      return 0;
    case "candles":
      return 1;
    case "line":
      return 2;
    case "area":
      return 3;
    case "heikin":
      return 8;
    case "hollow":
      return 9;
    case "baseline":
      return 10;
    case "hilo":
      return 12;
    case "columns":
      return 13;
    case "lineMarkers":
      return 14;
    case "stepline":
      return 15;
    case "hlcArea":
      return 16;
    default:
      return 1;
  }
}

export function resolutionMinutes(interval: ChartInterval): number {
  if (interval === "1D") return 1440;
  if (interval === "1W") return 10080;
  if (interval === "1M") return 43200;
  return Number(interval) || 5;
}

export function normalizeChartInterval(raw?: string | null): ChartInterval {
  const s = (raw ?? "5").trim();
  const allowed: ChartInterval[] = [
    "1",
    "3",
    "5",
    "15",
    "30",
    "60",
    "120",
    "240",
    "360",
    "720",
    "1D",
    "1W",
    "1M",
  ];
  if ((allowed as string[]).includes(s)) return s as ChartInterval;
  return "5";
}
