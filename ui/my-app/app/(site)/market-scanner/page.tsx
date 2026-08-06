import type { Metadata } from "next";
import MarketScannerClient from "./MarketScannerClient";

export const metadata: Metadata = {
  title: "Market Scanner AI — CELORAX",
  description:
    "CELORAX live market scanner — rule engine first, AI brief second. Breakouts, volume, whales, funding stress.",
};

export default function MarketScannerPage() {
  return (
    <main className="min-h-full w-full flex-1 bg-[#09090b]">
      <MarketScannerClient />
    </main>
  );
}
