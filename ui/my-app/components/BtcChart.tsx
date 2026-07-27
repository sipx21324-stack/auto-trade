"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { createToobitDatafeed } from "@/lib/toobit-datafeed";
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
}

interface ChartWidget {
  remove?: () => void;
  chart?: () => ChartApi;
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
  timeframe = "5",
  symbolId: _symbolId = "btc_usdt",
}: {
  signal?: AutotradeSignal | null;
  timeframe?: "5" | "30";
  /** @deprecated Desk chart is Toobit BTC-SWAP; kept for call-site compat. */
  symbolId?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptRef = useRef<HTMLScriptElement | null>(null);
  const widgetRef = useRef<ChartWidget | null>(null);
  const chartApiRef = useRef<ChartApi | null>(null);
  const chartReadyRef = useRef(false);
  const shapesRef = useRef<unknown[]>([]);
  const zoomAppliedRef = useRef(false);
  const lastSignalIdRef = useRef<number | null>(null);
  const signalRef = useRef<AutotradeSignal | null | undefined>(signal);
  const [chartReady, setChartReady] = useState(false);
  signalRef.current = signal ?? null;
  void _symbolId;
  // Always 5m candlesticks for the desk (user request); 30 kept for API compat.
  const interval = timeframe === "30" ? "30" : "5";
  const resMinutes = timeframe === "30" ? 30 : 5;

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

  const drawSignal = useCallback(
    (sig: AutotradeSignal) => {
      const chartApi = chartApiRef.current;
      if (!chartApi) return;
      clearDrawings();
      const result = drawSignalOnChart(chartApi, sig);
      for (const shape of result.shapes) {
        shapesRef.current.push(shape);
      }
    },
    [clearDrawings],
  );

  // Redraw overlays when signal changes OR chart becomes ready (fixes race
  // where signal HTTP returned before TradingView onChartReady).
  useEffect(() => {
    if (!chartReadyRef.current) return;
    if (!signal) {
      clearDrawings();
      lastSignalIdRef.current = null;
      return;
    }
    if (lastSignalIdRef.current === signal.id) return;
    lastSignalIdRef.current = signal.id;
    drawSignal(signal);
  }, [signal, drawSignal, clearDrawings, chartReady]);

  // Resolution change only — signal polls must NOT call setResolution/zoom.
  useEffect(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi || !chartReadyRef.current) return;
    zoomAppliedRef.current = false;
    try {
      chartApi.setResolution(interval, () => {
        if (!zoomAppliedRef.current) {
          applyZoomOut(chartApi, resMinutes);
          zoomAppliedRef.current = true;
        }
      });
    } catch (e) {
      console.warn("Failed to switch resolution:", e);
    }
  }, [interval, resMinutes]);

  useEffect(() => {
    if (!containerRef.current) return;

    const SCRIPT_URL = "/charting_library/charting_library.standalone.js";
    zoomAppliedRef.current = false;
    lastSignalIdRef.current = null;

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
          symbol: "BTCUSDT",
          interval,
          datafeed: createToobitDatafeed("BTC-SWAP-USDT"),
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
            "header_symbol_search",
            "symbol_search_hot_key",
            "header_compare",
          ],
          enabled_features: ["hide_left_toolbar_by_default"],
          overrides: CANDLE_OVERRIDES,
          time_frames: [
            { text: "6h", resolution: "5", description: "6 Hours" },
            { text: "1D", resolution: "5", description: "1 Day" },
            { text: "3D", resolution: "15", description: "3 Days" },
            { text: "1W", resolution: "30", description: "1 Week" },
          ],
        }) as ChartWidget;
        widgetRef.current = widget;

        widget.onChartReady?.(() => {
          const api = widget?.chart?.();
          if (!api) return;

          chartApiRef.current = api;
          chartReadyRef.current = true;
          setChartReady(true);

          try {
            widget?.applyOverrides?.(CANDLE_OVERRIDES);
            api.applyOverrides?.(CANDLE_OVERRIDES);
            api.getSeries?.()?.setChartStyleType?.(1); // candlestick
          } catch {
            /* style best-effort */
          }

          // Single initial zoom — live ticks must not re-apply.
          setTimeout(() => {
            if (zoomAppliedRef.current) return;
            applyZoomOut(api, resMinutes);
            zoomAppliedRef.current = true;
          }, 500);

          const live = signalRef.current;
          if (live) {
            lastSignalIdRef.current = live.id;
            setTimeout(() => drawSignal(live), 700);
          }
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
    };
  }, [interval]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={containerRef} className="h-full min-h-0 w-full" />;
}
