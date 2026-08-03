import type { Metadata } from "next";
import InvestClient from "./invest-client";

export const metadata: Metadata = {
  title: "Invest in portfolio — CELORAX",
  description: "Allocate capital to a CELORAX ready portfolio.",
};

export default async function PortfolioInvestPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <InvestClient portfolioId={id ?? ""} />
    </main>
  );
}
