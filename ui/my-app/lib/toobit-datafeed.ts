// TradingView datafeed — Toobit USDT-M futures or spot.
// History: GET /api/toobit/market/klines
// Live tip: Socket.IO /toobit-market-ws (mark + ticker), REST fallback.

import { io, type Socket } from "socket.io-client";
import {
  isBingxFuturesSymbol,
  normalizeFuturesSymbol,
} from "@/lib/futures-symbol";

type Bar = {
  time: number; // milliseconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Resolution = string;

const DEFAULT_SYMBOL = "BTC-SWAP-USDT";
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
    "360",
    "720",
    "1D",
    "1W",
    "1M",
  ],
  exchanges: [{ value: "DERA", name: "DERA", desc: "DERA" }],
  symbols_types: [{ name: "crypto", value: "crypto" }],
};

/** Compact Toobit spot (BTCUSDT) — not BingX/Toobit perps. */
function isSpotContract(contract: string) {
  if (isBingxFuturesSymbol(contract) || contract.includes("-SWAP-")) {
    return false;
  }
  return /^[A-Z0-9]+(USDT|USDC)$/i.test(contract.replace(/-/g, ""));
}

function contractBase(contract: string) {
  return (
    contract
      .replace(/-SWAP-(USDT|USDC|USD)$/i, "")
      .replace(/-(USDT|USDC|USD)$/i, "")
      .replace(/(USDT|USDC|USD)$/i, "") || "BTC"
  );
}

function pricescaleForContract(contract: string) {
  const base = contractBase(contract);
  const c = contract.toUpperCase();
  // BingX TradFi FX — match venue pricePrecision (JPY≈3, majors≈5)
  if (/^NC(FX|SK|CO|SI)/i.test(base) || /^NC(FX|SK|CO|SI)/i.test(c)) {
    if (/JPY/i.test(c)) return 1000;
    if (/XAU|XAG|GOLD/i.test(c)) return 100;
    return 100000;
  }
  if (base === "BTC") return 10;
  return 100;
}

function snapToBarStart(timeMs: number, resolution: string): number {
  const res = parseInt(resolution, 10);
  if (resolution === "1D" || resolution === "D") {
    const d = new Date(timeMs);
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

function symbolInfo(contract: string) {
  const base = contractBase(contract);
  const ticker = contract.includes("-") ? contract : `${base}USDT`;
  const tradFi = /^NC(FX|SK|CO|SI)/i.test(contract);
  return {
    name: ticker,
    ticker,
    description: tradFi
      ? base.replace(/^NC(FX|SK|CO|SI)/i, "")
      : `${base} / USDT`,
    // Keep as crypto — TV "forex" applies FX session filters that blank the chart
    // for 24x7 BingX TradFi wrappers (NCFXUSD2JPY-USDT etc.).
    type: "crypto",
    session: "24x7",
    timezone: "Etc/UTC",
    exchange: "DERA",
    listed_exchange: "DERA",
    minmov: 1,
    pricescale: pricescaleForContract(contract),
    has_intraday: true,
    has_daily: true,
    has_weekly_and_monthly: true,
    supported_resolutions: configurationData.supported_resolutions,
    volume_precision: 2,
    data_status: "streaming" as const,
    intraday_multipliers: ["1", "3", "5", "15", "30", "60", "120", "240", "360", "720"],
    format: "price" as const,
  };
}

async function fetchLivePrice(contract: string): Promise<number | null> {
  if (isSpotContract(contract)) {
    const base = contractBase(contract).replace(/[^A-Z0-9]/gi, "") || "BTC";
    const tickerSym = `${base}USDT`;
    const res = await fetch(
      `/api/toobit/market/ticker?symbol=${encodeURIComponent(tickerSym)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { last?: string | number };
    const price = Number(body.last);
    return price > 0 ? price : null;
  }
  const markRes = await fetch(
    `/api/toobit/market/mark-price?symbol=${encodeURIComponent(contract)}`,
    { cache: "no-store" },
  );
  if (!markRes.ok) return null;
  const markBody = (await markRes.json()) as { price?: string | number };
  const price = Number(markBody.price);
  return price > 0 ? price : null;
}

export function createToobitDatafeed(symbol = DEFAULT_SYMBOL) {
  const contract = normalizeFuturesSymbol(symbol);
  const subscribers = new Map<
    string,
    { cb: (bar: Bar) => void; resolution: string }
  >();
  const lastBarCache = new Map<string, Bar>();
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let socket: Socket | null = null;
  let socketReady = false;

  function cacheKey(resolution: string) {
    return `${contract}|${resolution}`;
  }

  function pushPrice(price: number) {
    if (!(price > 0) || subscribers.size === 0) return;
    const now = Date.now();
    for (const [, sub] of subscribers) {
      const key = cacheKey(sub.resolution);
      const prev = lastBarCache.get(key);
      if (!prev) continue;
      const barStart = snapToBarStart(now, sub.resolution);
      const bar: Bar =
        prev.time === barStart
          ? {
              ...prev,
              high: Math.max(prev.high, price),
              low: Math.min(prev.low, price),
              close: price,
            }
          : {
              time: barStart,
              open: price,
              high: price,
              low: price,
              close: price,
              volume: 0,
            };
      lastBarCache.set(key, bar);
      sub.cb(bar);
    }
  }

  function ensureSocket() {
    if (socket) return;
    socket = io(`${WS_BASE}/toobit`, {
      path: "/market-ws",
      transports: ["websocket", "polling"],
      reconnection: true,
    });
    socket.on("connect", () => {
      socketReady = true;
      socket?.emit("subscribe", { symbol: contract });
    });
    socket.on("disconnect", () => {
      socketReady = false;
    });
    const onPrice = (payload: { symbol?: string; price?: number; last?: number }) => {
      if (
        payload?.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      const price = Number(payload.price ?? payload.last ?? 0);
      pushPrice(price);
    };
    socket.on("mark", onPrice);
    socket.on("ticker", onPrice);
    // Trades move faster than mark — keep chart tip in sync with the book
    socket.on("trade", onPrice);
  }

  function ensurePollFallback() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      if (subscribers.size === 0) return;
      if (socketReady) return; // live stream healthy
      try {
        const price = await fetchLivePrice(contract);
        if (price != null) pushPrice(price);
      } catch {
        /* best-effort */
      }
    }, 5_000);
  }

  function stopIfIdle() {
    if (subscribers.size > 0) return;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (socket) {
      socket.emit("unsubscribe", { symbol: contract });
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
      socketReady = false;
    }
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
      const info = symbolInfo(contract);
      onResultReady([
        {
          symbol: info.ticker,
          full_name: `DERA:${info.ticker}`,
          description: info.description,
          exchange: "DERA",
          ticker: info.ticker,
          type: "crypto",
        },
      ]);
    },

    resolveSymbol: (
      _symbolName: string,
      onSymbolResolvedCallback: (info: ReturnType<typeof symbolInfo>) => void,
      _onResolveErrorCallback: (reason: string) => void,
    ) => {
      setTimeout(() => onSymbolResolvedCallback(symbolInfo(contract)), 0);
    },

    getBars: async (
      _symbolInfo: { ticker?: string; name?: string },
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
      try {
        const size = Math.min(
          1000,
          Math.max(
            firstDataRequest ? 500 : 100,
            countBack != null ? countBack + 5 : 0,
          ),
        );
        // First paint: omit `to` so BingX/Redis return the latest tip without
        // endTime edge-cases. Pagination still passes `to` for older pages.
        const qs = new URLSearchParams({
          symbol: contract,
          resolution: String(resolution),
          limit: String(size),
        });
        if (!firstDataRequest) {
          qs.set("to", String(Math.floor(to)));
        }
        const url = `/api/toobit/market/klines?${qs.toString()}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        let bars = parseBarsPayload(raw).sort((a, b) => a.time - b.time);

        const fromMs = from * 1000;
        const toMs = to * 1000;
        // Prefer bars inside the requested window. If the venue only returns
        // a recent tip (BingX without endTime / DB 1h fallback), keep bars
        // that end at-or-before `to` so the first paint is never empty.
        const inWindow = bars.filter((b) => b.time >= fromMs && b.time < toMs);
        if (inWindow.length > 0) {
          bars = inWindow;
        } else if (firstDataRequest) {
          const tip = bars.filter((b) => b.time < toMs);
          bars = tip.length > 0 ? tip : bars;
        } else {
          // Older history page with no overlap → stop pagination
          onHistoryCallback([], { noData: true });
          return;
        }
        if (bars.length === 0) {
          onHistoryCallback([], { noData: true });
          return;
        }

        if (firstDataRequest) {
          lastBarCache.set(cacheKey(resolution), bars[bars.length - 1]!);
        }
        onHistoryCallback(bars, { noData: false });
      } catch (err) {
        onErrorCallback((err as Error).message);
      }
    },

    subscribeBars: (
      _symbolInfo: { ticker?: string; name?: string },
      resolution: Resolution,
      onRealtimeCallback: (bar: Bar) => void,
      subscriberUID: string,
    ) => {
      subscribers.set(subscriberUID, {
        cb: onRealtimeCallback,
        resolution,
      });
      ensureSocket();
      ensurePollFallback();
    },

    unsubscribeBars: (subscriberUID: string) => {
      subscribers.delete(subscriberUID);
      stopIfIdle();
    },
  };
}
