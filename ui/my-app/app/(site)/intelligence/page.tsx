import type { Metadata } from "next";
import IntelligenceHomeClient from "./IntelligenceHomeClient";

export const metadata: Metadata = {
  title: "Trading Intelligence — CELORAX",
  description: "Portfolio home, risk, agents and AI insights.",
};

export default function IntelligencePage() {
  return <IntelligenceHomeClient />;
}
