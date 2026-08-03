/**
 * Chart instruments from LBank spot (keep in sync with backend market-symbols).
 * Gold = PAXG — LBank spot has no native xau_usdt.
 */
export type MarketAssetClass = "crypto" | "commodity";

export type MarketSymbol = {
  id: string;
  ticker: string;
  base: string;
  quote: string;
  name: string;
  assetClass: MarketAssetClass;
  priceDecimals: number;
  short: string;
};

export const MARKET_SYMBOLS: readonly MarketSymbol[] = [
  {
    id: "btc_usdt",
    ticker: "BTC/USDT",
    base: "BTC",
    quote: "USDT",
    name: "Bitcoin",
    assetClass: "crypto",
    priceDecimals: 2,
    short: "BTC",
  },
  {
    id: "eth_usdt",
    ticker: "ETH/USDT",
    base: "ETH",
    quote: "USDT",
    name: "Ethereum",
    assetClass: "crypto",
    priceDecimals: 2,
    short: "ETH",
  },
  {
    id: "sol_usdt",
    ticker: "SOL/USDT",
    base: "SOL",
    quote: "USDT",
    name: "Solana",
    assetClass: "crypto",
    priceDecimals: 2,
    short: "SOL",
  },
  {
    id: "bnb_usdt",
    ticker: "BNB/USDT",
    base: "BNB",
    quote: "USDT",
    name: "BNB",
    assetClass: "crypto",
    priceDecimals: 2,
    short: "BNB",
  },
  {
    id: "xrp_usdt",
    ticker: "XRP/USDT",
    base: "XRP",
    quote: "USDT",
    name: "XRP",
    assetClass: "crypto",
    priceDecimals: 4,
    short: "XRP",
  },
  {
    id: "trx_usdt",
    ticker: "TRX/USDT",
    base: "TRX",
    quote: "USDT",
    name: "TRON",
    assetClass: "crypto",
    priceDecimals: 4,
    short: "TRX",
  },
  {
    id: "doge_usdt",
    ticker: "DOGE/USDT",
    base: "DOGE",
    quote: "USDT",
    name: "Dogecoin",
    assetClass: "crypto",
    priceDecimals: 5,
    short: "DOGE",
  },
  {
    id: "ada_usdt",
    ticker: "ADA/USDT",
    base: "ADA",
    quote: "USDT",
    name: "Cardano",
    assetClass: "crypto",
    priceDecimals: 4,
    short: "ADA",
  },
  {
    id: "paxg_usdt",
    ticker: "PAXG/USDT",
    base: "PAXG",
    quote: "USDT",
    name: "Gold (PAXG)",
    assetClass: "commodity",
    priceDecimals: 2,
    short: "GOLD",
  },
] as const;

export const DEFAULT_MARKET_SYMBOL_ID = "btc_usdt";

export function findMarketSymbol(
  idOrTicker: string | null | undefined,
): MarketSymbol | undefined {
  if (!idOrTicker) return undefined;
  const q = idOrTicker.trim().toLowerCase().replace(/[/-]/g, "_");
  const tickerQ = idOrTicker.trim().toUpperCase();
  return MARKET_SYMBOLS.find(
    (s) =>
      s.id === q ||
      s.ticker === tickerQ ||
      s.ticker.replace("/", "_").toLowerCase() === q ||
      s.short.toLowerCase() === q ||
      (q === "gold" && s.id === "paxg_usdt") ||
      (q === "xau_usdt" && s.id === "paxg_usdt"),
  );
}

export function resolveMarketSymbol(
  idOrTicker: string | null | undefined,
): MarketSymbol {
  return (
    findMarketSymbol(idOrTicker) ??
    MARKET_SYMBOLS.find((s) => s.id === DEFAULT_MARKET_SYMBOL_ID)!
  );
}

export function pricescaleFor(symbol: MarketSymbol): number {
  return Math.pow(10, Math.max(0, symbol.priceDecimals));
}

export function formatMarketPrice(
  price: number,
  symbol: MarketSymbol,
): string {
  return price.toLocaleString(undefined, {
    minimumFractionDigits: Math.min(2, symbol.priceDecimals),
    maximumFractionDigits: symbol.priceDecimals,
  });
}
