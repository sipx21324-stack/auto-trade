import type { Metadata } from "next";
import { resolveWalletAccount } from "@/lib/wallet-access";
import { fetchDepositStatus } from "../[accountId]/actions";
import ChargeCryptoClient from "../[accountId]/charge-crypto/charge-crypto-client";

export const metadata: Metadata = {
  title: "شارژ رمزارز — CELORAX",
  description: "Deposit crypto via supported networks",
};

export default async function ChargeCryptoPage() {
  const account = await resolveWalletAccount();
  const initial = await fetchDepositStatus(account.id);

  return (
    <main className="min-h-full bg-[#09090b]">
      <ChargeCryptoClient accountId={account.id} initial={initial} />
    </main>
  );
}
