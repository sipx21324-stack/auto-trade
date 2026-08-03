import type { Metadata } from "next";
import { resolveWalletAccount } from "@/lib/wallet-access";
import WalletLogClient from "../[accountId]/log/wallet-log-client";

export const metadata: Metadata = {
  title: "Account log — CELORAX",
  description: "Trading account ledger history on CELORAX wallet.",
};

export default async function WalletLogPage() {
  const account = await resolveWalletAccount();

  return (
    <main className="min-h-full bg-[#09090b]">
      <WalletLogClient accountId={account.id} />
    </main>
  );
}
