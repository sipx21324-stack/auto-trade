import { notFound } from "next/navigation";
import { fetchDepositStatus } from "./actions";
import DepositClient from "./DepositClient";

export default async function DepositPage({
  params,
}: {
  params: Promise<{ accountId?: string }>;
}) {
  const { accountId: rawId } = await params;
  const accountId = Number(rawId ?? NaN);

  if (!Number.isFinite(accountId) || accountId <= 0) {
    notFound();
  }

  const initial = await fetchDepositStatus(accountId);

  return (
    <main className="min-h-full">
      <DepositClient accountId={accountId} initial={initial} />
    </main>
  );
}
