import type { Metadata } from "next";
import BonusesClient from "./BonusesClient";

export const metadata: Metadata = {
  title: "Bonuses — CELORAX",
  description:
    "Welcome bonuses on CELORAX — start with a $30 gold bonus trading account.",
};

export default function BonusesPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <BonusesClient />
    </main>
  );
}
