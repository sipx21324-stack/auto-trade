import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { isFuturesDeskAccount } from "@/lib/account-types";
import { getUserAccounts } from "@/lib/accounts";
import { normalizeSpotSymbol } from "@/lib/spot-symbol";
import type { ProfileUser } from "@/lib/types";
import SpotDeskClient from "./spot-desk-client";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function getProfile(): Promise<ProfileUser | null> {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as ProfileUser;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ symbol?: string }>;
}): Promise<Metadata> {
  const { symbol: raw } = await params;
  const symbol = normalizeSpotSymbol(raw);
  const base = symbol.replace(/USDT$/i, "") || "BTC";
  return {
    title: `${base}/USDT Spot — CELORAX`,
    description: `Spot trading desk for ${base}/USDT — chart, order book, buy & sell (no leverage).`,
  };
}

export default async function SpotSymbolPage({
  params,
  searchParams,
}: {
  params: Promise<{ symbol?: string }>;
  searchParams: Promise<{ accountId?: string }>;
}) {
  const user = await getProfile();
  const { symbol: raw } = await params;
  const symbol = normalizeSpotSymbol(raw);
  const sp = await searchParams;
  const accountIdRaw = Number(sp.accountId);
  const initialAccountId =
    Number.isFinite(accountIdRaw) && accountIdRaw > 0 ? accountIdRaw : null;

  if (!user) {
    const next =
      initialAccountId != null
        ? `/spot/${encodeURIComponent(symbol)}?accountId=${initialAccountId}`
        : `/spot/${encodeURIComponent(symbol)}`;
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === user.id && isFuturesDeskAccount(a.type),
  );

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#09090b]">
      <SpotDeskClient
        key={symbol}
        accounts={accounts}
        initialSymbol={symbol}
        initialAccountId={initialAccountId}
      />
    </main>
  );
}
