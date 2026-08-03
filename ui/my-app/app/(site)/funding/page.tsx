import type { Metadata } from "next";
import FundingLanding from "./funding-landing";

export const metadata: Metadata = {
  title: "Prize pools — CELORAX",
  description:
    "Join CELORAX prize pools — Starter 5K to Master 100K funded accounts.",
};

export default function FuturesFundingPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <FundingLanding />
    </main>
  );
}
