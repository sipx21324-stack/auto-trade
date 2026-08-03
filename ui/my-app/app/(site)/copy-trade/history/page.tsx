import type { Metadata } from "next";
import CopyHistoryClient from "./CopyHistoryClient";

export const metadata: Metadata = {
  title: "Copy trade history — CELORAX",
  description: "Your copy subscriptions, fills, and settled profits.",
};

export default function CopyHistoryPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <CopyHistoryClient />
    </main>
  );
}
