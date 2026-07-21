"use client";

import { useEffect, useRef, useState } from "react";
import { createBackendDatafeed } from "@/lib/derafeed-datafeed";
import { api } from "@/lib/api-client";

declare global {
  interface Window {
    TradingView?: {
      widget: new (options: Record<string, unknown>) => unknown;
    };
  }
}

type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const INTERVALS: { label: string; value: string }[] = [
  { label: "1m", value: "1" },
  { label: "5m", value: "5" },
  { label: "15m", value: "15" },
  { label: "30m", value: "30" },
  { label: "1h", value: "60" },
  { label: "4h", value: "240" },
  { label: "1d", value: "1D" },
];

async function fetchCandles(resolution: string, limit = 30): Promise<Candle[]> {
  const res = await api.get(`/v2/derafeed/klines/BTCUSDT`, {
    params: { resolution, size: limit },
  });
  return (res.data as Candle[]).map((c) => ({
    ...c,
    time: typeof c.time === "number" && c.time < 1e12 ? c.time * 1000 : c.time,
  }));
}

function fmtTime(ts: number) {
  const d = new Date(ts);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function fmtPrice(v: number) {
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtVol(v: number) {
  if (v >= 1000) return `${(v / 1000).toFixed(1)}K`;
  return v.toFixed(3);
}

export default function Page() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [resolution, setResolution] = useState("5");
  const [loading, setLoading] = useState(true);

  // Fetch candles from our backend
  useEffect(() => {
    setLoading(true);
    const load = () => {
      fetchCandles(resolution).then((data) => {
        setCandles([...data].reverse()); // newest first
        setLoading(false);
      }).catch(() => setLoading(false));
    };
    load();
    const id = window.setInterval(load, 10_000);
    return () => { window.clearInterval(id); };
  }, [resolution]);

  // TradingView chart — uses backend datafeed
  useEffect(() => {
    if (!containerRef.current) return;
    const SCRIPT_URL = "/charting_library/charting_library.standalone.js";

    function loadScript(src: string) {
      return new Promise<void>((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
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
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let widget: any = null;

    loadScript(SCRIPT_URL)
      .then(() => {
        if (!containerRef.current || !window.TradingView) return;
        widget = new window.TradingView.widget({
          container: containerRef.current,
          locale: "en",
          debug: false,
          symbol: "BTCUSDT",
          interval: "5",
          datafeed: createBackendDatafeed(),
          theme: "dark",
          timezone: "Etc/UTC",
          autosize: true,
          hide_legend: false,
          enable_publishing: false,
          allow_symbol_change: true,
          save_image: false,
          backgroundColor: "#0a0a0a",
          gridColor: "rgba(255,255,255,0.06)",
          library_path: "/charting_library/",
        });
      })
      .catch(() => {
        if (containerRef.current) {
          containerRef.current.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#71717a">Chart library not found.</div>';
        }
      });

    return () => { try { widget?.remove?.(); } catch { /* noop */ } };
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white/90">BTC/USDT Candles</h1>
        <div className="flex gap-1">
          {INTERVALS.map((iv) => (
            <button
              key={iv.value}
              onClick={() => setResolution(iv.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                resolution === iv.value
                  ? "bg-blue-600 text-white"
                  : "bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80"
              }`}
            >
              {iv.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      <div className="rounded-xl overflow-hidden border border-white/5" style={{ height: 420 }}>
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-white/5 overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-white/5 text-white/40">
              <th className="px-3 py-2.5 text-left font-medium">#</th>
              <th className="px-3 py-2.5 text-left font-medium">Time</th>
              <th className="px-3 py-2.5 text-right font-medium">Open</th>
              <th className="px-3 py-2.5 text-right font-medium">High</th>
              <th className="px-3 py-2.5 text-right font-medium">Low</th>
              <th className="px-3 py-2.5 text-right font-medium">Close</th>
              <th className="px-3 py-2.5 text-right font-medium">Volume</th>
              <th className="px-3 py-2.5 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-white/30">
                  Loading…
                </td>
              </tr>
            ) : (
              candles.map((c, i) => {
                const bull = c.close >= c.open;
                const change = ((c.close - c.open) / c.open) * 100;
                return (
                  <tr
                    key={`${c.time}-${i}`}
                    className={`border-t border-white/5 transition-colors hover:bg-white/[0.03] ${
                      i === 0 ? "bg-white/[0.02]" : ""
                    }`}
                  >
                    <td className="px-3 py-2 text-white/30 tabular-nums">{i + 1}</td>
                    <td className="px-3 py-2 text-white/50 tabular-nums">{fmtTime(c.time)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/70">{fmtPrice(c.open)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-400/80">{fmtPrice(c.high)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-red-400/80">{fmtPrice(c.low)}</td>
                    <td className={`px-3 py-2 text-right font-medium tabular-nums ${bull ? "text-emerald-400" : "text-red-400"}`}>
                      {fmtPrice(c.close)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/40">{fmtVol(c.volume)}</td>
                    <td className={`px-3 py-2 text-right font-semibold tabular-nums ${bull ? "text-emerald-400" : "text-red-400"}`}>
                      {change >= 0 ? "+" : ""}
                      {change.toFixed(3)}%
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
