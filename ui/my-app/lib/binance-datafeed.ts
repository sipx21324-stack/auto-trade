"use client";

/**
 * Standalone TradingView UDF datafeed backed by Binance public API.
 * No backend or database required — klines come from REST, ticks from WS.
 */

const REST = "https://api.binance.com/api/v3";
const WS = "wss://stream.binance.com:9443/ws";

const RES_MAP: Record<string, string> = {
  "1": "1m", "3": "3m", "5": "5m", "15": "15m", "30": "30m",
  "60": "1h", "120": "2h", "240": "4h", "360": "6h", "720": "12h",
  "1D": "1d", "1W": "1w", "1M": "1M",
};

type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OnReadyCb = (config: any) => void;

export function createBinanceDatafeed() {
  let lastBar: Bar | null = null;
  let wsRef: WebSocket | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let subscriberCb: ((bar: any) => void) | null = null;
  let currentInterval = "1m";

  function startStream(symbolInfo: { name: string }, onRealtimeCallback: (bar: Bar) => void) {
    stopStream();
    const pair = symbolInfo.name.replace("/", "").toLowerCase();
    currentInterval = RES_MAP[symbolInfo.name === "BTCUSDT" ? "5" : "5"] ?? "1m";
    const url = `${WS}/${pair}@kline_${currentInterval}`;
    wsRef = new WebSocket(url);
    subscriberCb = onRealtimeCallback;

    wsRef.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        const k = msg.k;
        if (!k) return;
        const bar: Bar = {
          time: k.t,
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
          volume: parseFloat(k.v),
        };
        lastBar = bar;
        subscriberCb?.(bar);
      } catch { /* silent */ }
    };
  }

  function stopStream() {
    wsRef?.close();
    wsRef = null;
    subscriberCb = null;
  }

  return {
    onReady: (callback: OnReadyCb) => {
      setTimeout(() => callback({
        supported_resolutions: Object.keys(RES_MAP),
        supports_groupes: false,
        supports_marks: false,
        supports_search: false,
        supports_timescale_marks: false,
      }), 0);
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolveSymbol: (_symbolName: string, onSymbolResolvedCallback: (sym: any) => void) => {
      setTimeout(() => onSymbolResolvedCallback({
        name: "BTCUSDT",
        full_name: "Binance:BTCUSDT",
        ticker: "BTCUSDT",
        description: "BTC / USDT",
        type: "crypto",
        session: "24x7",
        timezone: "Etc/UTC",
        exchange: "Binance",
        minmov: 1,
        pricescale: 100,
        has_intraday: true,
        intraday_multipliers: ["1", "3", "5", "15", "30", "60", "120", "240"],
        supported_resolutions: Object.keys(RES_MAP),
        volume_precision: 4,
        data_status: "streaming",
      }), 0);
    },

    getBars: async (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      symbolInfo: any,
      resolution: string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      periodParams: { from: number; to: number; firstDataRequest: boolean },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onHistoryCallback: (bars: any[], meta: { noData: boolean }) => void,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      _onErrorCallback: (msg: string) => void,
    ) => {
      const interval = RES_MAP[resolution] ?? "1m";
      const pair = symbolInfo.name.replace("/", "").toUpperCase();
      const limit = 1000;

      try {
        const url = `${REST}/klines?symbol=${pair}&interval=${interval}&limit=${limit}&endTime=${periodParams.to * 1000}`;
        const res = await fetch(url);
        const data = await res.json() as [number, string, string, string, string, string][];

        const bars = data.map(([time, o, h, l, c, v]) => ({
          time,
          open: parseFloat(o),
          high: parseFloat(h),
          low: parseFloat(l),
          close: parseFloat(c),
          volume: parseFloat(v),
        }));

        if (bars.length > 0) {
          lastBar = bars[bars.length - 1];
          // Start WS stream for the resolved interval
          if (periodParams.firstDataRequest) {
            currentInterval = interval;
            startStream(symbolInfo, (bar) => {
              // The subscribeBars callback is registered separately
              subscriberCb?.(bar);
            });
          }
        }

        onHistoryCallback(bars, { noData: bars.length === 0 });
      } catch (err) {
        console.error("[BinanceDatafeed] getBars error:", err);
        onHistoryCallback([], { noData: true });
      }
    },

    subscribeBars: (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      symbolInfo: any,
      resolution: string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onRealtimeCallback: (bar: any) => void,
    ) => {
      const interval = RES_MAP[resolution] ?? "1m";
      currentInterval = interval;
      subscriberCb = onRealtimeCallback;
      startStream(symbolInfo, onRealtimeCallback);
    },

    unsubscribeBars: () => {
      stopStream();
    },

    getServerTime: (callback: (time: number) => void) => {
      callback(Math.floor(Date.now() / 1000));
    },
  };
}
