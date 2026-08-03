import type { AccountType } from "./types";

/** Trading desk account kinds (extensible). */
export const DESK_ACCOUNT_TYPES = [
  "demo",
  "real",
  "prop",
  "autotrade",
  "copy",
] as const;

/** Legacy DB value — treat as prop. */
export function isPropAccount(type: string | null | undefined): boolean {
  return type === "prop" || type === "challenge";
}

export function isAutotradeAccount(type: string | null | undefined): boolean {
  return type === "autotrade";
}

export function isCopyAccount(type: string | null | undefined): boolean {
  return type === "copy";
}

/** Futures desk: real + simulated desks (demo / prop / autotrade / copy). */
export function isFuturesDeskAccount(type: string | null | undefined): boolean {
  return (
    type === "real" ||
    type === "demo" ||
    isPropAccount(type) ||
    isAutotradeAccount(type) ||
    isCopyAccount(type)
  );
}

export function normalizeAccountType(type: string | null | undefined): AccountType {
  if (type === "challenge") return "prop";
  if (
    type === "demo" ||
    type === "real" ||
    type === "prop" ||
    type === "autotrade" ||
    type === "copy"
  ) {
    return type;
  }
  return "demo";
}
