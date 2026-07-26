import { getUserToken } from "@/lib/session";
import TradingTerminal from "@/components/TradingTerminal";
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
    return (await res.json()) as {
      id: number;
      role?: { name: string; slug: string } | null;
    };
  } catch {
    return null;
  }
}

export default async function DashboardPositionsPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login?next=/dashboard/positions");

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background px-3 py-3 lg:px-4">
      <h1 className="mb-2 shrink-0 text-lg font-semibold lg:hidden">Positions</h1>
      <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        <TradingTerminal
          profile={{ id: profile.id, role: profile.role }}
          compact
        />
      </div>
    </main>
  );
}
