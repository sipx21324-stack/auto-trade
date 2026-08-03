import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import FundingStatusClient from "./funding-status-client";

export const metadata: Metadata = {
  title: "Funding status — CELORAX",
  description: "Track your CELORAX funding challenge progress.",
};

export default async function FundingStatusPage() {
  const token = await getUserToken();
  if (!token) redirect("/login?next=/funding/status");

  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <FundingStatusClient />
    </main>
  );
}
