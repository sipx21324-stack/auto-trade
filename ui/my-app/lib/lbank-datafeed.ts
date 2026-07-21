// TradingView datafeed — LBank spot via Nest `/api/market/*`.
// Supports gold (PAXG) + popular cryptos from the shared symbol registry.

import { io, Socket } from "socket.io-client";
import {
  MARKET_SYMBOLS,
  pricescaleFor,
  resolveMarketSymbol,
  type MarketSymbol,
} from "@/lib/market-symbols";

type Bar = {
  time: number; // milliseconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Resolution = string;

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

const configurationData = {
  supports_search: true,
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
  symbols_types: [
    { name: "crypto", value: "crypto" },
    { name: "commodity", value: "commodity" },
  ],
};

function toSymbolInfo(s: MarketSymbol) {
  return {
    name: s.ticker,
    ticker: s.ticker,
    description: `${s.name} / ${s.quote}`,
    type: s.assetClass === "commodity" ? "commodity" : "crypto",
    session: "24x7",
    timezone: "Etc/UTC",
    exchange: "LBank",
    listed_exchange: "LBank",
    minmov: 1,
    pricescale: pricescaleFor(s),
    has_intraday: true,
    has_daily: true,
    has_weekly_and_monthly: true,
    supported_resolutions: configurationData.supported_resolutions,
    volume_precision: 8,
    data_status: "streaming" as const,
    intraday_multipliers: ["1", "3", "5", "15", "30", "60", "120", "240"],
    format: "price" as const,
  };
}

function snapToBarStart(timeMs: number, resolution: string): number {
  const res = parseInt(resolution, 10);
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

function parseBarsPayload(raw: unknown): Bar[] {
  if (Array.isArray(raw)) return raw as Bar[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { bars?: unknown }).bars)) {
    return (raw as { bars: Bar[] }).bars;
  }
  return [];
}

export function createLBankDatafeed(initialSymbolId = "btc_usdt") {
  let activeSymbol = resolveMarketSymbol(initialSymbolId);
  const subscribers = new Map<
    string,
    { cb: (bar: Bar) => void; symbolId: string; resolution: string }
  >();
  const lastBarCache = new Map<string, Bar>();
  let socket: Socket | null = null;

  function cacheKey(symbolId: string, resolution: string) {
    return `${symbolId}|${resolution}`;
  }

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
    socket.on(
      "market-tick",
      (msg: { symbol?: string; price?: number }) => {
        if (!msg?.symbol || typeof msg.price !== "number") return;
        const now = Date.now();
        for (const [, sub] of subscribers) {
          if (sub.symbolId !== msg.symbol) continue;
          const key = cacheKey(sub.symbolId, sub.resolution);
          const prev = lastBarCache.get(key);
          if (!prev) continue;
          const barStart = snapToBarStart(now, sub.resolution);
          const bar: Bar = {
            time: barStart,
            open: prev.time === barStart ? prev.open : msg.price,
            high:
              prev.time === barStart
                ? Math.max(prev.high, msg.price)
                : msg.price,
            low:
              prev.time === barStart
                ? Math.min(prev.low, msg.price)
                : msg.price,
            close: msg.price,
            volume: prev.time === barStart ? prev.volume : 0,
          };
          lastBarCache.set(key, bar);
          sub.cb(bar);
        }
      },
    );
  }

  return {
    onReady: (callback: (cfg: typeof configurationData) => void) => {
      setTimeout(() => callback(configurationData), 0);
    },

    searchSymbols: (
      userInput: string,
      _exchange: string,
      symbolType: string,
      onResultReady: (symbols: unknown[]) => void,
    ) => {
      const q = userInput.trim().toLowerCase();
      const list = MARKET_SYMBOLS.filter((s) => {
        if (symbolType && symbolType !== "" && s.assetClass !== symbolType) {
          return false;
        }
        if (!q) return true;
        return (
          s.ticker.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.short.toLowerCase().includes(q) ||
          s.id.includes(q)
        );
      }).map((s) => ({
        symbol: s.ticker,
        full_name: `LBank:${s.ticker}`,
        description: s.name,
        exchange: "LBank",
        ticker: s.ticker,
        type: s.assetClass,
      }));
      onResultReady(list);
    },

    resolveSymbol: (
      symbolName: string,
      onSymbolResolvedCallback: (info: ReturnType<typeof toSymbolInfo>) => void,
      onResolveErrorCallback: (reason: string) => void,
    ) => {
      const s = resolveMarketSymbol(symbolName);
      if (!s) {
        onResolveErrorCallback("unknown_symbol");
        return;
      }
      activeSymbol = s;
      setTimeout(() => onSymbolResolvedCallback(toSymbolInfo(s)), 0);
    },

    getBars: async (
      symbolInfo: { ticker?: string; name?: string },
      resolution: Resolution,
      periodParams: {
        from: number;
        to: number;
        firstDataRequest: boolean;
        countBack?: number;
      },
      onHistoryCallback: (bars: Bar[], meta: { noData: boolean }) => void,
      onErrorCallback: (error: string) => void,
    ) => {
      const { from, to, firstDataRequest, countBack } = periodParams;
      const s = resolveMarketSymbol(
        symbolInfo.ticker ?? symbolInfo.name ?? activeSymbol.ticker,
      );
      activeSymbol = s;
      try {
        const size = Math.min(
          2000,
          Math.max(
            firstDataRequest ? 500 : 100,
            countBack != null ? countBack + 5 : 0,
          ),
        );
        const url = `/api/market/klines/${encodeURIComponent(s.id)}?resolution=${encodeURIComponent(resolution)}&size=${size}&to=${Math.floor(to)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        let bars = parseBarsPayload(raw).sort((a, b) => a.time - b.time);

        // TradingView from/to are seconds; our bars are ms
        const fromMs = from * 1000;
        const toMs = to * 1000;
        bars = bars.filter((b) => b.time >= fromMs && b.time < toMs);

        // If filter wiped everything but we have data, return unfiltered page
        // (clock / boundary edge cases) rather than empty chart.
        if (bars.length === 0) {
          const all = parseBarsPayload(raw).sort((a, b) => a.time - b.time);
          if (all.length === 0) {
            onHistoryCallback([], { noData: true });
            return;
          }
          bars = all;
        }

        if (firstDataRequest) {
          lastBarCache.set(
            cacheKey(s.id, resolution),
            bars[bars.length - 1],
          );
        }
        onHistoryCallback(bars, { noData: false });
      } catch (err) {
        onErrorCallback((err as Error).message);
      }
    },

    subscribeBars: (
      symbolInfo: { ticker?: string; name?: string },
      resolution: Resolution,
      onRealtimeCallback: (bar: Bar) => void,
      subscriberUID: string,
    ) => {
      const s = resolveMarketSymbol(
        symbolInfo.ticker ?? symbolInfo.name ?? activeSymbol.ticker,
      );
      subscribers.set(subscriberUID, {
        cb: onRealtimeCallback,
        symbolId: s.id,
        resolution,
      });
      connectWs();
    },

    unsubscribeBars: (subscriberUID: string) => {
      subscribers.delete(subscriberUID);
    },
  };
}
