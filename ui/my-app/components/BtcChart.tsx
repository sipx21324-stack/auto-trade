"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import ChartToolbar, {
  chartStyleToTv,
  normalizeChartInterval,
  resolutionMinutes,
  type ChartInterval,
  type ChartStyle,
} from "@/components/ChartToolbar";
import ChartModeMenu, {
  type DeskChartMode,
} from "@/components/desk-chart/ChartModeMenu";
import { createToobitDatafeed } from "@/lib/toobit-datafeed";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import type { AutotradeSignal } from "@/lib/signals";

declare global {
  interface Window {
    TradingView?: {
      widget: new (options: Record<string, unknown>) => unknown;
    };
  }
}

interface ChartApi {
  createShape: (
    point: { time: number; price?: number },
    options: Record<string, unknown>,
  ) => unknown;
  removeEntity: (id: unknown) => void;
  setResolution: (resolution: string, onReady?: () => void) => void;
  setVisibleRange?: (range: { from: number; to: number }) => Promise<void> | void;
  setBarSpacing?: (spacing: number) => void;
  applyOverrides?: (overrides: Record<string, unknown>) => void;
  getSeries?: () => { setChartStyleType?: (style: number) => void };
  setChartType?: (type: number) => void;
  executeActionById?: (actionId: string) => void;
}

interface ChartWidget {
  remove?: () => void;
  chart?: () => ChartApi;
  activeChart?: () => ChartApi;
  onChartReady?: (cb: () => void) => void;
  applyOverrides?: (overrides: Record<string, unknown>) => void;
}

const CANDLE_OVERRIDES: Record<string, unknown> = {
  "mainSeriesProperties.style": 1, // Candles
  "mainSeriesProperties.candleStyle.upColor": "#04ac79",
  "mainSeriesProperties.candleStyle.downColor": "#f43f5e",
  "mainSeriesProperties.candleStyle.borderUpColor": "#04ac79",
  "mainSeriesProperties.candleStyle.borderDownColor": "#f43f5e",
  "mainSeriesProperties.candleStyle.wickUpColor": "rgba(4,172,121,0.75)",
  "mainSeriesProperties.candleStyle.wickDownColor": "rgba(244,63,94,0.7)",
  "mainSeriesProperties.candleStyle.drawWick": true,
  "mainSeriesProperties.candleStyle.drawBorder": true,
  "paneProperties.background": "#09090b",
  "paneProperties.backgroundType": "solid",
  "paneProperties.vertGridProperties.color": "rgba(255,255,255,0.035)",
  "paneProperties.horzGridProperties.color": "rgba(255,255,255,0.035)",
  "scalesProperties.textColor": "rgba(161,161,170,0.9)",
  "scalesProperties.lineColor": "rgba(255,255,255,0.06)",
};

function fmtPx(n: number) {
  return n.toLocaleString(undefined, {
    maximumFractionDigits: n >= 1000 ? 1 : 4,
  });
}

/** Delicate entry / SL overlays — thin lines, soft labels, small markers. */
function drawSignalOnChart(chartApi: ChartApi, signal: AutotradeSignal) {
  const ts = Math.floor(new Date(signal.timestamp).getTime() / 1000);
  const entryPrice = signal.entryPrice
    ? Number(signal.entryPrice)
    : signal.candleData?.close;
  if (!entryPrice) return { shapes: [] };

  const isBuy = signal.signalType === "BUY";
  const entryColor = isBuy ? "rgba(52, 211, 153, 0.85)" : "rgba(251, 113, 133, 0.85)";
  const entrySoft = isBuy ? "rgba(52, 211, 153, 0.55)" : "rgba(251, 113, 133, 0.55)";
  const shapes: unknown[] = [];

  // Small entry marker (not a loud arrow)
  try {
    const marker = chartApi.createShape(
      { time: ts, price: entryPrice },
      {
        shape: isBuy ? "arrow_up" : "arrow_down",
        lock: true,
        disableSelection: true,
        disableSave: true,
        disableUndo: true,
        showLabel: false,
        overrides: {
          color: entryColor,
          backgroundColor: entryColor,
          transparency: 25,
          size: "small",
          fontsize: 10,
        },
      },
    );
    if (marker) shapes.push(marker);
  } catch (e) {
    console.warn("Failed to draw entry marker:", e);
  }

  // Entry — thin solid hairline
  try {
    const entryShape = chartApi.createShape(
      { time: ts, price: entryPrice },
      {
        shape: "horizontal_line",
        lock: true,
        disableSelection: true,
        disableSave: true,
        disableUndo: true,
        showLabel: true,
        showPrice: true,
        text: `Entry  ${fmtPx(entryPrice)}`,
        overrides: {
          linecolor: entrySoft,
          color: entrySoft,
          linewidth: 1,
          linestyle: 0,
          showLabel: true,
          showPrice: true,
          fontsize: 10,
          bold: false,
          textcolor: entryColor,
          horzLabelsAlign: "right",
          vertLabelsAlign: "middle",
        },
      },
    );
    if (entryShape) shapes.push(entryShape);
  } catch (e) {
    console.warn("Failed to draw entry line:", e);
  }

  // Stop loss — thin dashed muted red
  if (signal.stopLoss != null) {
    const sl = Number(signal.stopLoss);
    try {
      const slShape = chartApi.createShape(
        { time: ts, price: sl },
        {
          shape: "horizontal_line",
          lock: true,
          disableSelection: true,
          disableSave: true,
          disableUndo: true,
          showLabel: true,
          showPrice: true,
          text: `SL  ${fmtPx(sl)}`,
          overrides: {
            linecolor: "rgba(248, 113, 113, 0.55)",
            color: "rgba(248, 113, 113, 0.55)",
            linewidth: 1,
            linestyle: 2,
            showLabel: true,
            showPrice: true,
            fontsize: 10,
            bold: false,
            textcolor: "rgba(252, 165, 165, 0.9)",
            horzLabelsAlign: "right",
            vertLabelsAlign: "middle",
          },
        },
      );
      if (slShape) shapes.push(slShape);
    } catch (e) {
      console.warn("Failed to draw SL line:", e);
    }
  }

  return { shapes };
}

export type ChartPositionLine = {
  id: number;
  side: "long" | "short";
  entryPrice: number | string;
  leverage?: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  createdAt?: string;
};

/** Open position entry / SL / TP lines on the chart. */
function drawPositionsOnChart(
  chartApi: ChartApi,
  positions: ChartPositionLine[],
) {
  const shapes: unknown[] = [];

  for (const pos of positions) {
    const entry = Number(pos.entryPrice);
    if (!(entry > 0)) continue;

    const isLong = pos.side === "long";
    const color = isLong
      ? "rgba(4, 172, 121, 0.9)"
      : "rgba(244, 63, 94, 0.9)";
    const soft = isLong
      ? "rgba(4, 172, 121, 0.65)"
      : "rgba(244, 63, 94, 0.65)";
    const ts = pos.createdAt
      ? Math.floor(new Date(pos.createdAt).getTime() / 1000)
      : Math.floor(Date.now() / 1000);
    const lev = pos.leverage && pos.leverage > 0 ? ` ${pos.leverage}x` : "";
    const label = `${isLong ? "Long" : "Short"}${lev}  ${fmtPx(entry)}`;

    try {
      const marker = chartApi.createShape(
        { time: ts, price: entry },
        {
          shape: isLong ? "arrow_up" : "arrow_down",
          lock: true,
          disableSelection: true,
          disableSave: true,
          disableUndo: true,
          showLabel: false,
          overrides: {
            color,
            backgroundColor: color,
            transparency: 20,
            size: "small",
            fontsize: 10,
          },
        },
      );
      if (marker) shapes.push(marker);
    } catch {
      /* optional marker */
    }

    try {
      const line = chartApi.createShape(
        { time: ts, price: entry },
        {
          shape: "horizontal_line",
          lock: true,
          disableSelection: true,
          disableSave: true,
          disableUndo: true,
          showLabel: true,
          showPrice: true,
          text: label,
          overrides: {
            linecolor: soft,
            color: soft,
            linewidth: 2,
            linestyle: 0,
            showLabel: true,
            showPrice: true,
            fontsize: 11,
            bold: true,
            textcolor: color,
            horzLabelsAlign: "right",
            vertLabelsAlign: "middle",
          },
        },
      );
      if (line) shapes.push(line);
    } catch (e) {
      console.warn("Failed to draw position line:", e);
    }

    if (pos.stopLoss != null && Number(pos.stopLoss) > 0) {
      const sl = Number(pos.stopLoss);
      try {
        const slShape = chartApi.createShape(
          { time: ts, price: sl },
          {
            shape: "horizontal_line",
            lock: true,
            disableSelection: true,
            disableSave: true,
            disableUndo: true,
            showLabel: true,
            showPrice: true,
            text: `SL  ${fmtPx(sl)}`,
            overrides: {
              linecolor: "rgba(248, 113, 113, 0.55)",
              color: "rgba(248, 113, 113, 0.55)",
              linewidth: 1,
              linestyle: 2,
              showLabel: true,
              showPrice: true,
              fontsize: 10,
              textcolor: "rgba(252, 165, 165, 0.9)",
              horzLabelsAlign: "right",
              vertLabelsAlign: "middle",
            },
          },
        );
        if (slShape) shapes.push(slShape);
      } catch {
        /* optional */
      }
    }

    if (pos.takeProfit != null && Number(pos.takeProfit) > 0) {
      const tp = Number(pos.takeProfit);
      try {
        const tpShape = chartApi.createShape(
          { time: ts, price: tp },
          {
            shape: "horizontal_line",
            lock: true,
            disableSelection: true,
            disableSave: true,
            disableUndo: true,
            showLabel: true,
            showPrice: true,
            text: `TP  ${fmtPx(tp)}`,
            overrides: {
              linecolor: "rgba(4, 172, 121, 0.5)",
              color: "rgba(4, 172, 121, 0.5)",
              linewidth: 1,
              linestyle: 2,
              showLabel: true,
              showPrice: true,
              fontsize: 10,
              textcolor: "rgba(110, 231, 183, 0.95)",
              horzLabelsAlign: "right",
              vertLabelsAlign: "middle",
            },
          },
        );
        if (tpShape) shapes.push(tpShape);
      } catch {
        /* optional */
      }
    }
  }

  return { shapes };
}

function positionsKey(positions: ChartPositionLine[] | undefined) {
  if (!positions?.length) return "";
  return positions
    .map(
      (p) =>
        `${p.id}:${p.side}:${Number(p.entryPrice)}:${p.leverage ?? ""}:${p.stopLoss ?? ""}:${p.takeProfit ?? ""}`,
    )
    .join("|");
}

/** ~90–120 five-minute bars visible → modest zoom-out. */
function applyZoomOut(chartApi: ChartApi, resolutionMin: number) {
  const bars = 110;
  const nowSec = Math.floor(Date.now() / 1000);
  const span = bars * resolutionMin * 60;
  const from = nowSec - span;
  const to = nowSec + resolutionMin * 60 * 8;

  try {
    chartApi.setBarSpacing?.(6);
  } catch {
    /* older builds */
  }

  try {
    const p = chartApi.setVisibleRange?.({ from, to });
    if (p && typeof (p as Promise<void>).then === "function") {
      (p as Promise<void>).catch(() => undefined);
    }
  } catch {
    /* ignore */
  }
}

export default function BtcChart({
  signal,
  positions,
  timeframe = "5",
  futuresSymbol = "BTC-SWAP-USDT",
  symbolId: _symbolId = "btc_usdt",
  showToolbar = true,
  chartMode,
  onChartModeChange,
  onTradeSide,
}: {
  signal?: AutotradeSignal | null;
  /** Open positions — draws entry (and SL/TP) horizontal lines. */
  positions?: ChartPositionLine[];
  /** Initial / controlled interval — "1" | "5" | "15" | "30" | "60" | "240" | "1D" */
  timeframe?: ChartInterval | "5" | "30" | string;
  /** Toobit USDT-M contract, e.g. BTC-SWAP-USDT */
  futuresSymbol?: string;
  /** @deprecated Desk chart is Toobit futures; kept for call-site compat. */
  symbolId?: string;
  /** Custom React toolbar instead of TradingView header */
  showToolbar?: boolean;
  chartMode?: DeskChartMode;
  onChartModeChange?: (mode: DeskChartMode) => void;
  /** When Long / Sell overlay buttons are clicked */
  onTradeSide?: (side: "long" | "short") => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptRef = useRef<HTMLScriptElement | null>(null);
  const widgetRef = useRef<ChartWidget | null>(null);
  const chartApiRef = useRef<ChartApi | null>(null);
  const chartReadyRef = useRef(false);
  const shapesRef = useRef<unknown[]>([]);
  const zoomAppliedRef = useRef(false);
  const lastOverlayKeyRef = useRef<string>("");
  const signalRef = useRef<AutotradeSignal | null | undefined>(signal);
  const positionsRef = useRef<ChartPositionLine[] | undefined>(positions);
  const [chartReady, setChartReady] = useState(false);
  const [chartInterval, setChartInterval] = useState<ChartInterval>(() =>
    normalizeChartInterval(timeframe),
  );
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [fullscreen, setFullscreen] = useState(false);
  const [tradeButtons, setTradeButtons] = useState(true);
  signalRef.current = signal ?? null;
  positionsRef.current = positions;
  void _symbolId;
  const contract = normalizeFuturesSymbol(futuresSymbol);
  const tvTicker = contract.includes("-")
    ? contract
    : `${contract.replace(/(USDT|USDC)$/i, "")}USDT`;
  const resMinutes = resolutionMinutes(chartInterval);
  const posKey = positionsKey(positions);

  useEffect(() => {
    setChartInterval(normalizeChartInterval(timeframe));
  }, [timeframe]);

  useEffect(() => {
    const onFs = () => {
      setFullscreen(document.fullscreenElement === shellRef.current);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const getApi = useCallback((): ChartApi | null => {
    const w = widgetRef.current;
    return w?.activeChart?.() ?? w?.chart?.() ?? chartApiRef.current;
  }, []);

  const runAction = useCallback(
    (actionId: string) => {
      try {
        getApi()?.executeActionById?.(actionId);
      } catch {
        /* noop */
      }
    },
    [getApi],
  );

  const clearDrawings = useCallback(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    for (const id of shapesRef.current) {
      try {
        chartApi.removeEntity(id);
      } catch {
        /* noop */
      }
    }
    shapesRef.current = [];
  }, []);

  const redrawOverlays = useCallback(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi || !chartReadyRef.current) return;
    clearDrawings();

    const sig = signalRef.current;
    if (sig) {
      const result = drawSignalOnChart(chartApi, sig);
      for (const shape of result.shapes) shapesRef.current.push(shape);
    }

    const pos = positionsRef.current;
    if (pos?.length) {
      const result = drawPositionsOnChart(chartApi, pos);
      for (const shape of result.shapes) shapesRef.current.push(shape);
    }
  }, [clearDrawings]);

  // Redraw overlays when signal / positions change OR chart becomes ready.
  useEffect(() => {
    if (!chartReadyRef.current) return;
    const key = `${signal?.id ?? "none"}::${posKey}`;
    if (key === lastOverlayKeyRef.current && shapesRef.current.length > 0) {
      return;
    }
    if (!signal && !posKey) {
      clearDrawings();
      lastOverlayKeyRef.current = key;
      return;
    }
    redrawOverlays();
    lastOverlayKeyRef.current = key;
  }, [signal, posKey, redrawOverlays, clearDrawings, chartReady]);

  // Resolution change only — do not remount the widget.
  useEffect(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi || !chartReadyRef.current) return;
    zoomAppliedRef.current = false;
    try {
      chartApi.setResolution(chartInterval, () => {
        if (!zoomAppliedRef.current) {
          applyZoomOut(chartApi, resMinutes);
          zoomAppliedRef.current = true;
        }
      });
    } catch (e) {
      console.warn("Failed to switch resolution:", e);
    }
  }, [chartInterval, resMinutes]);

  useEffect(() => {
    if (!chartReadyRef.current) return;
    const api = getApi();
    if (!api) return;
    const style = chartStyleToTv(chartStyle);
    try {
      api.setChartType?.(style);
      api.getSeries?.()?.setChartStyleType?.(style);
    } catch {
      /* noop */
    }
  }, [chartStyle, chartReady, getApi]);

  useEffect(() => {
    if (!containerRef.current) return;

    const SCRIPT_URL = "/charting_library/charting_library.standalone.js";
    zoomAppliedRef.current = false;
    lastOverlayKeyRef.current = "";
    const initialInterval = chartInterval;

    function loadScript(src: string) {
      return new Promise<void>((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>(
          `script[src="${src}"]`,
        );
        if (existing) {
          if (window.TradingView) return resolve();
          existing.addEventListener("load", () => resolve());
          existing.addEventListener("error", () => reject());
          return;
        }
        const script = document.createElement("script");
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject();
        document.head.appendChild(script);
        scriptRef.current = script;
      });
    }

    let widget: ChartWidget | null = null;

    loadScript(SCRIPT_URL)
      .then(() => {
        if (!containerRef.current || !window.TradingView) return;
        widget = new window.TradingView.widget({
          container: containerRef.current,
          locale: "en",
          debug: false,
          symbol: tvTicker,
          interval: initialInterval,
          datafeed: createToobitDatafeed(contract),
          theme: "dark",
          timezone: "Etc/UTC",
          autosize: true,
          hide_legend: false,
          enable_publishing: false,
          allow_symbol_change: false,
          save_image: false,
          backgroundColor: "#09090b",
          gridColor: "rgba(255,255,255,0.04)",
          library_path: "/charting_library/",
          disabled_features: [
            "header_widget",
            "header_symbol_search",
            "symbol_search_hot_key",
            "header_compare",
            "header_quick_search",
            "header_saveload",
            "header_screenshot",
            "header_undo_redo",
            "header_fullscreen_button",
            "timeframes_toolbar",
            "display_market_status",
            "use_localstorage_for_settings",
          ],
          // Keep drawing tools visible; buy/sell in legend when broker API present
          enabled_features: ["buy_sell_buttons", "left_toolbar"],
          overrides: CANDLE_OVERRIDES,
          favorites: {
            intervals: [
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
            ],
          },
        }) as ChartWidget;
        widgetRef.current = widget;

        widget.onChartReady?.(() => {
          const api = widget?.activeChart?.() ?? widget?.chart?.();
          if (!api) return;

          chartApiRef.current = api;
          chartReadyRef.current = true;
          setChartReady(true);

          try {
            widget?.applyOverrides?.(CANDLE_OVERRIDES);
            api.applyOverrides?.(CANDLE_OVERRIDES);
            api.getSeries?.()?.setChartStyleType?.(1);
            api.setChartType?.(1);
          } catch {
            /* style best-effort */
          }

          applyZoomOut(api, resolutionMinutes(initialInterval));
          zoomAppliedRef.current = true;
          redrawOverlays();
          lastOverlayKeyRef.current = `${signalRef.current?.id ?? "none"}::${positionsKey(positionsRef.current)}`;
        });
      })
      .catch(() => {
        if (containerRef.current) {
          containerRef.current.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#71717a">Failed to load chart library.</div>';
        }
      });

    return () => {
      chartReadyRef.current = false;
      setChartReady(false);
      chartApiRef.current = null;
      clearDrawings();
      try {
        widget?.remove?.();
      } catch {
        /* noop */
      }
      widgetRef.current = null;
      if (containerRef.current) {
        containerRef.current.innerHTML = "";
      }
    };
    // Remount only when contract changes — interval switches via setResolution.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contract, tvTicker]);

  return (
    <div
      ref={shellRef}
      dir="ltr"
      className="relative flex h-full min-h-0 w-full flex-col bg-[#09090b]"
      data-futures-symbol={contract}
    >
      {showToolbar ? (
        <ChartToolbar
          interval={chartInterval}
          onIntervalChange={setChartInterval}
          chartStyle={chartStyle}
          onChartStyleChange={setChartStyle}
          onIndicators={() => runAction("insertIndicator")}
          onUndo={() => runAction("undo")}
          onRedo={() => runAction("redo")}
          onSettings={() => runAction("chartProperties")}
          fullscreen={fullscreen}
          ready={chartReady}
          tradeButtons={tradeButtons}
          onToggleTradeButtons={
            onTradeSide ? () => setTradeButtons((v) => !v) : undefined
          }
          modeSlot={
            chartMode && onChartModeChange ? (
              <ChartModeMenu value={chartMode} onChange={onChartModeChange} />
            ) : undefined
          }
          onToggleFullscreen={() => {
            const el = shellRef.current;
            if (!el) return;
            if (document.fullscreenElement === el) {
              void document.exitFullscreen?.();
            } else {
              void el.requestFullscreen?.();
            }
          }}
        />
      ) : null}
      <div className="relative min-h-0 w-full flex-1">
        <div ref={containerRef} className="absolute inset-0 h-full w-full" />
        {tradeButtons && onTradeSide ? (
          <div className="pointer-events-none absolute end-20 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2">
            <button
              type="button"
              onClick={() => onTradeSide("long")}
              className="pointer-events-auto inline-flex h-9 min-w-[4.5rem] items-center justify-center rounded-md bg-[#04ac79] px-3 text-[12px] font-bold text-white shadow-lg transition hover:brightness-110"
            >
              Long
            </button>
            <button
              type="button"
              onClick={() => onTradeSide("short")}
              className="pointer-events-auto inline-flex h-9 min-w-[4.5rem] items-center justify-center rounded-md bg-[#f43f5e] px-3 text-[12px] font-bold text-white shadow-lg transition hover:brightness-110"
            >
              Sell
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
