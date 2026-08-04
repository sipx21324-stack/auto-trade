"use server";

import { getAdminToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function adminFetch(path: string, init?: RequestInit) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        body?.message ?? body?.error ?? `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data: body };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export type MatchStatus =
  | "matched"
  | "toobit_only"
  | "bingx_only"
  | "mexc_only";
export type Venue = "toobit" | "bingx" | "mexc" | "auto";
export type ExecutionVenue = "toobit" | "bingx" | "mexc";

export type SpotMarketRow = {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  baseAssetName: string;
  quoteAssetName: string;
  allowMargin: boolean;
  displayName?: string;
  iconUrl?: string | null;
  hasCustomIcon?: boolean;
  hasCustomName?: boolean;
  visible?: boolean;
  description?: string | null;
  website?: string | null;
  canonicalKey?: string;
  matchStatus?: MatchStatus;
  toobitSymbol?: string | null;
  toobitStatus?: string | null;
  bingxSymbol?: string | null;
  bingxStatus?: string | null;
  mexcSymbol?: string | null;
  mexcStatus?: string | null;
  preferredVenue?: Venue;
  executionVenue?: ExecutionVenue | null;
  normalizedSymbol?: string;
  normalizedName?: string;
  toobitPrice?: number | null;
  bingxPrice?: number | null;
  mexcPrice?: number | null;
  priceDiff?: number | null;
  priceDiffPct?: number | null;
  priceMid?: number | null;
};

export type SpotMarketsPayload = {
  count: number;
  serverTime: number | null;
  summary?: {
    matched: number;
    toobitOnly: number;
    bingxOnly: number;
    mexcOnly: number;
  };
  symbols: SpotMarketRow[];
};

export type SpotAssetDetail = {
  baseAsset: string;
  exchangeName: string;
  displayName: string | null;
  iconUrl: string | null;
  resolvedIconUrl: string | null;
  defaultIconUrl: string | null;
  description: string | null;
  website: string | null;
  visible: boolean;
  adminNote: string | null;
  pairs: Array<{
    symbol: string;
    quoteAsset: string;
    status: string;
    allowMargin: boolean;
  }>;
  updatedAt: string | null;
};

export type FuturesMarketRow = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  marginToken: string;
  inverse: boolean;
  index: string;
  contractMultiplier: number;
  categories: string[];
  isRwa: boolean;
  rwaType: string | null;
  assetClass: string;
  forexTier?: "major" | "minor" | "exotic" | null;
  cryptoSector?:
    | "layer12"
    | "defi"
    | "ai"
    | "meme"
    | "gamefi"
    | "infra"
    | "pow"
    | "storage"
    | "metaverse"
    | "nft"
    | "payments"
    | "new"
    | "other"
    | null;
  closingStartTime: string | null;
  closingEndTime: string | null;
  iconUrl?: string | null;
  displayName?: string | null;
  description?: string | null;
  website?: string | null;
  visible?: boolean;
  iconCustom?: boolean;
  hasCustomName?: boolean;
  hasCustomIcon?: boolean;
  adminNote?: string | null;
  canonicalKey?: string;
  matchStatus?: MatchStatus;
  toobitSymbol?: string | null;
  toobitStatus?: string | null;
  bingxSymbol?: string | null;
  bingxStatus?: string | null;
  mexcSymbol?: string | null;
  mexcStatus?: string | null;
  preferredVenue?: Venue;
  executionVenue?: ExecutionVenue | null;
  normalizedSymbol?: string;
  normalizedName?: string;
  toobitPrice?: number | null;
  bingxPrice?: number | null;
  mexcPrice?: number | null;
  priceDiff?: number | null;
  priceDiffPct?: number | null;
  priceMid?: number | null;
};

export type FuturesMarketsPayload = {
  count: number;
  serverTime: number | null;
  categories: string[];
  assetClasses: Record<string, number>;
  forexTiers?: Record<string, number>;
  cryptoSectors?: Record<string, number>;
  summary?: {
    matched: number;
    toobitOnly: number;
    bingxOnly: number;
    mexcOnly: number;
  };
  contracts: FuturesMarketRow[];
};

export type FuturesMarketDetail = FuturesMarketRow & {
  resolvedIconUrl: string | null;
  defaultIconUrl: string | null;
  updatedAt: string | null;
};

export async function fetchToobitSpotMarkets(_opts?: { force?: boolean }) {
  return adminFetch("/markets/admin/spot") as Promise<
    | { ok: true; data: SpotMarketsPayload }
    | { ok: false; error: string }
  >;
}

export async function fetchSpotAssetDetail(baseAsset: string) {
  const id = encodeURIComponent(`spot:${baseAsset.trim().toUpperCase()}/USDT`);
  return adminFetch(`/markets/admin/market/${id}`) as Promise<
    | { ok: true; data: SpotAssetDetail }
    | { ok: false; error: string }
  >;
}

export async function updateSpotAsset(
  baseAsset: string,
  body: {
    displayName?: string | null;
    iconUrl?: string | null;
    description?: string | null;
    website?: string | null;
    visible?: boolean;
    adminNote?: string | null;
    preferredVenue?: Venue;
  },
) {
  const key = encodeURIComponent(`spot:${baseAsset.trim().toUpperCase()}/USDT`);
  return adminFetch(`/markets/admin/market/${key}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function uploadSpotAssetIcon(baseAsset: string, formData: FormData) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(baseAsset.trim().toUpperCase());
  try {
    const res = await fetch(
      `${BACKEND_URL}/toobit/admin/spot-assets/${id}/icon`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        cache: "no-store",
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Upload failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export async function fetchToobitFuturesMarkets() {
  return adminFetch("/markets/admin/futures") as Promise<
    | { ok: true; data: FuturesMarketsPayload }
    | { ok: false; error: string }
  >;
}

export type ChartHealthLevel = "complete" | "partial" | "missing";

export type ChartHealthRow = {
  symbol: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  status: string;
  visible: boolean;
  level: ChartHealthLevel;
  missing: string[];
  ticker: {
    has: boolean;
    last: number | null;
    volumeQuote: number | null;
    change24hPct: number | null;
    sparklineLen: number;
    updatedAt: string | null;
  };
  candles: {
    intervals: string[];
    bars1h: number;
    bars5m: number;
    barsTotal: number;
    volume1hSum: number;
    oldest1h: number | null;
    newest1h: number | null;
    coverageHours1h: number | null;
  };
};

export type ChartHealthPayload = {
  criteria: {
    completeMin1hBars: number;
    completeMinSparkline: number;
    note: string;
  };
  summary: {
    total: number;
    complete: number;
    partial: number;
    missing: number;
    withTicker: number;
    withVolume: number;
    with1hCandles: number;
    with5mCandles: number;
    totalCandleRows: number;
    intervals: string[];
  };
  rows: ChartHealthRow[];
};

/** Desk catalog DB chart/ticker/volume completeness (toobit_candles + tickers). */
export async function fetchFuturesChartHealth(opts?: {
  assetClass?: string;
  status?: string;
}) {
  const qs = new URLSearchParams();
  if (opts?.assetClass) qs.set("assetClass", opts.assetClass);
  if (opts?.status) qs.set("status", opts.status);
  const q = qs.toString() ? `?${qs}` : "";
  return adminFetch(`/toobit/admin/markets/futures/chart-health${q}`) as Promise<
    | { ok: true; data: ChartHealthPayload }
    | { ok: false; error: string }
  >;
}

/** Prioritize backfill of symbols with &lt;24×1h bars. */
export async function backfillFuturesCandles(limit = 80) {
  const qs = limit ? `?limit=${limit}` : "";
  return adminFetch(`/toobit/admin/markets/futures/backfill-candles${qs}`, {
    method: "POST",
  }) as Promise<
    | { ok: true; data: { attempted: number; filled: number } }
    | { ok: false; error: string }
  >;
}

export async function syncBrokerMarkets() {
  return adminFetch("/markets/admin/sync", { method: "POST" }) as Promise<
    | {
        ok: true;
        data: {
          spot: number;
          futures: number;
          matched: number;
          toobitOnly: number;
          bingxOnly: number;
          mexcOnly: number;
        };
      }
    | { ok: false; error: string }
  >;
}

/** @deprecated use syncBrokerMarkets */
export async function syncToobitFuturesMarkets() {
  return syncBrokerMarkets();
}

export async function fetchFuturesMarketDetail(symbol: string) {
  const id = encodeURIComponent(symbol.trim());
  return adminFetch(`/markets/admin/market/${id}`) as Promise<
    | { ok: true; data: FuturesMarketDetail }
    | { ok: false; error: string }
  >;
}

export async function updateFuturesMarket(
  symbolOrKey: string,
  body: {
    displayName?: string | null;
    iconUrl?: string | null;
    description?: string | null;
    website?: string | null;
    visible?: boolean;
    adminNote?: string | null;
    preferredVenue?: Venue;
  },
) {
  const key = encodeURIComponent(symbolOrKey.trim());
  return adminFetch(`/markets/admin/market/${key}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  }) as Promise<
    | {
        ok: true;
        data: FuturesMarketRow & {
          quoteReload?: {
            status: "ok" | "skipped" | "error";
            venue: string | null;
            exchangeSymbol: string | null;
            cacheSymbols: string[];
            bars1h: number;
            last: number | null;
            volumeQuote: number | null;
            error?: string;
          } | null;
        };
      }
    | { ok: false; error: string }
  >;
}

export async function reloadFuturesQuotes(canonicalKey: string) {
  const key = encodeURIComponent(canonicalKey.trim());
  return adminFetch(`/markets/admin/market/${key}/reload-quotes`, {
    method: "POST",
  }) as Promise<
    | {
        ok: true;
        data: {
          status: "ok" | "skipped" | "error";
          venue: string | null;
          exchangeSymbol: string | null;
          bars1h: number;
          last: number | null;
          error?: string;
        };
      }
    | { ok: false; error: string }
  >;
}

export async function uploadFuturesMarketIcon(
  symbol: string,
  formData: FormData,
) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(symbol.trim().toUpperCase());
  try {
    const res = await fetch(
      `${BACKEND_URL}/toobit/admin/futures-markets/${id}/icon`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        cache: "no-store",
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Upload failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export async function enrichCoinIcons(limit = 40) {
  return adminFetch("/markets/admin/coins/enrich-icons", {
    method: "POST",
    body: JSON.stringify({ limit }),
  });
}

export async function aiCompleteCoins(limit = 15) {
  return adminFetch("/markets/admin/coins/ai-complete", {
    method: "POST",
    body: JSON.stringify({ limit }),
  });
}

export async function enrichOneCoin(baseAsset: string) {
  const id = encodeURIComponent(baseAsset.trim().toUpperCase());
  return adminFetch(`/markets/admin/coins/${id}/coingecko`, {
    method: "POST",
  });
}
