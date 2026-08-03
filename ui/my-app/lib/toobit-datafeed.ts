// TradingView datafeed — Toobit USDT-M futures or spot.
// History: GET /api/toobit/market/klines
// Live tip: mark-price (futures) or ticker last (spot).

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

function isSpotContract(contract: string) {
  return !contract.includes("-SWAP-");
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
  const base =
    contract.replace(/-SWAP-USDT$/i, "").replace(/USDT$/i, "") || "BTC";
  const ticker = `${base}USDT`;
  return {
    name: ticker,
    ticker,
    description: `${base} / USDT`,
    type: "crypto",
    session: "24x7",
    timezone: "Etc/UTC",
    exchange: "DERA",
    listed_exchange: "DERA",
    minmov: 1,
    pricescale: base === "BTC" ? 10 : 100,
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
    const base =
      contract.replace(/USDT$/i, "").replace(/[^A-Z0-9]/gi, "") || "BTC";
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
  const contract = symbol.toUpperCase();
  const subscribers = new Map<
    string,
    { cb: (bar: Bar) => void; resolution: string }
  >();
  const lastBarCache = new Map<string, Bar>();
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function cacheKey(resolution: string) {
    return `${contract}|${resolution}`;
  }

  function ensurePoll() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      if (subscribers.size === 0) return;
      try {
        const price = await fetchLivePrice(contract);
        if (!(price != null && price > 0)) return;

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
      } catch {
        /* best-effort live tip */
      }
    }, 2_500);
  }

  function stopPollIfIdle() {
    if (subscribers.size === 0 && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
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
        const url = `/api/toobit/market/klines?symbol=${encodeURIComponent(contract)}&resolution=${encodeURIComponent(resolution)}&limit=${size}&to=${Math.floor(to)}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        let bars = parseBarsPayload(raw).sort((a, b) => a.time - b.time);

        const fromMs = from * 1000;
        const toMs = to * 1000;
        const filtered = bars.filter((b) => b.time >= fromMs && b.time < toMs);
        if (filtered.length > 0) bars = filtered;
        if (bars.length === 0) {
          onHistoryCallback([], { noData: true });
          return;
        }

        if (firstDataRequest) {
          lastBarCache.set(cacheKey(resolution), bars[bars.length - 1]);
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
      ensurePoll();
    },

    unsubscribeBars: (subscriberUID: string) => {
      subscribers.delete(subscriberUID);
      stopPollIfIdle();
    },
  };
}
