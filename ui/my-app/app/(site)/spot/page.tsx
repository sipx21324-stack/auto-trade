import type { Metadata } from "next";
import { Suspense } from "react";
import SpotConvertClient from "./spot-convert-client";
import SpotMarketsClient from "./spot-markets-client";

export const metadata: Metadata = {
  title: "Spot market — CELORAX",
  description: "Live Toobit spot prices — buy crypto from your CELORAX assets.",
};

export default function SpotPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense fallback={null}>
        <SpotConvertClient />
      </Suspense>
      <div className="mt-16 border-t border-white/[.06] pt-10">
        <SpotMarketsClient />
      </div>
    </main>
  );
}
