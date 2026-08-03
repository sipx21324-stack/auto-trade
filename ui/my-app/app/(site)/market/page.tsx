import type { Metadata } from "next";
import MarketListClient from "./market-client";

export const metadata: Metadata = {
  title: "Markets — CELORAX",
  description:
    "Toobit USDT-M perpetuals on CELORAX — live prices, volume, and 24h trends.",
};

export default function MarketPage() {
  return (
    <main className="min-h-0 w-full flex-1 overflow-y-auto bg-[#09090b]">
      <MarketListClient />
    </main>
  );
}
