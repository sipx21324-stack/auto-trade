import type { Metadata } from "next";
import HomeExchangeSections from "@/components/HomeExchangeSections";
import HomeMarketsBoard from "@/components/HomeMarketsBoard";

export const metadata: Metadata = {
  title: "CELORAX — معامله بدون مرز",
  description:
    "CELORAX — زیرساخت معامله برای دلار دیجیتال، طلا، سهام و رمزارز با قیمت زنده و میز فیوچرز حرفه‌ای.",
};

export default function Home() {
  return (
    <main className="flex min-h-0 flex-1 flex-col bg-background">
      <HomeMarketsBoard />
      <HomeExchangeSections />
    </main>
  );
}
