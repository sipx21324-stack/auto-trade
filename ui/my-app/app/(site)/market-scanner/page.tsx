import type { Metadata } from "next";
import MarketScannerClient from "./MarketScannerClient";

export const metadata: Metadata = {
  title: "Market Scanner AI — CELORAX",
  description:
    "Rule-based market screener with AI explanations — breakouts, whales, volume spikes, and more.",
};

export default function MarketScannerPage() {
  return (
    <main className="flex min-h-0 w-full flex-1 flex-col">
      <MarketScannerClient />
    </main>
  );
}
