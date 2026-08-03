/** Shared spot symbol helpers — safe for server and client. */

const KNOWN_QUOTES = ["USDT", "USDC", "BTC", "ETH", "BNB"] as const;

export function normalizeSpotSymbol(raw?: string | null): string {
  let s = (raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return "BTCUSDT";
  s = s.replace(/\//g, "").replace(/-/g, "").replace(/_/g, "");
  if (s.includes("SWAP")) {
    const base = s.replace(/SWAPUSDT$/i, "").replace(/USDT$/i, "") || "BTC";
    return `${base}USDT`;
  }
  if (/^[A-Z0-9]+USDT$/.test(s)) return s;
  if (/^[A-Z0-9]+USDC$/.test(s)) return s;
  if (/^[A-Z0-9]+BTC$/.test(s) && !s.endsWith("WBTC")) return s;
  if (/^[A-Z0-9]+ETH$/.test(s) && s !== "ETH") return s;
  if (/^[A-Z0-9]{2,20}$/.test(s)) return `${s}USDT`;
  return "BTCUSDT";
}

export function parseSpotSymbol(symbol: string): {
  marketSymbol: string;
  baseAsset: string;
  quoteAsset: string;
} {
  const marketSymbol = normalizeSpotSymbol(symbol);
  for (const q of KNOWN_QUOTES) {
    if (marketSymbol.endsWith(q) && marketSymbol.length > q.length) {
      return {
        marketSymbol,
        baseAsset: marketSymbol.slice(0, -q.length),
        quoteAsset: q,
      };
    }
  }
  return {
    marketSymbol: "BTCUSDT",
    baseAsset: "BTC",
    quoteAsset: "USDT",
  };
}

export function spotBaseFromSymbol(symbol: string): string {
  return parseSpotSymbol(symbol).baseAsset;
}
