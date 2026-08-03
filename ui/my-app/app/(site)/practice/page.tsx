import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import PracticeBrokerDesk from "./practice-broker-client";
import type { ProfileUser } from "@/lib/types";

export const metadata: Metadata = {
  title: "Demo futures — CELORAX",
  description:
    "Practice USDT-M futures (BTC-SWAP) with chart, order book, and long/short — demo only.",
};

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

export default async function PracticePage({
  searchParams,
}: {
  searchParams?: Promise<{ symbol?: string }>;
}) {
  const user = await getProfile();
  if (!user) redirect("/login?next=/practice");

  const sp = searchParams ? await searchParams : {};
  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === user.id && a.type === "demo",
  );
  const symbol = sp.symbol ?? "BTC-SWAP-USDT";

  return (
    <main className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#09090b]">
      <Suspense
        fallback={<div className="h-full min-h-0 w-full bg-[#09090b]" />}
      >
        <PracticeBrokerDesk
          key={symbol}
          accounts={accounts}
          symbol={symbol}
        />
      </Suspense>
    </main>
  );
}
