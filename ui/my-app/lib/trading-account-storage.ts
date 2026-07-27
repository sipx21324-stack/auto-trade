/** Persist last selected trading account per user (browser). */
const PREFIX = "trading_account_id:";

export function tradingAccountStorageKey(userId: number | string) {
  return `${PREFIX}${userId}`;
}

export function readStoredTradingAccountId(
  userId: number | string | null | undefined,
): number | null {
  if (userId == null || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(tradingAccountStorageKey(userId));
    if (!raw) return null;
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function writeStoredTradingAccountId(
  userId: number | string | null | undefined,
  accountId: number,
) {
  if (userId == null || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      tradingAccountStorageKey(userId),
      String(accountId),
    );
  } catch {
    /* ignore quota / private mode */
  }
}
