import type { Metadata } from "next";
import PortfoliosClient from "./portfolios-client";

export const metadata: Metadata = {
  title: "Ready portfolios — CELORAX",
  description:
    "Browse CELORAX ready portfolios — curated multi-asset investment baskets.",
};

export default function PortfoliosPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <PortfoliosClient />
    </main>
  );
}
