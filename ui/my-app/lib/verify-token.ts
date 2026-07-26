import "server-only";
import jwt from "jsonwebtoken";
import { randomInt } from "crypto";

const SECRET = process.env.VERIFY_SECRET ?? process.env.NEXTAUTH_SECRET ?? "auto-trade-verify-secret-change-me";

/* ── Email-verification payload ─────────────────────────────── */
export interface VerifyPayload {
  purpose: "verify-email";
  name: string;
  email: string;
  password: string;
}

/* ── Password-reset payload ─────────────────────────────────── */
export interface ResetPayload {
  purpose: "reset-password";
  email: string;
}

type TokenPayload = VerifyPayload | ResetPayload;

export function createVerifyToken(payload: Omit<VerifyPayload, "purpose">): string {
  return jwt.sign({ ...payload, purpose: "verify-email" } satisfies VerifyPayload, SECRET, {
    expiresIn: "15m",
  });
}

export function createResetToken(email: string): string {
  return jwt.sign({ email, purpose: "reset-password" } satisfies ResetPayload, SECRET, {
    expiresIn: "15m",
  });
}

/** Generates a cryptographically strong 6-digit numeric code. */
export function generateSixDigitCode(): string {
  return String(randomInt(100000, 1000000));
}

/** Generic verify — returns the full payload or null if invalid/expired. */
function decodeToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, SECRET) as TokenPayload;
  } catch {
    return null;
  }
}

/** Returns the email-verification payload or null. */
export function verifyToken(token: string): VerifyPayload | null {
  const p = decodeToken(token);
  return p && p.purpose === "verify-email" ? p : null;
}

/** Returns the password-reset payload or null. */
export function verifyResetToken(token: string): ResetPayload | null {
  const p = decodeToken(token);
  return p && p.purpose === "reset-password" ? p : null;
}
