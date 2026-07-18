import { redirect } from "next/navigation";
import { verifyAdminSession, getAdminPositions } from "@/lib/dal";
import type { Position } from "@/lib/types";

export default async function AdminTradesPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const positions = await getAdminPositions();
  const open = positions.filter((p) => p.status === "open");

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Open Trades
        </h1>
        <p className="text-sm text-zinc-400">
          All open positions across every user ({open.length} open of{" "}
          {positions.length} total).
        </p>
      </header>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Side</th>
              <th className="px-4 py-3 font-medium">Size</th>
              <th className="px-4 py-3 font-medium">Entry</th>
              <th className="px-4 py-3 font-medium">SL / TP</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {positions.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                  No positions found.
                </td>
              </tr>
            )}
            {positions.map((p: Position) => (
              <tr
                key={p.id}
                className="border-t border-white/[.06] text-zinc-200"
              >
                <td className="px-4 py-3">{p.id}</td>
                <td className="px-4 py-3">
                  <a
                    href="/adminpanel/users"
                    className="text-indigo-300 hover:underline"
                  >
                    #{p.userId}
                  </a>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      p.side === "long"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {p.side.toUpperCase()} {p.leverage}x
                  </span>
                </td>
                <td className="px-4 py-3 font-medium text-zinc-50">
                  {Number(p.quantity)} {p.symbol.split("/")[0]}
                </td>
                <td className="px-4 py-3">
                  ${Number(p.entryPrice).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-xs text-zinc-400">
                  SL: {p.stopLoss ? `$${p.stopLoss}` : "—"}
                  <br />
                  TP: {p.takeProfit ? `$${p.takeProfit}` : "—"}
                </td>
                <td className="px-4 py-3">
                  {p.status === "open" ? (
                    <span className="text-emerald-400">● Open</span>
                  ) : (
                    <span className="text-zinc-500">
                      Closed · PnL {p.realizedPnl != null ? `$${p.realizedPnl}` : "—"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
