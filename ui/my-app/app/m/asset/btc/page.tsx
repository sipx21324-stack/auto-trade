import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import MiniAssetClient from "@/components/mini/MiniAssetClient";
import { redirect } from "next/navigation";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function getProfile() {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as { id: number; name: string; email: string };
  } catch {
    return null;
  }
}

export default async function MiniBtcAssetPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login?next=/m/asset/btc");
  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === profile.id,
  );
  return <MiniAssetClient profile={profile} accounts={accounts} />;
}
