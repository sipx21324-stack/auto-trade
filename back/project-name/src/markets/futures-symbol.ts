/**
 * Shared futures symbol helpers (Nest + Next).
 * Catalog is BingX-backed for TradFi (NCFX…) and often crypto (BTC-USDT).
 */

export function normalizeFuturesSymbol(raw?: string | null): string {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!s) return 'BTC-SWAP-USDT';

  const unified = s.replace(/_/g, '-').replace(/\//g, '-');

  if (/^NC(FX|SK|CO|SI)[A-Z0-9]*-SWAP-(USDT|USDC|USD)$/i.test(unified)) {
    return unified.replace(/-SWAP-(USDT|USDC|USD)$/i, '-$1');
  }

  if (unified.includes('-SWAP-')) return unified;

  if (/^NC(FX|SK|CO|SI)[A-Z0-9]*-(USDT|USDC|USD)$/i.test(unified)) {
    return unified;
  }

  if (/^[A-Z0-9]+-(USDT|USDC|USD)$/.test(unified)) {
    return unified;
  }

  const compact = unified.match(/^([A-Z0-9]+?)(USDT|USDC)$/);
  if (compact) {
    return `${compact[1]}-SWAP-${compact[2]}`;
  }

  if (/^[A-Z0-9]+$/.test(unified)) {
    return `${unified}-SWAP-USDT`;
  }

  return `${unified}-SWAP-USDT`;
}

export function isBingxFuturesSymbol(raw?: string | null): boolean {
  const s = normalizeFuturesSymbol(raw);
  if (/^NC(FX|SK|CO|SI)/i.test(s)) return true;
  if (s.includes('-SWAP-')) return false;
  return /^[A-Z0-9]+-(USDT|USDC|USD)$/.test(s);
}
