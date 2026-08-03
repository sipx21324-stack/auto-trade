export type MarketCategory = "crypto" | "metals" | "stocks" | "forex";

export type MarketSymbol = {
  symbol: string;
  label: string;
  name: string;
  /** Where the row navigates (usually /market). */
  href: string;
  /** Optional trade desk when live. */
  tradeHref: string | null;
  category: MarketCategory;
  tone: string;
  live: boolean;
};

export const MARKET_SYMBOLS: MarketSymbol[] = [
  {
    symbol: "BTCUSDT",
    label: "BTCUSDT",
    name: "Bitcoin",
    href: "/market",
    tradeHref: "/futures?symbol=BTC-SWAP-USDT",
    category: "crypto",
    tone: "#F7931A",
    live: true,
  },
  {
    symbol: "ETHUSDT",
    label: "ETHUSDT",
    name: "Ethereum",
    href: "/market",
    tradeHref: "/futures?symbol=ETH-SWAP-USDT",
    category: "crypto",
    tone: "#627EEA",
    live: true,
  },
  {
    symbol: "SOLUSDT",
    label: "SOLUSDT",
    name: "Solana",
    href: "/market",
    tradeHref: "/futures?symbol=SOL-SWAP-USDT",
    category: "crypto",
    tone: "#9945FF",
    live: true,
  },
  {
    symbol: "XRPUSDT",
    label: "XRPUSDT",
    name: "XRP",
    href: "/market",
    tradeHref: "/futures?symbol=XRP-SWAP-USDT",
    category: "crypto",
    tone: "#8B9BB4",
    live: true,
  },
  {
    symbol: "XAUUSDT",
    label: "XAUUSDT",
    name: "Gold",
    href: "/market",
    tradeHref: null,
    category: "metals",
    tone: "#D4AF37",
    live: false,
  },
  {
    symbol: "XAGUSDT",
    label: "XAGUSDT",
    name: "Silver",
    href: "/market",
    tradeHref: null,
    category: "metals",
    tone: "#C0C0C0",
    live: false,
  },
  {
    symbol: "PAXGUSDT",
    label: "PAXGUSDT",
    name: "PAXG Gold",
    href: "/market",
    tradeHref: "/spot",
    category: "metals",
    tone: "#E8B923",
    live: true,
  },
  {
    symbol: "AAPL",
    label: "AAPL",
    name: "Apple",
    href: "/market",
    tradeHref: null,
    category: "stocks",
    tone: "#A2AAAD",
    live: false,
  },
  {
    symbol: "TSLA",
    label: "TSLA",
    name: "Tesla",
    href: "/market",
    tradeHref: null,
    category: "stocks",
    tone: "#E31937",
    live: false,
  },
  {
    symbol: "NVDA",
    label: "NVDA",
    name: "NVIDIA",
    href: "/market",
    tradeHref: null,
    category: "stocks",
    tone: "#76B900",
    live: false,
  },
  {
    symbol: "SPX",
    label: "SPX",
    name: "S&P 500",
    href: "/market",
    tradeHref: null,
    category: "stocks",
    tone: "#4B8BBE",
    live: false,
  },
  {
    symbol: "EURUSD",
    label: "EUR/USD",
    name: "Euro",
    href: "/market",
    tradeHref: null,
    category: "forex",
    tone: "#003399",
    live: false,
  },
  {
    symbol: "GBPUSD",
    label: "GBP/USD",
    name: "Pound",
    href: "/market",
    tradeHref: null,
    category: "forex",
    tone: "#C8102E",
    live: false,
  },
  {
    symbol: "USDJPY",
    label: "USD/JPY",
    name: "Yen",
    href: "/market",
    tradeHref: null,
    category: "forex",
    tone: "#BC002D",
    live: false,
  },
  {
    symbol: "USDCAD",
    label: "USD/CAD",
    name: "Loonie",
    href: "/market",
    tradeHref: null,
    category: "forex",
    tone: "#FF0000",
    live: false,
  },
];

export function fmtMarketPrice(n: number | null) {
  if (n == null || !(n > 0)) return "—";
  return n.toLocaleString(undefined, {
    maximumFractionDigits: n >= 1000 ? 1 : 4,
  });
}

export function fmtMarketPct(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}
