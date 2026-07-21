import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import HealthStatus from "./health-status";
import ChartWithSignals from "@/components/ChartWithSignals";
import AIChatSidebar from "@/components/AIChatSidebar";
import DashboardSidebar from "@/components/DashboardSidebar";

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
    <main className="flex h-full min-h-0 flex-1 flex-col-reverse overflow-hidden 
    sm:flex-row bg-background">
      {/* Chart area */}
      <section className="relative  flex min-h-0 flex-1 flex-col overflow-hidden sm:order-1">
        <header className="relative z-10 flex items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold tracking-tight text-foreground">
              BTC / USDT
            </span>
            <span className="inline-flex items-center gap-1.5 bg-brand-500/10 px-2.5 py-0.5 text-xs font-medium text-brand-600">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Live · LBank
            </span>
          </div>
          <HealthStatus />
        </header>

        <div className="relative z-10 h-full min-h-0 flex-1 overflow-hidden p-6 pt-0">
          <ChartWithSignals profile={user} />
        </div>

        <footer className="absolute bottom-3 right-4 z-10 text-xs text-muted">
          Powered by TradingView · Auto Trade
        </footer>
      </section>

      {/* AI Chat sidebar */}
      <AIChatSidebar />

      {/* Right sidebar */}
      <DashboardSidebar user={user} accounts={accounts} />
    </main>
  );
}
