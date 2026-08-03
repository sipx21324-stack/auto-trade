import type { Metadata } from "next";
import StakingClient from "./StakingClient";

export const metadata: Metadata = {
  title: "Staking — CELORAX",
  description: "Earn yield on USDT with flexible and locked staking products.",
};

export default function StakingPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <StakingClient />
    </main>
  );
}
