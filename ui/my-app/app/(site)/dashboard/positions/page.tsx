import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import PositionsDesk from "@/components/dashboard/PositionsDesk";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";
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
  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === profile.id,
  );

  return (
    <MobileAppScaffold
      titleKey="dashNav.positions"
      loggedIn
      scroll={false}
      padded
    >
      <PositionsDesk profile={profile} accounts={accounts} />
    </MobileAppScaffold>
  );
}
