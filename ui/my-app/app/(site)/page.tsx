import Link from "next/link";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import HealthStatus from "./health-status";
import ChartWithSignals from "@/components/ChartWithSignals";
import TradingSidebar from "@/components/TradingSidebar";
import SidebarOrderBook from "@/components/SidebarOrderBook";
import AIChatSidebar from "@/components/AIChatSidebar";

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
      <aside className="order-1 flex flex-col justify-between p-6 sm:order-2 sm:w-80 lg:w-96 overflow-y-auto">
        <div className="flex flex-col gap-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center bg-brand-500 text-white font-bold rounded-lg">
              A
            </div>
            <span className="text-base font-semibold tracking-tight text-foreground">
              Auto&nbsp;Trade
            </span>
          </div>
            {/* Profile / Auth */}
          <div className="rounded-2xl p-5 bg-surface shadow-sm">
            {user ? (
              <div className="flex flex-col gap-5">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center bg-brand-500 text-xl font-bold text-white rounded-2xl">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold text-foreground">
                      {user.name}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {user.email}
                    </p>
                  </div>
                </div>

                {user.role && (
                  <span className="w-fit bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-600 dark:text-brand-300">
                    {user.role.name}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="rounded-xl bg-surface-sunken p-4">
                  <p className="text-sm text-foreground/70">
                    You are not signed in.
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Sign in to track your automated strategies.
                  </p>
                </div>
                <div className="flex flex-col gap-2.5">
                  <Link
                    href="/login"
                    className="rounded-xl bg-brand-500 px-4 py-2.5 text-center text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="rounded-xl bg-surface-sunken px-4 py-2.5 text-center text-sm font-medium text-foreground transition-colors hover:bg-brand-500/5"
                  >
                    Create account
                  </Link>
                </div>
              </div>
            )}
          </div>
          
          {/* Trading: Account + Bet Panel + Leverage */}
          {user && (
            <div className="rounded-2xl p-5 bg-surface shadow-sm">
              <TradingSidebar accounts={accounts} userId={user ? `u:${user.id}` : null} />
            </div>
          )}

              {/* Order Book */}
          <div className="rounded-2xl mt-6 order-2 p-5 bg-surface shadow-sm">
              <SidebarOrderBook />
          </div>

      
        </div>

        <div className="mt-6 pt-4">
          <p className="text-xs text-muted">
            © {new Date().getFullYear()} Auto Trade
          </p>
        </div>
      </aside>
    </main>
  );
}
