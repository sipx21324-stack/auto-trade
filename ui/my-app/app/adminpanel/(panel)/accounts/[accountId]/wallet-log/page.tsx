import { redirect } from "next/navigation";
import Link from "next/link";
import { verifyAdminSession } from "@/lib/dal";
import {
  getAccountDeposits,
  getAccountLedger,
  getExchangeOps,
  type WalletDepositView,
} from "@/lib/dal";
import {
  DEPOSIT_NETWORKS,
  EXPLORER_ADDRESS_URL,
  EXPLORER_TX_URL,
  NETWORK_CODE,
  NETWORK_STYLES,
  formatUsdt,
  isDepositNetwork,
  truncateAddress,
  type DepositNetwork,
} from "@/lib/networks";
import { ToobitOpsPanel } from "./toobit-ops-panel";
import { AccountingPanel } from "./accounting-panel";

function NetworkBadge({ network }: { network: DepositNetwork }) {
  const styles = NETWORK_STYLES[network];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles.badge}`}
    >
      {NETWORK_CODE[network]}
    </span>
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

function resolveNetwork(d: WalletDepositView): DepositNetwork {
  if (d.network && isDepositNetwork(d.network)) return d.network;
  // Legacy rows without network were TRC20
  return "trc20";
}

export default async function WalletLogPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const { accountId: rawId } = await params;
  const accountId = Number(rawId);
  const [deposits, ledger, exchangeOps] = await Promise.all([
    getAccountDeposits(accountId),
    getAccountLedger(accountId),
    getExchangeOps(accountId),
  ]);

  const byNetwork = DEPOSIT_NETWORKS.map((network) => ({
    network,
    items: deposits.filter((d) => resolveNetwork(d) === network),
  }));
  const totals = Object.fromEntries(
    byNetwork.map(({ network, items }) => [
      network,
      items
        .filter((d) => d.status === "credited")
        .reduce((s, d) => s + Number(d.amount), 0),
    ]),
  ) as Record<DepositNetwork, number>;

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
          On-chain USDT deposits across TRC20, BEP20, and ERC20 — detected by
          the watchers.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {DEPOSIT_NETWORKS.map((network) => (
            <div
              key={network}
              className={`rounded-lg border px-3.5 py-3 ${NETWORK_STYLES[network].soft}`}
            >
              <div className="mb-1 flex items-center justify-between">
                <NetworkBadge network={network} />
                <span className="text-[11px] text-zinc-500">
                  {byNetwork.find((x) => x.network === network)?.items.length ??
                    0}{" "}
                  tx
                </span>
              </div>
              <p className="text-sm font-semibold text-emerald-300">
                {formatUsdt(totals[network] ?? 0)}
              </p>
              <p className="text-[11px] text-zinc-500">credited total</p>
            </div>
          ))}
        </div>
      </header>

      <ToobitOpsPanel accountId={accountId} />

      <AccountingPanel ledger={ledger} exchangeOps={exchangeOps} />

      <h2 className="mb-3 text-sm font-semibold text-zinc-300">
        On-chain deposits
      </h2>
      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Network</th>
              <th className="px-4 py-3 font-medium">TX Hash</th>
              <th className="px-4 py-3 font-medium">Address</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Block</th>
              <th className="px-4 py-3 font-medium">Detected at</th>
            </tr>
          </thead>
          <tbody>
            {deposits.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-zinc-500"
                >
                  No deposits detected yet for this account.
                </td>
              </tr>
            )}
            {deposits.map((d: WalletDepositView) => {
              const network = resolveNetwork(d);
              return (
                <tr
                  key={d.id}
                  className="border-t border-white/[.06] text-zinc-200"
                >
                  <td className="px-4 py-3">{d.id}</td>
                  <td className="px-4 py-3">
                    <NetworkBadge network={network} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <a
                      href={EXPLORER_TX_URL[network](d.txId)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-300 hover:underline"
                      title={d.txId}
                    >
                      {d.txId.slice(0, 16)}…
                    </a>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <a
                      href={EXPLORER_ADDRESS_URL[network](d.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-zinc-300 hover:text-indigo-300 hover:underline"
                      title={d.address}
                    >
                      {truncateAddress(d.address)}
                    </a>
                  </td>
                  <td className="px-4 py-3 font-medium text-emerald-300">
                    {formatUsdt(d.amount)}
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
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
