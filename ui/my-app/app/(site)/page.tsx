import type { Metadata } from "next";
import HomeExchangeSections from "@/components/HomeExchangeSections";
import HomeHero from "@/components/HomeHero";
import HomeMarketsShowcase from "@/components/HomeMarketsShowcase";

export const metadata: Metadata = {
  title: "CELORAX — معامله بدون مرز",
  description:
    "CELORAX — زیرساخت معامله برای دلار دیجیتال، طلا، سهام و رمزارز با قیمت زنده و میز فیوچرز حرفه‌ای.",
};

export default function Home() {
  return (
    <main className="flex min-h-0 flex-1 flex-col bg-background">
      <HomeHero />
      <HomeMarketsShowcase />
      <HomeExchangeSections />
    </main>
  );
}
