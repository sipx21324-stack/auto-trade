import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwnedWalletAccount } from "@/lib/wallet-access";

export const metadata: Metadata = {
  title: "Account log — CELORAX",
};

/** Legacy `/wallet/:id/log` → opaque route after ownership check. */
export default async function LegacyWalletLogPage({
  params,
}: {
  params: Promise<{ accountId?: string }>;
}) {
  const { accountId: rawId } = await params;
  const accountId = Number(rawId ?? NaN);
  await requireOwnedWalletAccount(accountId, "/wallet/log");
  redirect("/wallet/log");
}
