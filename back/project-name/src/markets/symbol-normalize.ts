/**
 * Cross-exchange symbol normalization for broker market matching.
 *
 * Toobit spot:  BTCUSDT
 * BingX spot:   BTC-USDT
 * MEXC spot:    BTCUSDT
 * Toobit fut:   BTC-SWAP-USDT
 * BingX fut:    BTC-USDT
 * MEXC fut:     BTC_USDT
 *
 * Canonical spot key:  spot:BTC/USDT
 * Canonical fut key:   fut:BTC/USDT
 */

export type ExchangeVenue = 'toobit' | 'bingx' | 'mexc';
export type MarketKind = 'spot' | 'futures';
export type MatchStatus =
  | 'matched'
  | 'toobit_only'
  | 'bingx_only'
  | 'mexc_only';
export type PreferredVenue = ExchangeVenue | 'auto';

const QUOTES = [
  'USDT',
  'USDC',
  'USD',
  'BTC',
  'ETH',
  'BNB',
  'EUR',
  'GBP',
] as const;

export function stripLeveragePrefix(base: string): string {
  return String(base || '')
    .toUpperCase()
    // Longer prefixes first — otherwise 1000000X becomes 000X via /^1000/
    .replace(/^1000000/, '')
    .replace(/^1000/, '')
    .replace(/^1M/, '');
}

/** Parse raw exchange symbol into base/quote. */
export function parseExchangeSymbol(
  raw: string,
  kind: MarketKind,
): { base: string; quote: string } | null {
  let s = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\//g, '-')
    .replace(/_/g, '-');
  if (!s) return null;

  if (kind === 'futures') {
    s = s.replace(/-SWAP-/, '-').replace(/SWAP/, '');
  }

  if (s.includes('-')) {
    const parts = s.split('-').filter(Boolean);
    if (parts.length < 2) return null;
    const quote = parts[parts.length - 1];
    const base = parts.slice(0, -1).join('');
    if (!base || !quote) return null;
    return { base, quote };
  }

  for (const q of QUOTES) {
    if (s.endsWith(q) && s.length > q.length) {
      return { base: s.slice(0, -q.length), quote: q };
    }
  }
  return null;
}

export function canonicalKey(
  kind: MarketKind,
  base: string,
  quote: string,
): string {
  return `${kind === 'spot' ? 'spot' : 'fut'}:${base.toUpperCase()}/${quote.toUpperCase()}`;
}

/** Re-export futures matching key (FX pairs share /USD dimension). */
export { futuresCanonicalKey } from './tradfi-normalize';

export function resolveExecutionVenue(params: {
  preferred: PreferredVenue;
  hasToobit: boolean;
  hasBingx: boolean;
  hasMexc: boolean;
  defaultVenue?: ExchangeVenue;
}): ExchangeVenue | null {
  const fallback = params.defaultVenue ?? 'toobit';
  const available: ExchangeVenue[] = [];
  if (params.hasToobit) available.push('toobit');
  if (params.hasBingx) available.push('bingx');
  if (params.hasMexc) available.push('mexc');
  if (!available.length) return null;

  if (params.preferred !== 'auto') {
    if (available.includes(params.preferred)) return params.preferred;
  }

  if (available.includes(fallback)) return fallback;
  return available[0];
}

/** matched = listed on 2+ venues */
export function matchStatusOf(
  hasToobit: boolean,
  hasBingx: boolean,
  hasMexc = false,
): MatchStatus {
  const n = [hasToobit, hasBingx, hasMexc].filter(Boolean).length;
  if (n >= 2) return 'matched';
  if (hasToobit) return 'toobit_only';
  if (hasBingx) return 'bingx_only';
  return 'mexc_only';
}
