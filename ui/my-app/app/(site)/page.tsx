import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import ChartWithSignals from "@/components/ChartWithSignals";
import EnamadBadge from "@/components/EnamadBadge";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

type ProfileUser = {
  id: number;
  name: string;
  email: string;
  role?: { name: string; slug: string } | null;
};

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

export default async function Home() {
  const user = await getProfile();
  const accounts = user ? await getUserAccounts() : [];

  return (
    <main className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-background">
      <ChartWithSignals profile={user} accounts={accounts} />
      <EnamadBadge />
    </main>
  );
}
