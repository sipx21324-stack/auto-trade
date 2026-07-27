"use client";

import Link from "next/link";
import { History } from "lucide-react";
import AutotradePanel from "@/components/AutotradePanel";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

export default function DashboardSignalsPage() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  return (
    <MobileAppScaffold titleKey="dashNav.signals">
      <section className="rounded-2xl border border-border-subtle bg-surface p-2">
        <AutotradePanel />
        <Link
          href="/signals?tf=5"
          className="mt-2 flex items-center justify-between rounded-xl border border-brand-500/25 bg-brand-500 px-3 py-2.5 text-[#09090b]"
        >
          <span className="flex items-center gap-2 text-[12px] font-bold">
            <History size={15} />
            {t(lang, "chart.signalHistory")}
          </span>
          <span>{dir === "rtl" ? "←" : "→"}</span>
        </Link>
      </section>
    </MobileAppScaffold>
  );
}
