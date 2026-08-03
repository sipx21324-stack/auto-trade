import type { Metadata } from "next";
import { resolveWalletAccount } from "@/lib/wallet-access";
import ChargeTomanClient from "../[accountId]/charge-toman/charge-toman-client";

export const metadata: Metadata = {
  title: "شارژ تومانی — تتر، یورو، پوند | CELORAX",
  description: "Buy USDT, EUR or GBP with toman via ZarinPal — live rates",
};

export default async function ChargeTomanPage() {
  const account = await resolveWalletAccount();

  return (
    <main className="min-h-full bg-[#09090b]">
      <ChargeTomanClient accountId={account.id} />
    </main>
  );
}
