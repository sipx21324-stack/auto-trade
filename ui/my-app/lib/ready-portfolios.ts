export type PortfolioAsset = {
  id: string;
  nameKey: string;
  weight: number;
  color: string;
  symbol: string;
};

export type PortfolioBadge =
  | "growth"
  | "popular"
  | "beginner"
  | "recommended"
  | null;

export type PortfolioReturns = {
  m3: number;
  m6: number;
  y1: number;
  y3: number;
};

export type ReadyPortfolio = {
  id: string;
  titleKey: string;
  subtitleKey: string;
  badge: PortfolioBadge;
  returns: PortfolioReturns;
  investors: number;
  assets: PortfolioAsset[];
};

/** Sample base for return projection table (Toman). */
export const PORTFOLIO_BASE_TOMAN = 10_000_000;

export const READY_PORTFOLIOS: ReadyPortfolio[] = [
  {
    id: "top5-crypto",
    titleKey: "portfolio.p.top5.title",
    subtitleKey: "portfolio.p.top5.sub",
    badge: "growth",
    returns: { y3: 616.97, y1: 26.85, m6: -9.8, m3: -0.18 },
    investors: 2463,
    assets: [
      { id: "btc", nameKey: "portfolio.asset.btc", weight: 20, color: "#f7931a", symbol: "₿" },
      { id: "eth", nameKey: "portfolio.asset.eth", weight: 20, color: "#627eea", symbol: "Ξ" },
      { id: "xrp", nameKey: "portfolio.asset.xrp", weight: 20, color: "#23292f", symbol: "✕" },
      { id: "bnb", nameKey: "portfolio.asset.bnb", weight: 20, color: "#f3ba2f", symbol: "B" },
      { id: "sol", nameKey: "portfolio.asset.sol", weight: 20, color: "#9945ff", symbol: "◎" },
    ],
  },
  {
    id: "metals",
    titleKey: "portfolio.p.metals.title",
    subtitleKey: "portfolio.p.metals.sub",
    badge: "popular",
    returns: { y3: 416.73, y1: 151.05, m6: 56.34, m3: -9.48 },
    investors: 1890,
    assets: [
      { id: "xaut", nameKey: "portfolio.asset.gold", weight: 45, color: "#d4af37", symbol: "Au" },
      { id: "silver", nameKey: "portfolio.asset.silver", weight: 30, color: "#c0c0c0", symbol: "Ag" },
      { id: "copper", nameKey: "portfolio.asset.copper", weight: 25, color: "#b87333", symbol: "Cu" },
    ],
  },
  {
    id: "market-giants",
    titleKey: "portfolio.p.giants.title",
    subtitleKey: "portfolio.p.giants.sub",
    badge: null,
    returns: { y3: 831.48, y1: 212.47, m6: 67.95, m3: 13.15 },
    investors: 3120,
    assets: [
      { id: "xaut", nameKey: "portfolio.asset.gold", weight: 35, color: "#d4af37", symbol: "Au" },
      { id: "btc", nameKey: "portfolio.asset.btc", weight: 40, color: "#f7931a", symbol: "₿" },
      { id: "usdt", nameKey: "portfolio.asset.usdt", weight: 25, color: "#26a17b", symbol: "₮" },
    ],
  },
  {
    id: "black-gold",
    titleKey: "portfolio.p.black.title",
    subtitleKey: "portfolio.p.black.sub",
    badge: null,
    returns: { y3: 577.57, y1: 233.89, m6: 109.3, m3: 23 },
    investors: 980,
    assets: [
      { id: "oil", nameKey: "portfolio.asset.oil", weight: 50, color: "#1a1a1a", symbol: "🛢" },
      { id: "xaut", nameKey: "portfolio.asset.gold", weight: 50, color: "#d4af37", symbol: "Au" },
    ],
  },
  {
    id: "stable-capital",
    titleKey: "portfolio.p.stable.title",
    subtitleKey: "portfolio.p.stable.sub",
    badge: "beginner",
    returns: { y3: 843.1, y1: 278.21, m6: 89.45, m3: 12.58 },
    investors: 4210,
    assets: [
      { id: "usdt", nameKey: "portfolio.asset.usdt", weight: 55, color: "#26a17b", symbol: "₮" },
      { id: "xaut", nameKey: "portfolio.asset.gold", weight: 45, color: "#d4af37", symbol: "Au" },
    ],
  },
  {
    id: "tech-giants",
    titleKey: "portfolio.p.tech.title",
    subtitleKey: "portfolio.p.tech.sub",
    badge: "recommended",
    returns: { y3: 341.29, y1: 179.74, m6: 68.11, m3: 34.74 },
    investors: 1560,
    assets: [
      { id: "nvda", nameKey: "portfolio.asset.nvda", weight: 40, color: "#76b900", symbol: "N" },
      { id: "spacex", nameKey: "portfolio.asset.spacex", weight: 35, color: "#ffffff", symbol: "✦" },
      { id: "tsla", nameKey: "portfolio.asset.tsla", weight: 25, color: "#cc0000", symbol: "T" },
    ],
  },
];

export function projectedValue(base: number, pct: number) {
  return Math.round(base * (1 + pct / 100));
}
