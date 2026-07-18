// Custom UDF-style datafeed for TradingView Advanced Charts.
// Pulls historical OHLCV candles from our backend (/api/market/klines)
// and live price ticks from the backend Socket.IO gateway (/market-ws).

import { io, Socket } from "socket.io-client";

type Bar = {
  time: number; // milliseconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Resolution = string;

const SYMBOL = "BTC/USDT";
const BACKEND_KLINES = "/api/market/klines/btc_usdt";
const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

const configurationData = {
  supports_search: false,
  supports_group_request: false,
  supported_resolutions: [
    "1",
    "3",
    "5",
    "15",
    "30",
    "60",
    "120",
    "240",
    "1D",
    "1W",
  ],
  exchanges: [{ value: "LBank", name: "LBank", desc: "LBank" }],
  symbols_types: [{ name: "crypto", value: "crypto" }],
};

const symbolInfo = {
  name: SYMBOL,
  ticker: SYMBOL,
  description: "Bitcoin / Tether",
  type: "crypto",
  session: "24x7",
  timezone: "Etc/UTC",
  exchange: "LBank",
  minmov: 1,
  pricescale: 100, // 2 decimals for BTC/USDT
  has_intraday: true,
  has_daily: true,
  has_weekly_and_monthly: true,
  supported_resolutions: configurationData.supported_resolutions,
  volume_precision: 8,
  data_status: "streaming",
  intraday_multipliers: ["1", "3", "5", "15", "30", "60", "120", "240"],
};

/**
 * Snap a timestamp to the start of the candle period for the given resolution.
 * Returns milliseconds.
 */
function snapToBarStart(timeMs: number, resolution: string): number {
  const res = parseInt(resolution, 10);
  // Daily+ resolutions
  if (resolution === "1D" || resolution === "D") {
    const d = new Date(timeMs);
    d.setUTCHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (resolution === "1W" || resolution === "W") {
    const d = new Date(timeMs);
    const day = d.getUTCDay();
    d.setUTCDate(d.getUTCDate() - (day === 0 ? 6 : day - 1));
    d.setUTCHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (!res || res <= 0) return timeMs;
  const periodMs = res * 60 * 1000;
  return Math.floor(timeMs / periodMs) * periodMs;
}

export function createLBankDatafeed() {
  const subscribers = new Map<string, (bar: Bar) => void>();
  const lastBarCache = new Map<string, Bar>();
  let socket: Socket | null = null;
  let activeResolution = "5";

  function connectWs() {
    if (socket) return;
    socket = io(WS_BASE, {
      path: "/market-ws",
      transports: ["polling", "websocket"],
    });
    socket.on("connect", () => {
      console.debug("[lbank-datafeed] socket connected:", socket?.id);
    });
    socket.on("connect_error", (err) => {
      console.warn("[lbank-datafeed] socket connect_error:", err.message);
    });
    socket.on("btc-price", (msg: { symbol?: string; price?: number }) => {
      if (msg && typeof msg.price === "number") {
        const prev = lastBarCache.get(SYMBOL);
        if (!prev) return;

        const now = Date.now();
        const barStart = snapToBarStart(now, activeResolution);

        const bar: Bar = {
          time: barStart,
          open: prev.time === barStart ? prev.open : msg.price,
          high: prev.time === barStart ? Math.max(prev.high, msg.price) : msg.price,
          low: prev.time === barStart ? Math.min(prev.low, msg.price) : msg.price,
          close: msg.price,
          volume: prev.time === barStart ? prev.volume : 0,
        };
        lastBarCache.set(SYMBOL, bar);
        subscribers.forEach((cb) => cb(bar));
      }
    });
  }

  return {
    onReady: (callback: (cfg: typeof configurationData) => void) => {
      setTimeout(() => callback(configurationData), 0);
    },

    searchSymbols: (
      _userInput: string,
      _exchange: string,
      _symbolType: string,
      onResultReady: (symbols: unknown[]) => void,
    ) => {
      onResultReady([symbolInfo]);
    },

    resolveSymbol: (
      symbolName: string,
      onSymbolResolvedCallback: (info: typeof symbolInfo) => void,
      onResolveErrorCallback: (reason: string) => void,
    ) => {
      if (symbolName !== SYMBOL) {
        onResolveErrorCallback("unknown_symbol");
        return;
      }
      setTimeout(() => onSymbolResolvedCallback(symbolInfo), 0);
    },

    getBars: async (
      _symbolInfo: typeof symbolInfo,
      resolution: Resolution,
      periodParams: { from: number; to: number; firstDataRequest: boolean },
      onHistoryCallback: (bars: Bar[], meta: { noData: boolean }) => void,
      onErrorCallback: (error: string) => void,
    ) => {
      const { from, to, firstDataRequest } = periodParams;
      activeResolution = resolution;
      try {
        const size = firstDataRequest ? 300 : 50;
        const url = `${BACKEND_KLINES}?resolution=${resolution}&size=${size}&to=${Math.floor(to)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = (await res.json()) as Bar[];
        const bars = raw
          .filter((b) => b.time >= from * 1000 && b.time < to * 1000)
          .sort((a, b) => a.time - b.time);
        if (bars.length === 0) {
          onHistoryCallback([], { noData: true });
          return;
        }
        if (firstDataRequest) lastBarCache.set(SYMBOL, bars[bars.length - 1]);
        onHistoryCallback(bars, { noData: false });
      } catch (err) {
        onErrorCallback((err as Error).message);
      }
    },

    subscribeBars: (
      _symbolInfo: typeof symbolInfo,
      resolution: Resolution,
      onRealtimeCallback: (bar: Bar) => void,
      subscriberUID: string,
    ) => {
      activeResolution = resolution;
      subscribers.set(subscriberUID, onRealtimeCallback);
      connectWs();
    },

    unsubscribeBars: (subscriberUID: string) => {
      subscribers.delete(subscriberUID);
    },
  };
}