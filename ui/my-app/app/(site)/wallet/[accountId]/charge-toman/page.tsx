import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwnedWalletAccount } from "@/lib/wallet-access";

export const metadata: Metadata = {
  title: "شارژ تومانی — CELORAX",
};

/** Legacy `/wallet/:id/charge-toman` → opaque route after ownership check. */
export default async function LegacyChargeTomanPage({
  params,
}: {
  params: Promise<{ accountId?: string }>;
}) {
  const { accountId: rawId } = await params;
  const accountId = Number(rawId ?? NaN);
  await requireOwnedWalletAccount(accountId, "/wallet/charge-toman");
  redirect("/wallet/charge-toman");
}
