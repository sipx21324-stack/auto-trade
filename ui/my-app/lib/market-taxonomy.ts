/**
 * Client-side market taxonomy — mirrors backend tradfi-normalize + crypto-sectors
 * so overview rows can be filtered even before forexTier/cryptoSector land in API.
 */

export type ForexTier = "major" | "minor" | "exotic";

export type CryptoSectorId =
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
  | "other";

export type StockKind = "stock" | "index";

const FX_CURRENCIES = new Set([
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "NZD",
  "SEK",
  "NOK",
  "DKK",
  "TRY",
  "ZAR",
  "MXN",
  "SGD",
  "HKD",
  "CNH",
  "CNY",
  "PLN",
  "HUF",
  "CZK",
  "ILS",
  "INR",
  "KRW",
  "BRL",
  "THB",
  "TWD",
]);

const FX_MAJOR = new Set([
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "NZD",
]);

const LABEL_PRIORITY = [
  "AI",
  "DeFi",
  "Layer 1/2",
  "MEME",
  "GameFi",
  "Infrastructure",
  "PoW",
  "Storage",
  "Metaverse",
  "NFT",
  "Payments",
  "New",
] as const;

const LABEL_TO_SECTOR: Record<string, CryptoSectorId> = {
  AI: "ai",
  DeFi: "defi",
  "Layer 1/2": "layer12",
  MEME: "meme",
  GameFi: "gamefi",
  Infrastructure: "infra",
  PoW: "pow",
  Storage: "storage",
  Metaverse: "metaverse",
  NFT: "nft",
  Payments: "payments",
  New: "new",
};

export const FOREX_TIER_OPTIONS: { id: ForexTier | "all"; key: string }[] = [
  { id: "all", key: "home.sub.fxAll" },
  { id: "major", key: "home.sub.fxMajor" },
  { id: "minor", key: "home.sub.fxMinor" },
  { id: "exotic", key: "home.sub.fxExotic" },
];

export const CRYPTO_SECTOR_OPTIONS: {
  id: CryptoSectorId | "all";
  key: string;
}[] = [
  { id: "all", key: "home.sub.cryptoAll" },
  { id: "layer12", key: "home.sub.layer12" },
  { id: "defi", key: "home.sub.defi" },
  { id: "ai", key: "home.sub.ai" },
  { id: "meme", key: "home.sub.meme" },
  { id: "gamefi", key: "home.sub.gamefi" },
  { id: "infra", key: "home.sub.infra" },
  { id: "pow", key: "home.sub.pow" },
  { id: "storage", key: "home.sub.storage" },
  { id: "metaverse", key: "home.sub.metaverse" },
  { id: "nft", key: "home.sub.nft" },
  { id: "payments", key: "home.sub.payments" },
  { id: "new", key: "home.sub.new" },
  { id: "other", key: "home.sub.other" },
];

export const STOCK_KIND_OPTIONS: { id: StockKind | "all"; key: string }[] = [
  { id: "all", key: "home.sub.stockAll" },
  { id: "stock", key: "home.sub.stocks" },
  { id: "index", key: "home.sub.indices" },
];

function isFxPairCode(code: string) {
  const u = code.toUpperCase();
  if (u.length !== 6) return false;
  return FX_CURRENCIES.has(u.slice(0, 3)) && FX_CURRENCIES.has(u.slice(3));
}

export function classifyForexTier(
  underlying: string,
  quoteAsset?: string,
): ForexTier | null {
  const raw = String(underlying || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  let pair = raw;
  if (!isFxPairCode(pair) && quoteAsset) {
    const q = quoteAsset
      .toUpperCase()
      .replace(/^USDT$/, "USD")
      .replace(/^USDC$/, "USD");
    if (FX_CURRENCIES.has(raw) && raw !== "USD" && q === "USD") {
      pair = `${raw}USD`;
    }
  }
  if (!isFxPairCode(pair) && FX_CURRENCIES.has(raw) && raw !== "USD") {
    pair = `${raw}USD`;
  }
  if (!isFxPairCode(pair)) return null;

  const a = pair.slice(0, 3);
  const b = pair.slice(3);
  const aMaj = FX_MAJOR.has(a);
  const bMaj = FX_MAJOR.has(b);
  if (!aMaj || !bMaj) return "exotic";
  if (a === "USD" || b === "USD") return "major";
  return "minor";
}

export function classifyCryptoSector(
  categories: string[] | null | undefined,
): CryptoSectorId {
  const set = new Set((categories ?? []).map((c) => String(c)));
  for (const label of LABEL_PRIORITY) {
    if (set.has(label)) return LABEL_TO_SECTOR[label] ?? "other";
  }
  return "other";
}

export function classifyStockKind(assetClass: string): StockKind | null {
  const ac = (assetClass || "").toLowerCase();
  if (ac === "stock") return "stock";
  if (ac === "index") return "index";
  return null;
}
