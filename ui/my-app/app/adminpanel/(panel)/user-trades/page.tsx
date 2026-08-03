import { redirect } from "next/navigation";
import {
  getAdminAccounts,
  getAdminAllSpotHoldings,
  getAdminPositions,
  getAdminSpotTrades,
  verifyAdminSession,
} from "@/lib/dal";
import UserTradesClient from "./user-trades-client";

export default async function AdminUserTradesPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const [positions, accounts, holdings, spotTrades] = await Promise.all([
    getAdminPositions(),
    getAdminAccounts(),
    getAdminAllSpotHoldings(),
    getAdminSpotTrades(1000),
  ]);

  return (
    <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          User trades
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Full management report — futures PnL at full decimal precision, spot
          holdings and fills across all users.
        </p>
      </header>

      <UserTradesClient
        positions={positions}
        accounts={accounts}
        holdings={holdings}
        spotTrades={spotTrades}
      />
    </main>
  );
}
