import type { Metadata } from "next";
import MarketListClient from "./market-client";

export const metadata: Metadata = {
  title: "Markets — CELORAX",
  description:
    "CELORAX markets — crypto, forex, stocks, metals & commodities with live prices and taxonomy filters.",
};

export default function MarketPage() {
  return (
    <main className="min-h-0 w-full flex-1 overflow-y-auto bg-[#09090b]">
      <MarketListClient />
    </main>
  );
}
