"use client";

import Link from "next/link";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const TABS = [
  "intel.lb.monthly",
  "intel.lb.lowestDd",
  "intel.lb.sharpe",
  "intel.lb.roi",
  "intel.lb.consistent",
] as const;

export default function LeaderboardClient() {
  const { lang } = useLanguage();

  return (
    <IntelligenceShell
      title={t(lang, "intel.lb.title")}
      subtitle={t(lang, "intel.lb.sub")}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((key) => (
          <span
            key={key}
            className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-1.5 text-[12px] text-zinc-400"
          >
            {t(lang, key)}
          </span>
        ))}
      </div>
      <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#0c0c0e] px-6 py-12 text-center">
        <p className="text-[14px] text-zinc-400">{t(lang, "intel.lb.soon")}</p>
        <Link
          href="/copy-trade"
          className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand-500 px-4 text-[12px] font-bold text-[#09090b]"
        >
          {t(lang, "intel.lb.gotoCopy")}
        </Link>
      </div>
    </IntelligenceShell>
  );
}
