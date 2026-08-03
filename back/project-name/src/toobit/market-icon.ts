/**
 * Resolve a best-effort icon URL for a Toobit underlying.
 * Crypto uses SpotHQ cryptocurrency-icons CDN; others null (UI initials).
 */
export function resolveMarketIconUrl(
  underlying: string,
  assetClass: string,
): string | null {
  const raw = String(underlying || '')
    .trim()
    .toUpperCase()
    .replace(/[-_/].*$/, '');
  if (!raw) return null;

  if (assetClass === 'crypto' || assetClass === 'other') {
    const base = raw
      .replace(/USDT$/i, '')
      .replace(/USD$/i, '')
      .toLowerCase();
    // Common aliases
    const alias: Record<string, string> = {
      xbt: 'btc',
      wbtc: 'btc',
      doge: 'doge',
      shib: 'shib',
    };
    const id = alias[base] ?? base;
    if (!/^[a-z0-9]{2,16}$/.test(id)) return null;
    return `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${id}.png`;
  }

  return null;
}
