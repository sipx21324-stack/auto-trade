import type { Metadata } from "next";
import BecomeLeadClient from "./become-client";

export const metadata: Metadata = {
  title: "Be a lead trader — CELORAX",
  description:
    "Request to list your real account as a CELORAX copy-trade lead trader.",
};

export default function BecomeLeadPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <BecomeLeadClient />
    </main>
  );
}
