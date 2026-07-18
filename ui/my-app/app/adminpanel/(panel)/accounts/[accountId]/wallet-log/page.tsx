import { redirect } from "next/navigation";
import Link from "next/link";
import { verifyAdminSession } from "@/lib/dal";
import { getAccountDeposits, type WalletDepositView } from "@/lib/dal";

export default async function WalletLogPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const { accountId: rawId } = await params;
  const accountId = Number(rawId);
  const deposits = await getAccountDeposits(accountId);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8">
        <div className="flex items-center gap-3">
          <Link
            href="/adminpanel/accounts"
            className="text-sm text-indigo-400 hover:underline"
          >
            &larr; Back to accounts
          </Link>
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50">
          Wallet log — Account #{accountId}
        </h1>
        <p className="text-sm text-zinc-400">
          USDT-TRC20 deposit history for this account, detected by the on-chain watcher.
        </p>
      </header>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">TX Hash</th>
              <th className="px-4 py-3 font-medium">Amount (USDT)</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Block</th>
              <th className="px-4 py-3 font-medium">Detected at</th>
            </tr>
          </thead>
          <tbody>
            {deposits.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  No deposits detected yet for this account.
                </td>
              </tr>
            )}
            {deposits.map((d: WalletDepositView) => (
              <tr
                key={d.id}
                className="border-t border-white/[.06] text-zinc-200"
              >
                <td className="px-4 py-3">{d.id}</td>
                <td className="px-4 py-3 font-mono text-xs">
                  <a
                    href={`https://tronscan.org/#/transaction/${d.txId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-300 hover:underline"
                  >
                    {d.txId.slice(0, 16)}…
                  </a>
                </td>
                <td className="px-4 py-3 font-medium text-emerald-300">
                  {Number(d.amount).toLocaleString()} USDT
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={d.status} />
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {Number(d.blockNumber).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {new Date(d.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-yellow-500/15 text-yellow-300",
    credited: "bg-emerald-500/15 text-emerald-300",
    ignored: "bg-zinc-500/15 text-zinc-400",
  };
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status] ?? styles.pending}`}
    >
      {status}
    </span>
  );
}
