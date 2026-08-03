import type { Metadata } from "next";
import DevelopersClient from "./DevelopersClient";

export const metadata: Metadata = {
  title: "API — CELORAX",
  description: "CELORAX trading and account API for partners and developers.",
};

export default function DevelopersPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <DevelopersClient />
    </main>
  );
}
