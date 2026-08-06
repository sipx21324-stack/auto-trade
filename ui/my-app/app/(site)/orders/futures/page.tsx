import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import { isFuturesDeskAccount } from "@/lib/account-types";
import type { ProfileUser } from "@/lib/types";
import FuturesOrdersClient from "./FuturesOrdersClient";

export const metadata: Metadata = {
  title: "Futures Positions — CELORAX",
  description: "Open and closed futures positions.",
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

export default async function FuturesOrdersPage() {
  const user = await getProfile();
  if (!user) redirect("/login?next=/orders/futures");

  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === user.id && isFuturesDeskAccount(a.type),
  );

  return <FuturesOrdersClient accounts={accounts} />;
}
