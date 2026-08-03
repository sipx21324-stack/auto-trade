import type { Metadata } from "next";
import TraderProfileClient from "./trader-profile-client";

export const metadata: Metadata = {
  title: "Lead trader — CELORAX",
  description: "Lead trader performance, ROI, and copy-trade profile on CELORAX.",
};

export default async function TraderProfilePage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const id = Number(accountId);
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <TraderProfileClient accountId={Number.isFinite(id) ? id : 0} />
    </main>
  );
}
