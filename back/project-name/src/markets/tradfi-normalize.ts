/**
 * TradFi / forex / metal normalization across Toobit + BingX.
 *
 * BingX wraps many TradFi under opaque codes:
 *   NCFXEUR2USD-USDT  displayName EURUSD-USDT  → EURUSD
 *   NCSKTSLA2USD-USDT displayName TSLA-USDT    → TSLA (stock)
 *   NCCOGOLD2USD-USDT displayName GOLD(XAU)…   → XAU (metal)
 *
 * Toobit uses clean underlyings:
 *   EUR-SWAP-USDT → EUR  (synthetic EURUSD vs USDT)
 *   GBPUSD-SWAP-USDT → GBPUSD
 */

export const FX_CURRENCIES = new Set([
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'CHF',
  'NZD',
  'CNH',
  'CNY',
  'HKD',
  'SGD',
  'TRY',
  'MXN',
  'ZAR',
  'SEK',
  'NOK',
  'PLN',
  'DKK',
  'ILS',
  'BRL',
  'ARS',
  'KRW',
  'TWD',
  'IDR',
  'USD',
]);

export const METAL_CODES = new Set([
  'XAU',
  'XAG',
  'XPT',
  'XPD',
  'XAUT',
  'XAL',
  'XNI',
  'XZN',
  'XPB',
  'COPPER',
  'GOLD',
  'SILVER',
]);

export const INDEX_CODES = new Set([
  'US30',
  'SPX500',
  'SP500',
  'NAS100',
  'NASDAQ100',
  'US2000',
  'RUSSELL2000',
  'DOWJONES',
  'JPN225',
  'NIKKEI225',
  'UK100',
  'GER40',
  'FRA40',
  'EU50',
  'EUSTX50',
  'VIX',
  'AUS200',
  'KR200',
  'DXY',
  'NIFTY50',
  'NIFTYBANK',
]);

export const COMMODITY_CODES = new Set([
  'XTI',
  'XBR',
  'NG',
  'WTI',
  'BRENT',
  'CL',
  'UKOIL',
  'USOIL',
  'COFFEE',
  'COCOA',
  'COTTON',
  'SUGAR',
  'WHEAT',
  'SOYBEANS',
  'GASOLINE',
  'HEATINGOIL',
  'NATGAS',
]);

/** G7 / liquid majors used for Major vs Minor (cross) vs Exotic. */
export const FX_MAJOR_CURRENCIES = new Set([
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'CHF',
  'NZD',
]);

export type ForexTier = 'major' | 'minor' | 'exotic';

export function isFxPairCode(code: string): boolean {
  const u = code.toUpperCase();
  if (u.length !== 6) return false;
  return FX_CURRENCIES.has(u.slice(0, 3)) && FX_CURRENCIES.has(u.slice(3));
}

/**
 * Classic FX book tiers:
 * - major: USD + another major (EURUSD, USDJPY, …)
 * - minor: cross of two majors without USD (EURGBP, GBPJPY, …)
 * - exotic: any leg outside the major-8 set (USDTRY, EURSGD, NOKUSD, …)
 */
export function classifyForexTier(
  baseOrPair: string,
  quote?: string,
): ForexTier | null {
  const raw = String(baseOrPair || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  let pair = raw;
  if (!isFxPairCode(pair) && quote) {
    const expanded = expandToFxPair(raw, quote);
    if (expanded) pair = expanded;
  }
  if (!isFxPairCode(pair) && FX_CURRENCIES.has(raw) && raw !== 'USD') {
    pair = `${raw}USD`;
  }
  if (!isFxPairCode(pair)) return null;

  const a = pair.slice(0, 3);
  const b = pair.slice(3);
  const aMaj = FX_MAJOR_CURRENCIES.has(a);
  const bMaj = FX_MAJOR_CURRENCIES.has(b);
  if (!aMaj || !bMaj) return 'exotic';
  if (a === 'USD' || b === 'USD') return 'major';
  return 'minor';
}

/** EUR + USDT → EURUSD ; GBPUSD stays GBPUSD */
export function expandToFxPair(base: string, quote: string): string | null {
  const b = base.toUpperCase();
  const q = quote.toUpperCase().replace(/^USDT$/, 'USD').replace(/^USDC$/, 'USD');
  if (isFxPairCode(b)) return b;
  if (FX_CURRENCIES.has(b) && b !== 'USD' && (q === 'USD' || quote.toUpperCase() === 'USDT')) {
    return `${b}USD`;
  }
  if (b === 'USD' && FX_CURRENCIES.has(q) && q !== 'USD') {
    return `USD${q}`;
  }
  return null;
}

export function classifyTradFiCode(code: string): string | null {
  const u = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!u) return null;
  if (
    METAL_CODES.has(u) ||
    u === 'GOLD' ||
    u === 'SILVER' ||
    /^XAU[A-Z]{3}$/.test(u) ||
    /^XAG[A-Z]{3}$/.test(u)
  ) {
    return 'metal';
  }
  if (INDEX_CODES.has(u)) return 'index';
  if (COMMODITY_CODES.has(u)) return 'commodity';
  // Strict FX only: known pair (EURUSD) or single FX ccy (EUR) — never any 6-letter ticker
  if (isFxPairCode(u) || (FX_CURRENCIES.has(u) && u !== 'USD')) return 'forex';
  return null;
}

/**
 * Parse BingX displayName like "EURUSD-USDT", "GOLD(XAU)-USDT", "Nikkei 225-USDT".
 */
export function parseBingxDisplayName(displayName: string | null | undefined): {
  base: string;
  quote: string;
} | null {
  if (!displayName) return null;
  let raw = String(displayName).trim().toUpperCase();
  // Prefer metal code inside parentheses: GOLD(XAU) / SILVER(XAG)
  const paren = raw.match(/\(([A-Z0-9]{2,8})\)/);
  const parenCode = paren?.[1] ?? null;
  raw = raw.replace(/\([^)]*\)/g, '').replace(/\s+/g, '');

  let quote = 'USDT';
  for (const q of ['USDT', 'USDC', 'USD']) {
    if (raw.endsWith(`-${q}`) || raw.endsWith(q)) {
      quote = q === 'USD' ? 'USDT' : q;
      raw = raw.replace(new RegExp(`-?${q}$`), '');
      break;
    }
  }
  raw = raw.replace(/[^A-Z0-9]/g, '');
  if (!raw) return null;

  // Map verbose names
  const aliases: Record<string, string> = {
    GOLD: 'XAU',
    SILVER: 'XAG',
    PALLADIUM: 'XPD',
    PLATINUM: 'XPT',
    NICKEL: 'XNI',
    ZINC: 'XZN',
    LEAD: 'XPB',
    ALUMINIUM: 'XAL',
    ALUMINUM: 'XAL',
    COPPER: 'COPPER',
    NASDAQ100: 'NAS100',
    SP500: 'SPX500',
    DOWJONES: 'US30',
    RUSSELL2000: 'US2000',
    NIKKEI225: 'JPN225',
    NATURALGAS: 'NG',
    OILBRENT: 'XBR',
    OILWTI: 'XTI',
    USDOLLARINDEX: 'DXY',
    NIFTY50: 'NIFTY50',
    NIFTYBANK: 'NIFTYBANK',
    EUSTX50: 'EU50',
    KR200: 'KR200',
    GER40: 'GER40',
    UK100: 'UK100',
  };

  // Prefer metal/index code from parentheses when known
  let base = raw;
  if (parenCode) {
    const pc = parenCode.toUpperCase();
    if (
      METAL_CODES.has(pc) ||
      INDEX_CODES.has(pc) ||
      COMMODITY_CODES.has(pc) ||
      pc === 'DXY' ||
      pc === 'NG'
    ) {
      base = pc;
    }
  }
  if (aliases[base]) base = aliases[base];

  return { base, quote };
}

export type TradFiParseResult = {
  base: string;
  quote: string;
  assetClass: string;
  displayHint: string;
  /** True when this came from BingX NC* wrapper */
  tradFiWrapped: boolean;
};

/**
 * Normalize a futures contract identity for matching + classification.
 */
export function normalizeFuturesIdentity(params: {
  symbol: string;
  underlying?: string | null;
  quoteAsset?: string | null;
  displayName?: string | null;
  categories?: string[] | null;
}): TradFiParseResult {
  const symbol = String(params.symbol || '').toUpperCase();
  const categories = (params.categories ?? []).map((c) => String(c));
  const rawUnderlying = String(params.underlying || '').toUpperCase();
  const rawQuote = String(params.quoteAsset || 'USDT').toUpperCase();

  let base = rawUnderlying;
  let quote = rawQuote || 'USDT';
  let tradFiWrapped = false;
  let displayHint = rawUnderlying || symbol;

  // BingX opaque TradFi wrappers
  if (/^NC(FX|SK|CO|SI)/i.test(rawUnderlying) || /^NC(FX|SK|CO|SI)/i.test(symbol)) {
    tradFiWrapped = true;
    const parsed = parseBingxDisplayName(params.displayName);
    if (parsed) {
      base = parsed.base;
      quote = parsed.quote;
      displayHint = params.displayName?.split('-')[0]?.trim() || base;
    } else {
      // Fallback: strip NC** prefix noise poorly
      base = rawUnderlying.replace(/^NC(FX|SK|CO|SI)/, '').replace(/2USD$/, '');
    }
  }

  // Prefix-based class hint from BingX codes
  let prefixClass: string | null = null;
  if (/^NCFX/i.test(rawUnderlying) || /^NCFX/i.test(symbol)) prefixClass = 'forex';
  else if (/^NCSK/i.test(rawUnderlying) || /^NCSK/i.test(symbol)) prefixClass = 'stock';
  else if (/^NCSI/i.test(rawUnderlying) || /^NCSI/i.test(symbol)) prefixClass = 'index';
  else if (/^NCCO/i.test(rawUnderlying) || /^NCCO/i.test(symbol)) {
    prefixClass = classifyTradFiCode(base) === 'metal' ? 'metal' : 'commodity';
  }

  // Expand EUR/USDT → EURUSD for matching
  const fxPair = expandToFxPair(base, quote);
  if (fxPair) {
    base = fxPair;
    // Keep settlement quote as USDT for broker ledger, but match key uses pair
  }

  const codeClass = classifyTradFiCode(base);
  let assetClass =
    codeClass ??
    prefixClass ??
    (categories.includes('TradFi') || categories.includes('RWA')
      ? 'stock'
      : 'crypto');

  // Single FX currency left as EUR (not expanded) still forex
  if (!codeClass && FX_CURRENCIES.has(base) && base !== 'USD') {
    assetClass = 'forex';
  }

  return {
    base,
    quote: quote || 'USDT',
    assetClass,
    displayHint: displayHint || base,
    tradFiWrapped,
  };
}

/** Canonical futures key — FX pairs share USD quote dimension for matching. */
export function futuresCanonicalKey(base: string, quote: string): string {
  const fx = expandToFxPair(base, quote) ?? base.toUpperCase();
  if (isFxPairCode(fx) || FX_CURRENCIES.has(fx)) {
    return `fut:${fx}/USD`;
  }
  return `fut:${base.toUpperCase()}/${quote.toUpperCase()}`;
}
