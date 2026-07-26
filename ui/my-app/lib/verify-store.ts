import "server-only";
import { getRedis } from "@/lib/redis";

/**
 * Redis-backed verification codes (shared across Next instances).
 *
 * Keys:
 *   auth:verify:code:{code}  → { token, email }
 *   auth:verify:email:{email} → { code, token, name, lastSentAt }
 */
const TTL_SEC = 15 * 60;
const RESEND_COOLDOWN_SEC = 60;

export type VerifySession = {
  code: string;
  token: string;
  name: string;
  lastSentAt: number;
};

function codeKey(code: string) {
  return `auth:verify:code:${code}`;
}
function emailKey(email: string) {
  return `auth:verify:email:${email.toLowerCase()}`;
}

export async function storeVerification(
  email: string,
  name: string,
  code: string,
  token: string,
): Promise<void> {
  const redis = getRedis();
  const normalized = email.toLowerCase();
  const now = Date.now();

  const prevRaw = await redis.get(emailKey(normalized));
  if (prevRaw) {
    try {
      const prev = JSON.parse(prevRaw) as VerifySession;
      if (prev.code) await redis.del(codeKey(prev.code));
    } catch {
      /* ignore corrupt */
    }
  }

  const session: VerifySession = { code, token, name, lastSentAt: now };
  const pipe = redis.pipeline();
  pipe.set(codeKey(code), JSON.stringify({ token, email: normalized }), "EX", TTL_SEC);
  pipe.set(emailKey(normalized), JSON.stringify(session), "EX", TTL_SEC);
  await pipe.exec();
}

/** Returns JWT for a valid code, then consumes code + email session. */
export async function consumeCode(code: string): Promise<string | null> {
  const redis = getRedis();
  const raw = await redis.get(codeKey(code));
  if (!raw) return null;

  let token: string;
  let email: string;
  try {
    const parsed = JSON.parse(raw) as { token: string; email: string };
    token = parsed.token;
    email = parsed.email;
  } catch {
    await redis.del(codeKey(code));
    return null;
  }

  const pipe = redis.pipeline();
  pipe.del(codeKey(code));
  if (email) pipe.del(emailKey(email));
  await pipe.exec();
  return token;
}

export async function getSessionByEmail(
  email: string,
): Promise<VerifySession | null> {
  const raw = await getRedis().get(emailKey(email));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as VerifySession;
  } catch {
    return null;
  }
}

/** Seconds until resend is allowed (0 = allowed now). */
export async function resendCooldownRemaining(email: string): Promise<number> {
  const session = await getSessionByEmail(email);
  if (!session) return 0;
  const elapsed = Math.floor((Date.now() - session.lastSentAt) / 1000);
  return Math.max(0, RESEND_COOLDOWN_SEC - elapsed);
}

export { RESEND_COOLDOWN_SEC, TTL_SEC };
