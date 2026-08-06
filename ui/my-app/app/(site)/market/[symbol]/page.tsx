import type { Metadata } from "next";
import MarketDetailClient from "./market-detail-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ symbol: string }>;
}): Promise<Metadata> {
  const { symbol } = await params;
  const decoded = decodeURIComponent(symbol);
  return {
    title: `${decoded} — Markets — CELORAX`,
    description: `Coin info, scanner status, and related news for ${decoded} on CELORAX.`,
  };
}

export default async function MarketDetailPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  return (
    <main className="min-h-0 w-full flex-1 overflow-y-auto bg-[#09090b]">
      <MarketDetailClient symbol={decodeURIComponent(symbol)} />
    </main>
  );
}
