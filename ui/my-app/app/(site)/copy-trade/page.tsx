import type { Metadata } from "next";
import LeaderboardClient from "./leaderboard-client";

export const metadata: Metadata = {
  title: "Copy trade leaderboard — CELORAX",
  description:
    "Follow top lead traders on CELORAX copy trade and copy their futures positions.",
};

export default function CopyTradePage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <LeaderboardClient />
    </main>
  );
}
