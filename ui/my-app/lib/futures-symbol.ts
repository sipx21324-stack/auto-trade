/**
 * Normalize futures tickers for the desk.
 *
 * Catalog is BingX-backed for TradFi (NCFXEUR2USD-USDT) and often crypto (BTC-USDT).
 * Toobit native perps use BTC-SWAP-USDT. Do NOT inject -SWAP- into BingX symbols.
 */
export function normalizeFuturesSymbol(raw?: string | null): string {
  const s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!s) return "BTC-SWAP-USDT";

  const unified = s.replace(/_/g, "-").replace(/\//g, "-");

  // Mistaken SWAP injection on BingX TradFi wrappers → restore BingX form
  if (/^NC(FX|SK|CO|SI)[A-Z0-9]*-SWAP-(USDT|USDC|USD)$/i.test(unified)) {
    return unified.replace(/-SWAP-(USDT|USDC|USD)$/i, "-$1");
  }

  // Already Toobit USDT-M
  if (unified.includes("-SWAP-")) return unified;

  // BingX TradFi wrappers (forex/stock/index/commodity)
  if (/^NC(FX|SK|CO|SI)[A-Z0-9]*-(USDT|USDC|USD)$/i.test(unified)) {
    return unified;
  }

  // Hyphenated venue form (BingX perps): BTC-USDT — keep (do not add SWAP)
  if (/^[A-Z0-9]+-(USDT|USDC|USD)$/.test(unified)) {
    return unified;
  }

  // Compact Toobit-style short links: BTCUSDT → BTC-SWAP-USDT
  const compact = unified.match(/^([A-Z0-9]+?)(USDT|USDC)$/);
  if (compact) {
    return `${compact[1]}-SWAP-${compact[2]}`;
  }

  // Bare base: BTC → BTC-SWAP-USDT
  if (/^[A-Z0-9]+$/.test(unified)) {
    return `${unified}-SWAP-USDT`;
  }

  return `${unified}-SWAP-USDT`;
}

/** True when quote APIs should hit BingX (catalog TradFi / BingX perps). */
export function isBingxFuturesSymbol(raw?: string | null): boolean {
  const s = normalizeFuturesSymbol(raw);
  if (/^NC(FX|SK|CO|SI)/i.test(s)) return true;
  if (s.includes("-SWAP-")) return false;
  return /^[A-Z0-9]+-(USDT|USDC|USD)$/.test(s);
}
