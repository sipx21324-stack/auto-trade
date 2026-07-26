import { getUserToken } from "@/lib/session";
import { redirect } from "next/navigation";
import TradingTerminal from "@/components/TradingTerminal";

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
    return (await res.json()) as {
      id: number;
      name: string;
      role?: { name: string; slug: string } | null;
    };
  } catch {
    return null;
  }
}

export default async function MiniPositionsPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login?next=/m/positions");

  return (
    <div className="px-3 py-4">
      <h1 className="mb-3 text-lg font-semibold">Positions</h1>
      <div className="overflow-hidden rounded-2xl ring-1 ring-white/10">
        <TradingTerminal profile={profile} compact />
      </div>
    </div>
  );
}
