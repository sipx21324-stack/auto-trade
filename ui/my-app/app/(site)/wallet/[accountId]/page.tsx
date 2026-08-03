import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwnedWalletAccount } from "@/lib/wallet-access";

export const metadata: Metadata = {
  title: "Wallet — CELORAX",
  description: "CELORAX wallet",
};

/**
 * Legacy URL `/wallet/:id` — verify ownership then send user to opaque `/wallet`.
 * Foreign IDs return 404 (no existence leak).
 */
export default async function LegacyWalletAccountPage({
  params,
}: {
  params: Promise<{ accountId?: string }>;
}) {
  const { accountId: rawId } = await params;
  const accountId = Number(rawId ?? NaN);
  await requireOwnedWalletAccount(accountId, "/wallet");
  redirect("/wallet");
}
