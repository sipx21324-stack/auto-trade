/**
 * Canonical market taxonomy — single classify() for broker + catalog dual-write.
 *
 * Layers:
 *   assetClass     → crypto | forex | metal | stock | index | commodity
 *   quoteMarket    → USDT | USDC | USD
 *   cryptoSector   → layer12 | defi | ai | meme | …
 *   forexTier      → major | minor | exotic
 *   metalKind      → precious | industrial
 *   commodityKind  → energy | other
 *   categories     → normalized tag array (exchange labels + structural tags)
 */

import {
  classifyCryptoSector,
  type CryptoSectorId,
  CRYPTO_SECTOR_META,
} from './crypto-sectors';
import {
  classifyForexTier,
  classifyTradFiCode,
  COMMODITY_CODES,
  METAL_CODES,
  normalizeFuturesIdentity,
  type ForexTier,
} from './tradfi-normalize';

export type AssetClassId =
  | 'crypto'
  | 'forex'
  | 'metal'
  | 'stock'
  | 'index'
  | 'commodity'
  | 'other';

export type QuoteMarketId = 'USDT' | 'USDC' | 'USD';

export type MetalKind = 'precious' | 'industrial';
export type CommodityKind = 'energy' | 'other';
export type TaxonomySource = 'merged' | 'toobit' | 'heuristic' | 'manual';

export type MarketTaxonomyAssignment = {
  assetClass: AssetClassId;
  quoteMarket: QuoteMarketId;
  cryptoSector: CryptoSectorId | null;
  forexTier: ForexTier | null;
  metalKind: MetalKind | null;
  commodityKind: CommodityKind | null;
  /** Normalized tags for chips / filters */
  categories: string[];
  taxonomySource: TaxonomySource;
};

const PRECIOUS_METALS = new Set([
  'XAU',
  'XAG',
  'XPT',
  'XPD',
  'XAUT',
  'PAXG',
  'GOLD',
  'SILVER',
]);

const ENERGY_COMMODITIES = new Set([
  'XTI',
  'XBR',
  'NG',
  'WTI',
  'BRENT',
  'CL',
  'UKOIL',
  'USOIL',
  'GASOLINE',
  'HEATINGOIL',
  'NATGAS',
]);

/** Well-known underlyings when exchange tags are missing (BingX). */
const KNOWN_CRYPTO_SECTOR: Record<string, CryptoSectorId> = {
  BTC: 'pow',
  ETH: 'layer12',
  SOL: 'layer12',
  AVAX: 'layer12',
  ADA: 'layer12',
  DOT: 'layer12',
  ATOM: 'layer12',
  NEAR: 'layer12',
  APT: 'layer12',
  SUI: 'layer12',
  SEI: 'layer12',
  TON: 'layer12',
  TRX: 'layer12',
  XRP: 'payments',
  XLM: 'payments',
  LTC: 'pow',
  BCH: 'pow',
  DOGE: 'meme',
  SHIB: 'meme',
  PEPE: 'meme',
  FLOKI: 'meme',
  BONK: 'meme',
  WIF: 'meme',
  MEME: 'meme',
  UNI: 'defi',
  AAVE: 'defi',
  LINK: 'infra',
  MKR: 'defi',
  CRV: 'defi',
  COMP: 'defi',
  SNX: 'defi',
  SUSHI: 'defi',
  LDO: 'defi',
  PENDLE: 'defi',
  JUP: 'defi',
  FET: 'ai',
  RENDER: 'ai',
  RNDR: 'ai',
  TAO: 'ai',
  WLD: 'ai',
  AI: 'ai',
  AKT: 'ai',
  FIL: 'storage',
  AR: 'storage',
  STORJ: 'storage',
  AXS: 'gamefi',
  SAND: 'metaverse',
  MANA: 'metaverse',
  GALA: 'gamefi',
  IMX: 'gamefi',
  APE: 'nft',
  BLUR: 'nft',
};

const STRUCTURAL_OK = new Set([
  'Perpetual',
  'TradFi',
  'RWA',
  ...CRYPTO_SECTOR_META.flatMap((m) => m.exchangeLabels),
]);

const SECTOR_TO_LABEL = new Map<CryptoSectorId, string>();
for (const m of CRYPTO_SECTOR_META) {
  if (m.exchangeLabels[0]) SECTOR_TO_LABEL.set(m.id, m.exchangeLabels[0]);
}

export function stripLeverageTicker(base: string): string {
  return String(base || '')
    .toUpperCase()
    .replace(/^1000000/, '')
    .replace(/^100000/, '')
    .replace(/^10000/, '')
    .replace(/^1000/, '')
    .replace(/[^A-Z0-9]/g, '');
}

export function detectQuoteMarket(
  quoteAsset?: string | null,
  symbol?: string | null,
  assetClass?: string | null,
): QuoteMarketId {
  const q = String(quoteAsset || '').toUpperCase();
  const sym = String(symbol || '').toUpperCase();
  if (q === 'USDC' || /-SWAP-USDC$/i.test(sym) || /USDC$/i.test(sym)) {
    return 'USDC';
  }
  if (q === 'USD' || (assetClass === 'forex' && (q === 'USDT' || !q))) {
    // FX book quoted vs USD conceptually; settlement may still be USDT
    if (assetClass === 'forex') return 'USD';
  }
  if (q === 'USDT' || /-SWAP-USDT$/i.test(sym) || /USDT$/i.test(sym)) {
    return 'USDT';
  }
  if (assetClass === 'forex' || assetClass === 'metal' || assetClass === 'index') {
    return 'USD';
  }
  return q === 'USDC' ? 'USDC' : 'USDT';
}

export function mergeCategoryTags(
  ...lists: Array<string[] | null | undefined>
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    for (const raw of list ?? []) {
      const t = String(raw || '').trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

export function classifyMetalKind(base: string): MetalKind {
  const u = stripLeverageTicker(base);
  if (PRECIOUS_METALS.has(u) || /^XAU|^XAG|^XPT|^XPD/.test(u)) {
    return 'precious';
  }
  return 'industrial';
}

export function classifyCommodityKind(base: string): CommodityKind {
  const u = stripLeverageTicker(base);
  return ENERGY_COMMODITIES.has(u) ? 'energy' : 'other';
}

function resolveCryptoSector(
  base: string,
  categories: string[],
): { sector: CryptoSectorId; source: TaxonomySource } {
  const fromTags = classifyCryptoSector(categories);
  if (fromTags !== 'other') {
    return { sector: fromTags, source: 'toobit' };
  }
  const known = KNOWN_CRYPTO_SECTOR[stripLeverageTicker(base)];
  if (known) return { sector: known, source: 'heuristic' };
  return { sector: 'other', source: 'heuristic' };
}

function ensureSectorTag(
  categories: string[],
  sector: CryptoSectorId | null,
): string[] {
  if (!sector || sector === 'other') return categories;
  const label = SECTOR_TO_LABEL.get(sector);
  if (!label || categories.includes(label)) return categories;
  return mergeCategoryTags(categories, [label]);
}

export function classifyMarketTaxonomy(input: {
  symbol?: string | null;
  baseAsset?: string | null;
  quoteAsset?: string | null;
  assetClass?: string | null;
  categories?: string[] | null;
  displayName?: string | null;
  taxonomySource?: TaxonomySource;
}): MarketTaxonomyAssignment {
  const symbol = String(input.symbol || '').toUpperCase();
  const rawCats = mergeCategoryTags(input.categories);

  const id = normalizeFuturesIdentity({
    symbol: symbol || `${input.baseAsset || ''}-USDT`,
    underlying: input.baseAsset,
    quoteAsset: input.quoteAsset,
    displayName: input.displayName,
    categories: rawCats,
  });

  let assetClass = (input.assetClass || id.assetClass || 'crypto').toLowerCase();
  const codeHint = classifyTradFiCode(id.base);
  if (
    (!input.assetClass || input.assetClass === 'crypto' || input.assetClass === 'other') &&
    codeHint
  ) {
    assetClass = codeHint;
  }
  if (!['crypto', 'forex', 'metal', 'stock', 'index', 'commodity'].includes(assetClass)) {
    assetClass = 'other';
  }

  const quoteMarket = detectQuoteMarket(
    input.quoteAsset || id.quote,
    symbol,
    assetClass,
  );

  let cryptoSector: CryptoSectorId | null = null;
  let forexTier: ForexTier | null = null;
  let metalKind: MetalKind | null = null;
  let commodityKind: CommodityKind | null = null;
  let source: TaxonomySource = input.taxonomySource || 'merged';

  let categories = mergeCategoryTags(rawCats, ['Perpetual']);
  if (assetClass !== 'crypto') {
    categories = mergeCategoryTags(categories, ['TradFi']);
  }

  if (assetClass === 'crypto') {
    const resolved = resolveCryptoSector(id.base, categories);
    cryptoSector = resolved.sector;
    if (resolved.source === 'toobit') source = 'merged';
    else if (!input.taxonomySource) source = resolved.source;
    categories = ensureSectorTag(categories, cryptoSector);
  } else if (assetClass === 'forex') {
    forexTier = classifyForexTier(id.base, input.quoteAsset || id.quote);
    source = input.taxonomySource || 'heuristic';
  } else if (assetClass === 'metal') {
    metalKind = classifyMetalKind(id.base);
    // Also accept METAL_CODES membership
    if (!METAL_CODES.has(stripLeverageTicker(id.base)) && metalKind === 'industrial') {
      metalKind = classifyMetalKind(id.base);
    }
    source = input.taxonomySource || 'heuristic';
  } else if (assetClass === 'commodity') {
    commodityKind = classifyCommodityKind(id.base);
    source = input.taxonomySource || 'heuristic';
  } else {
    source = input.taxonomySource || 'heuristic';
  }

  // Drop empty / junk while keeping structural + sector labels
  categories = categories.filter(
    (t) => STRUCTURAL_OK.has(t) || t === '50% Fees' || t.length <= 32,
  );

  return {
    assetClass: assetClass as AssetClassId,
    quoteMarket,
    cryptoSector,
    forexTier,
    metalKind,
    commodityKind,
    categories,
    taxonomySource: source,
  };
}

/** Apply assignment onto a mutable entity-like object. */
export function applyTaxonomyToEntity<
  T extends {
    assetClass?: string;
    quoteMarket?: string | null;
    cryptoSector?: string | null;
    forexTier?: string | null;
    metalKind?: string | null;
    commodityKind?: string | null;
    categories?: string[] | null;
    taxonomySource?: string | null;
    taxonomyLocked?: boolean;
  },
>(entity: T, tax: MarketTaxonomyAssignment, opts?: { force?: boolean }): T {
  if (entity.taxonomyLocked && !opts?.force) return entity;
  entity.assetClass = tax.assetClass;
  entity.quoteMarket = tax.quoteMarket;
  entity.cryptoSector = tax.cryptoSector;
  entity.forexTier = tax.forexTier;
  entity.metalKind = tax.metalKind;
  entity.commodityKind = tax.commodityKind;
  entity.categories = tax.categories;
  entity.taxonomySource = tax.taxonomySource;
  return entity;
}
