import type { Metadata } from "next";
import PartnersClient from "./PartnersClient";

export const metadata: Metadata = {
  title: "Partners & Brokers — CELORAX",
  description:
    "Become a CELORAX broker or partner — API, white-label, revenue share.",
};

export default function PartnersPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <PartnersClient />
    </main>
  );
}
