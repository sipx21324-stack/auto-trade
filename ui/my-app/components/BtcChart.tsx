"use client";

import { useEffect, useRef, useCallback } from "react";
import { createLBankDatafeed } from "@/lib/lbank-datafeed";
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
  setResolution: (resolution: string) => void;
}

interface ChartWidget {
  remove?: () => void;
  chart?: () => ChartApi;
  onChartReady?: (cb: () => void) => void;
}

function drawSignalOnChart(chartApi: ChartApi, signal: AutotradeSignal) {
  const ts = Math.floor(new Date(signal.timestamp).getTime() / 1000);
  const entryPrice = signal.entryPrice
    ? Number(signal.entryPrice)
    : signal.candleData?.close;
  if (!entryPrice) return { shapes: [] };

  const isBuy = signal.signalType === "BUY";
  const shapes: unknown[] = [];

  // Entry arrow marker
  try {
    const arrowShape = chartApi.createShape(
      { time: ts, price: entryPrice },
      {
        shape: isBuy ? "arrow_up" : "arrow_down",
        lock: true,
        disableSelection: true,
        disableSave: true,
        disableUndo: true,
        showLabel: true,
        text: `${signal.resolution === "5" ? "5m" : "30m"} ${signal.signalType} $${entryPrice.toLocaleString()}`,
        overrides: {
          color: isBuy ? "#10b981" : "#f43f5e",
          backgroundColor: isBuy ? "#10b981" : "#f43f5e",
          fontsize: 14,
          fontWeight: "bold",
        },
      },
    );
    if (arrowShape) shapes.push(arrowShape);
  } catch (e) {
    console.warn("Failed to draw entry arrow:", e);
  }

  // Stop Loss horizontal line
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
          text: `SL $${sl.toLocaleString()}`,
          overrides: {
            color: "#ef4444",
            linewidth: 2,
            linestyle: 2, // dashed
            fontSize: 12,
            fontWeight: "bold",
          },
        },
      );
      if (slShape) shapes.push(slShape);
    } catch (e) {
      console.warn("Failed to draw SL line:", e);
    }
  }

  // Take Profit horizontal line
  if (signal.takeProfit != null) {
    const tp = Number(signal.takeProfit);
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
          text: `TP $${tp.toLocaleString()}`,
          overrides: {
            color: "#10b981",
            linewidth: 2,
            linestyle: 2, // dashed
            fontSize: 12,
            fontWeight: "bold",
          },
        },
      );
      if (tpShape) shapes.push(tpShape);
    } catch (e) {
      console.warn("Failed to draw TP line:", e);
    }
  }

  // Entry price horizontal line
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
        text: `ENTRY $${entryPrice.toLocaleString()}`,
        overrides: {
          color: isBuy ? "#10b981" : "#f43f5e",
          linewidth: 2,
          linestyle: 0, // solid
          fontSize: 12,
          fontWeight: "bold",
        },
      },
    );
    if (entryShape) shapes.push(entryShape);
  } catch (e) {
    console.warn("Failed to draw entry price line:", e);
  }

  return { shapes };
}

export default function BtcChart({
  signal,
  timeframe = "5",
}: {
  signal?: AutotradeSignal | null;
  timeframe?: "5" | "30";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptRef = useRef<HTMLScriptElement | null>(null);
  const widgetRef = useRef<ChartWidget | null>(null);
  const chartApiRef = useRef<ChartApi | null>(null);
  const chartReadyRef = useRef(false);
  const shapesRef = useRef<unknown[]>([]);

  const clearDrawings = useCallback(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    for (const id of shapesRef.current) {
      try { chartApi.removeEntity(id); } catch { /* noop */ }
    }
    shapesRef.current = [];
  }, []);

  const drawSignal = useCallback((sig: AutotradeSignal) => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    clearDrawings();
    const result = drawSignalOnChart(chartApi, sig);
    for (const shape of result.shapes) {
      shapesRef.current.push(shape);
    }
  }, [clearDrawings]);

  // Redraw on signal change — only if chart is ready
  useEffect(() => {
    if (!chartReadyRef.current || !signal) return;
    drawSignal(signal);
  }, [signal, drawSignal]);

  // Switch chart interval when timeframe changes
  useEffect(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi || !chartReadyRef.current) return;
    const targetInterval = timeframe === "30" ? "30" : "5";
    try {
      chartApi.setResolution(targetInterval);
    } catch (e) {
      console.warn("Failed to switch resolution:", e);
    }
  }, [timeframe]);

  // Init chart
  useEffect(() => {
    if (!containerRef.current) return;

    const SCRIPT_URL = "/charting_library/charting_library.standalone.js";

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
          symbol: "BTC/USDT",
          interval: timeframe === "30" ? "30" : "5",
          datafeed: createLBankDatafeed(),
          theme: "dark",
          timezone: "Etc/UTC",
          autosize: true,
          hide_legend: false,
          enable_publishing: false,
          allow_symbol_change: false,
          save_image: false,
          backgroundColor: "#0a0a0a",
          gridColor: "rgba(255,255,255,0.06)",
          library_path: "/charting_library/",
        }) as ChartWidget;
        widgetRef.current = widget;

        widget.onChartReady?.(() => {
          const api = widget?.chart?.();
          if (!api) return;

          chartApiRef.current = api;
          chartReadyRef.current = true;

          // Draw signal if already available
          if (signal) {
            setTimeout(() => {
              drawSignal(signal);
            }, 2000);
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
      chartApiRef.current = null;
      clearDrawings();
      try { widget?.remove?.(); } catch { /* noop */ }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={containerRef}
      className="h-full w-full grid"
      style={{ minHeight: "420px" }}
    />
  );
}
