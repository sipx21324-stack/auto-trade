import { redirect } from "next/navigation";
import Link from "next/link";
import { verifyAdminSession } from "@/lib/dal";
import {
  getAccountDeposits,
  getAccountLedger,
  getAdminAccountById,
  getAdminAccountDepositStatus,
  getAdminSpotHoldings,
  getExchangeOps,
} from "@/lib/dal";
import { ToobitOpsPanel } from "./toobit-ops-panel";
import { AccountingPanel } from "./accounting-panel";
import { DepositsPanel } from "./deposits-panel";
import { WalletPanel } from "./wallet-panel";

export default async function WalletLogPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const { accountId: rawId } = await params;
  const accountId = Number(rawId);
  const [account, depositStatus, spotHoldings, deposits, ledger, exchangeOps] =
    await Promise.all([
      getAdminAccountById(accountId),
      getAdminAccountDepositStatus(accountId),
      getAdminSpotHoldings(accountId),
      getAccountDeposits(accountId),
      getAccountLedger(accountId),
      getExchangeOps(accountId),
    ]);

  const ownerLabel =
    account?.user?.email ??
    account?.user?.name ??
    (account ? `user #${account.userId}` : null);

  const toobitSentUsd = exchangeOps
    .filter(
      (o) =>
        o.venue === "toobit" &&
        o.op === "transfer_to_exchange" &&
        o.status !== "failed" &&
        o.status !== "cancelled",
    )
    .reduce((s, o) => s + (Number(o.amount) || 0), 0);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8">
        <Link
          href="/adminpanel/accounts"
          className="text-sm text-indigo-400 hover:underline"
        >
          &larr; Back to accounts
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50">
          Wallet — Account #{accountId}
          {account?.label ? (
            <span className="ml-2 text-lg font-medium text-zinc-400">
              {account.label}
            </span>
          ) : null}
        </h1>
        <p className="text-sm text-zinc-400">
          {ownerLabel ? `Owner: ${ownerLabel}. ` : null}
          Ledger is the trading total. On-chain and Toobit are separate pots.
        </p>
      </header>

      <WalletPanel
        account={account}
        depositStatus={depositStatus}
        spotHoldings={spotHoldings}
        toobitSentUsd={toobitSentUsd}
      />

      <ToobitOpsPanel accountId={accountId} />

      <AccountingPanel ledger={ledger} exchangeOps={exchangeOps} />

      <DepositsPanel deposits={deposits} />
    </main>
  );
}
