import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import DashboardShell from "@/components/dashboard/DashboardShell";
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

export default async function DashboardPage() {
  const user = await getProfile();
  const accounts = user
    ? (await getUserAccounts()).filter((a) => a.userId === user.id)
    : [];

  return <DashboardShell profile={user} accounts={accounts} />;
}
