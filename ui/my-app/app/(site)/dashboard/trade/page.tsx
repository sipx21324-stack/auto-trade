import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardTradeTitle from "@/components/dashboard/DashboardTradeTitle";
import { redirect } from "next/navigation";
import type { ProfileUser } from "@/lib/types";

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

export default async function DashboardTradePage() {
  const user = await getProfile();
  if (!user) redirect("/login?next=/dashboard/trade");
  const accounts = (await getUserAccounts()).filter((a) => a.userId === user.id);

  return (
    <main className="flex h-full min-h-0 flex-col overflow-y-auto scroll-thin bg-background px-3 py-3">
      <DashboardTradeTitle />
      <div className="rounded-2xl border border-border-subtle bg-surface p-3">
        <DashboardSidebar user={user} accounts={accounts} embedded />
      </div>
    </main>
  );
}
