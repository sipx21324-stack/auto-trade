"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelAgent } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function AgentsClient() {
  const { lang } = useLanguage();
  const [agents, setAgents] = useState<IntelAgent[] | null>(null);

  useEffect(() => {
    void intelligenceApi
      .agents()
      .then((d) => setAgents(d.agents))
      .catch(() => setAgents([]));
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.agents.title")}
      subtitle={t(lang, "intel.agents.sub")}
    >
      {!agents ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonWidget key={i} className="h-40" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => (
            <article
              key={a.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-white">
                    {a.name}
                  </h2>
                  <p className="mt-0.5 text-[11px] uppercase tracking-wide text-zinc-500">
                    {a.platform
                      ? t(lang, "intel.agents.platform")
                      : t(lang, "intel.agents.yours")}{" "}
                    · {a.status}
                  </p>
                </div>
                <span className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[11px] text-zinc-300">
                  {a.confidence}%
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-[12px]">
                <div>
                  <dt className="text-zinc-500">{t(lang, "intel.agents.profit")}</dt>
                  <dd className={`mt-0.5 font-mono text-[14px] ${pnlTone(a.profit)}`}>
                    {fmtUsd(a.profit)}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Winrate</dt>
                  <dd className="mt-0.5 font-mono text-[14px] text-white">
                    {fmtPct(a.winrate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">DD</dt>
                  <dd className="mt-0.5 font-mono text-[14px] text-rose-300">
                    {fmtPct(a.drawdown)}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">{t(lang, "intel.trades")}</dt>
                  <dd className="mt-0.5 font-mono text-[14px] text-white">
                    {a.trades}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </IntelligenceShell>
  );
}
