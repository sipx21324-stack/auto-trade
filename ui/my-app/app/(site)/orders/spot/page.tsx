import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import type { ProfileUser } from "@/lib/types";
import SpotOrdersClient from "./SpotOrdersClient";

export const metadata: Metadata = {
  title: "Spot Positions — CELORAX",
  description: "Spot holdings and balances.",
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

export default async function SpotOrdersPage() {
  const user = await getProfile();
  if (!user) redirect("/login?next=/orders/spot");

  const accounts = (await getUserAccounts()).filter((a) => a.userId === user.id);

  return <SpotOrdersClient accounts={accounts} />;
}
