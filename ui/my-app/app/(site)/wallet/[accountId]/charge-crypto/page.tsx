import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwnedWalletAccount } from "@/lib/wallet-access";

export const metadata: Metadata = {
  title: "شارژ رمزارز — CELORAX",
};

/** Legacy `/wallet/:id/charge-crypto` → opaque route after ownership check. */
export default async function LegacyChargeCryptoPage({
  params,
}: {
  params: Promise<{ accountId?: string }>;
}) {
  const { accountId: rawId } = await params;
  const accountId = Number(rawId ?? NaN);
  await requireOwnedWalletAccount(accountId, "/wallet/charge-crypto");
  redirect("/wallet/charge-crypto");
}
