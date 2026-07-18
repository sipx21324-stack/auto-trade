import { Suspense } from "react";
import {
  getWalletDeposits,
  getWalletState,
  type WalletDepositView,
  type WalletStateView,
} from "@/lib/dal";

function truncate(tx: string) {
  if (tx.length <= 16) return tx;
  return `${tx.slice(0, 10)}…${tx.slice(-6)}`;
}

function StateCard({ state }: { state: WalletStateView | null }) {
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
        <p className="text-xs uppercase tracking-wide text-zinc-500">
          Assigned addresses
        </p>
        <p className="mt-2 text-2xl font-bold text-zinc-50">
          {state?.addresses ?? "—"}
        </p>
      </div>
      <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
        <p className="text-xs uppercase tracking-wide text-zinc-500">
          Next HD index
        </p>
        <p className="mt-2 text-2xl font-bold text-zinc-50">
          {state?.nextIndex ?? "—"}
        </p>
      </div>
      <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
        <p className="text-xs uppercase tracking-wide text-zinc-500">
          Last scanned block
        </p>
        <p className="mt-2 text-2xl font-bold text-zinc-50">
          {state?.lastBlock ?? "—"}
        </p>
      </div>
    </section>
  );
}

function DepositsTable({ deposits }: { deposits: WalletDepositView[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/[.1]">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[.04] text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">Tx</th>
            <th className="px-4 py-3 font-medium">Address</th>
            <th className="px-4 py-3 font-medium">Account</th>
            <th className="px-4 py-3 font-medium">Amount (USDT)</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Detected</th>
          </tr>
        </thead>
        <tbody>
          {deposits.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                No on-chain deposits detected yet.
              </td>
            </tr>
          )}
          {deposits.map((d) => (
            <tr
              key={d.id}
              className="border-t border-white/[.06] text-zinc-200"
            >
              <td className="px-4 py-3 font-mono text-xs text-zinc-400">
                <a
                  href={`https://tronscan.org/#/transaction/${d.txId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-300 hover:underline"
                >
                  {truncate(d.txId)}
                </a>
              </td>
              <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                {truncate(d.address)}
              </td>
              <td className="px-4 py-3">#{d.accountId}</td>
              <td className="px-4 py-3 font-medium text-zinc-50">
                {Number(d.amount).toLocaleString()} USDT
              </td>
              <td className="px-4 py-3">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    d.status === "credited"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : d.status === "pending"
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-zinc-500/15 text-zinc-300"
                  }`}
                >
                  {d.status}
                </span>
              </td>
              <td className="px-4 py-3 text-zinc-400">
                {new Date(d.createdAt).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function WalletContent() {
  const [state, deposits] = await Promise.all([
    getWalletState(),
    getWalletDeposits(),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <StateCard state={state} />
      <div>
        <h2 className="mb-4 text-sm font-semibold text-zinc-200">
          On-chain USDT-TRC20 deposits
        </h2>
        <DepositsTable deposits={deposits} />
      </div>
    </div>
  );
}

export default function AdminWalletsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Deposit Wallets
        </h1>
        <p className="text-sm text-zinc-400">
          HD wallet (TRON) backing every real account. Each account gets a
          deterministic <code className="text-zinc-300">m/44&apos;/195&apos;/0&apos;/0/i</code>{" "}
          deposit address. Incoming USDT-TRC20 is watched and credited
          automatically.
        </p>
      </header>

      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <WalletContent />
      </Suspense>
    </main>
  );
}
