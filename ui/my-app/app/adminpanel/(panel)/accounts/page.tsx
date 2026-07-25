import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { verifyAdminSession, getAdminAccounts } from "@/lib/dal";
import {
  getRealAccountsWithWallet,
  type RealAccountWalletView,
} from "@/lib/dal";
import type { Account } from "@/lib/types";
import {
  DEPOSIT_NETWORKS,
  EXPLORER_ADDRESS_URL,
  NETWORK_CHAIN,
  NETWORK_CODE,
  NETWORK_STYLES,
  formatUsdt,
  truncateAddress,
  type DepositNetwork,
} from "@/lib/networks";
import { CreateAccountForm, DeleteButton } from "./account-form";

function resolveNetworkMap(
  w: RealAccountWalletView,
): Partial<Record<DepositNetwork, number>> {
  if (w.onChainUsdtByNetwork) return w.onChainUsdtByNetwork;
  if (w.onChainUsdt && typeof w.onChainUsdt === "object") {
    return w.onChainUsdt;
  }
  // Legacy single TRC20 number
  if (typeof w.onChainUsdt === "number") {
    return { trc20: w.onChainUsdt };
  }
  return {};
}

function resolveAddresses(
  w: RealAccountWalletView,
): Partial<Record<DepositNetwork, string>> {
  if (w.addresses && Object.keys(w.addresses).length > 0) return w.addresses;
  if (w.address) return { trc20: w.address };
  return {};
}

function NetworkWalletCard({
  network,
  address,
  usdt,
  trx,
}: {
  network: DepositNetwork;
  address?: string;
  usdt?: number;
  trx?: number | null;
}) {
  const styles = NETWORK_STYLES[network];
  return (
    <div
      className={`rounded-lg border px-3.5 py-3 ${styles.soft}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${styles.badge}`}
        >
          {NETWORK_CODE[network]}
        </span>
        <span className="text-[11px] text-zinc-500">{NETWORK_CHAIN[network]}</span>
      </div>

      <p className="text-sm font-semibold text-emerald-300">
        {formatUsdt(usdt)}
      </p>
      {network === "trc20" && trx != null && trx > 0 && (
        <p className="mt-0.5 text-[11px] text-zinc-500">
          {Number(trx).toLocaleString()} TRX
        </p>
      )}

      <div className="mt-2.5">
        {address ? (
          <a
            href={EXPLORER_ADDRESS_URL[network](address)}
            target="_blank"
            rel="noreferrer"
            className="block break-all font-mono text-[11px] leading-relaxed text-indigo-300 hover:underline"
            title={address}
          >
            {truncateAddress(address)}
          </a>
        ) : (
          <span className="text-[11px] text-zinc-600">No address yet</span>
        )}
      </div>
    </div>
  );
}

function RealAccountCard({ w }: { w: RealAccountWalletView }) {
  const a = w.account;
  const addresses = resolveAddresses(w);
  const balances = resolveNetworkMap(w);
  const totalOnChain = DEPOSIT_NETWORKS.reduce(
    (sum, n) => sum + Number(balances[n] ?? 0),
    0,
  );

  return (
    <article className="overflow-hidden rounded-xl border border-white/[.1] bg-white/[.02]">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[.06] px-5 py-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-zinc-50">
              {a.label}
            </h3>
            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300">
              Real
            </span>
            <span className="text-xs text-zinc-500">#{a.id}</span>
            {a.isActive ? (
              <span className="text-xs text-emerald-400">● Active</span>
            ) : (
              <span className="text-xs text-zinc-600">Inactive</span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Ledger{" "}
            <span className="font-medium text-zinc-200">
              {Number(a.balance).toLocaleString()} {a.currency}
            </span>
            <span className="mx-2 text-zinc-700">·</span>
            On-chain total{" "}
            <span className="font-medium text-emerald-300">
              {formatUsdt(totalOnChain)}
            </span>
          </p>
          <p className="text-xs text-zinc-500">
            Owner{" "}
            <Link
              href="/adminpanel/users"
              className="text-indigo-300 hover:underline"
            >
              #{a.userId}
            </Link>
            {a.user?.email ? (
              <>
                {" "}
                · <span className="text-zinc-300">{a.user.email}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`/adminpanel/accounts/${a.id}/wallet-log`}
            className="rounded-lg bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 transition-colors hover:bg-indigo-500/25"
          >
            Wallet log
          </Link>
          <DeleteButton id={a.id} />
        </div>
      </header>

      <div className="grid gap-3 p-4 sm:grid-cols-3">
        {DEPOSIT_NETWORKS.map((network) => (
          <NetworkWalletCard
            key={network}
            network={network}
            address={addresses[network]}
            usdt={balances[network]}
            trx={network === "trc20" ? w.onChainTrx : null}
          />
        ))}
      </div>
    </article>
  );
}

async function AccountsTable() {
  const realWallets = await getRealAccountsWithWallet();
  const all = await getAdminAccounts();
  const demoAccounts = all.filter((a: Account) => a.type !== "real");

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">
              Real accounts
            </h2>
            <p className="text-xs text-zinc-500">
              Deposit wallets by network — TRC20, BEP20, and ERC20.
            </p>
          </div>
          <span className="text-xs text-zinc-500">
            {realWallets.length} account{realWallets.length === 1 ? "" : "s"}
          </span>
        </div>

        {realWallets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[.1] px-4 py-10 text-center text-sm text-zinc-500">
            No real accounts found.
          </div>
        ) : (
          <div className="space-y-4">
            {realWallets.map((w) => (
              <RealAccountCard key={w.account.id} w={w} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-200">Demo accounts</h2>
          <p className="text-xs text-zinc-500">
            Off-chain only — no deposit addresses.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/[.1]">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[.04] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Label</th>
                <th className="px-4 py-3 font-medium">Balance</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Active</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {demoAccounts.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No demo accounts found.
                  </td>
                </tr>
              ) : (
                demoAccounts.map((a: Account) => (
                  <tr
                    key={a.id}
                    className="border-t border-white/[.06] text-zinc-200"
                  >
                    <td className="px-4 py-3">{a.id}</td>
                    <td className="px-4 py-3 font-medium text-zinc-50">
                      {a.label}
                    </td>
                    <td className="px-4 py-3">
                      {Number(a.balance).toLocaleString()} {a.currency}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href="/adminpanel/users"
                        className="text-indigo-300 hover:underline"
                      >
                        #{a.userId}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {a.user?.email ?? (
                        <span className="text-zinc-600">—</span>
                      )}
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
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
          Trading accounts (demo &amp; real). Real accounts have separate USDT
          deposit wallets on TRC20, BEP20, and ERC20 — balances below are read
          on-chain per network.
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
