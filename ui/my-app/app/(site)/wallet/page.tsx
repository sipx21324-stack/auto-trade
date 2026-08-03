import type { Metadata } from "next";
import { resolveWalletAccount } from "@/lib/wallet-access";
import { fetchDepositStatus } from "./[accountId]/actions";
import WalletHomeClient from "./[accountId]/WalletHomeClient";

export const metadata: Metadata = {
  title: "Wallet — CELORAX",
  description: "CELORAX wallet — multi-asset balances, deposit and withdraw.",
};

export default async function WalletPage() {
  const account = await resolveWalletAccount();
  const initial = await fetchDepositStatus(account.id);

  return (
    <main className="min-h-full bg-[#09090b]">
      <WalletHomeClient
        accountId={account.id}
        accountLabel={account.label}
        initial={initial}
      />
    </main>
  );
}
