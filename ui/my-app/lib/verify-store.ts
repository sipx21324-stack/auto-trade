import "server-only";

/**
 * Maps a short-lived 6-digit verification code to its JWT verify token.
 *
 * This lets users confirm their email either by clicking the link (which
 * carries the full JWT) OR by typing the 6-digit code on the register page.
 * Both paths resolve to the same token and therefore the same registration.
 *
 * NOTE: in-memory + per server process. For multi-instance / serverless
 * production, swap this for Redis or a database table.
 */
const TTL_MS = 15 * 60 * 1000;

const store = new Map<string, { token: string; expires: number }>();

export function storeCode(code: string, token: string): void {
  store.set(code, { token, expires: Date.now() + TTL_MS });
}

/** Returns the JWT for a valid (unexpired) code, then consumes it. */
export function consumeCode(code: string): string | null {
  const entry = store.get(code);
  if (!entry) return null;
  store.delete(code);
  if (Date.now() > entry.expires) return null;
  return entry.token;
}