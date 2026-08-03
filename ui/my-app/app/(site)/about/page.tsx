import type { Metadata } from "next";
import AboutClient from "./AboutClient";

export const metadata: Metadata = {
  title: "About — CELORAX",
  description: "About CELORAX — exchange, brokerage, and liquidity infrastructure.",
};

export default function AboutPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <AboutClient />
    </main>
  );
}
