import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { verifyAdminSession, getAdminAccounts } from "@/lib/dal";
import { getRealAccountsWithWallet, type RealAccountWalletView } from "@/lib/dal";
import type { Account } from "@/lib/types";
import { CreateAccountForm, DeleteButton } from "./account-form";

function truncateAddress(addr: string | null) {
  if (!addr) return "—";
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 10)}…${addr.slice(-6)}`;
}

async function AccountsTable() {
  // Real accounts with on-chain TRC20 address + balance.
  const realWallets = await getRealAccountsWithWallet();
  // Everything else (incl. demo) from the regular endpoint.
  const all = await getAdminAccounts();
  const realIds = new Set(realWallets.map((w) => w.account.id));
  const demoAccounts = all.filter((a: Account) => a.type !== "real");

  return (
    <div className="overflow-hidden rounded-xl border border-white/[.1]">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[.04] text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">ID</th>
            <th className="px-4 py-3 font-medium">Label</th>
            <th className="px-4 py-3 font-medium">Type</th>
            <th className="px-4 py-3 font-medium">Balance</th>
            <th className="px-4 py-3 font-medium">On-chain USDT</th>
            <th className="px-4 py-3 font-medium">TRC20 Address</th>
            <th className="px-4 py-3 font-medium">Owner</th>
            <th className="px-4 py-3 font-medium">Owner Email</th>
            <th className="px-4 py-3 font-medium">Active</th>
            <th className="px-4 py-3 font-medium" />
          </tr>
        </thead>
        <tbody>
          {realWallets.length === 0 && demoAccounts.length === 0 && (
            <tr>
              <td colSpan={10} className="px-4 py-8 text-center text-zinc-500">
                No accounts found.
              </td>
            </tr>
          )}

          {/* Real accounts: address + on-chain balance from wallet infra */}
          {realWallets.map((w: RealAccountWalletView) => {
            const a = w.account;
            return (
              <tr
                key={a.id}
                className="border-t border-white/[.06] text-zinc-200"
              >
                <td className="px-4 py-3">{a.id}</td>
                <td className="px-4 py-3 font-medium text-zinc-50">
                  {a.label}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300">
                    Real
                  </span>
                </td>
                <td className="px-4 py-3">
                  {Number(a.balance).toLocaleString()} {a.currency}
                </td>
                <td className="px-4 py-3 font-medium text-emerald-300">
                  {w.onChainUsdt != null
                    ? `${Number(w.onChainUsdt).toLocaleString()} USDT`
                    : "—"}
                  {w.onChainTrx != null && w.onChainTrx > 0 && (
                    <span className="ml-1 text-xs text-zinc-500">
                      ({Number(w.onChainTrx).toLocaleString()} TRX)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                  <a
                    href={`https://tronscan.org/#/address/${w.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-300 hover:underline"
                  >
                    {truncateAddress(w.address)}
                  </a>
                </td>
                <td className="px-4 py-3">
                  <a
                    href={`/adminpanel/users`}
                    className="text-indigo-300 hover:underline"
                  >
                    #{a.userId}
                  </a>
                </td>
                <td className="px-4 py-3 text-zinc-300">
                  {a.user?.email ?? <span className="text-zinc-600">—</span>}
                </td>
                <td className="px-4 py-3">
                  {a.isActive ? (
                    <span className="text-emerald-400">●</span>
                  ) : (
                    <span className="text-zinc-600">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      href={`/adminpanel/accounts/${a.id}/wallet-log`}
                      className="rounded bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300 transition-colors hover:bg-indigo-500/25"
                    >
                      Log
                    </Link>
                    <DeleteButton id={a.id} />
                  </div>
                </td>
              </tr>
            );
          })}

          {/* Demo accounts: off-chain only */}
          {demoAccounts.map((a: Account) => (
            <tr
              key={a.id}
              className="border-t border-white/[.06] text-zinc-200"
            >
              <td className="px-4 py-3">{a.id}</td>
              <td className="px-4 py-3 font-medium text-zinc-50">
                {a.label}
              </td>
              <td className="px-4 py-3">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  Demo
                </span>
              </td>
              <td className="px-4 py-3">
                {Number(a.balance).toLocaleString()} {a.currency}
              </td>
              <td className="px-4 py-3 text-zinc-600">—</td>
              <td className="px-4 py-3 text-zinc-600">—</td>
              <td className="px-4 py-3">
                <a
                  href={`/adminpanel/users`}
                  className="text-indigo-300 hover:underline"
                >
                  #{a.userId}
                </a>
              </td>
              <td className="px-4 py-3 text-zinc-300">
                {a.user?.email ?? <span className="text-zinc-600">—</span>}
              </td>
              <td className="px-4 py-3">
                {a.isActive ? (
                  <span className="text-emerald-400">●</span>
                ) : (
                  <span className="text-zinc-600">—</span>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                <DeleteButton id={a.id} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminAccountsPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Accounts
        </h1>
        <p className="text-sm text-zinc-400">
          Trading accounts (demo &amp; real) created by users. Real accounts
          are backed by a deterministic TRON (TRC20) deposit address; their
          balance is reconciled against the on-chain USDT amount.
        </p>
      </header>

      <section className="mb-10 rounded-xl border border-white/[.1] bg-white/[.03] p-5">
        <h2 className="mb-4 text-sm font-semibold text-zinc-200">
          Create account
        </h2>
        <CreateAccountForm />
      </section>

      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AccountsTable />
      </Suspense>
    </main>
  );
}
