import type { Metadata } from "next";
import BlogClient from "./BlogClient";

export const metadata: Metadata = {
  title: "Blog & News — CELORAX",
  description: "CELORAX product updates, partner news, and market notes.",
};

export default function BlogPage() {
  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <BlogClient />
    </main>
  );
}
