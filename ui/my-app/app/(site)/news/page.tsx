import type { Metadata } from "next";
import { Suspense } from "react";
import NewsClient from "./NewsClient";

export const metadata: Metadata = {
  title: "Market News — CELORAX",
  description:
    "Live crypto, forex, stocks and economy news with Fear & Greed sentiment.",
};

export default function NewsPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-5 py-14 text-[13px] text-zinc-500">
            …
          </div>
        }
      >
        <NewsClient />
      </Suspense>
    </main>
  );
}
