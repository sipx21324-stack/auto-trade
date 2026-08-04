"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import type { IntelInsight } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function InsightsClient() {
  const { lang } = useLanguage();
  const [insights, setInsights] = useState<IntelInsight[] | null>(null);
  const [at, setAt] = useState("");

  useEffect(() => {
    void intelligenceApi
      .insights()
      .then((d) => {
        setInsights(d.insights);
        setAt(d.generatedAt);
      })
      .catch(() => setInsights([]));
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.insights.title")}
      subtitle={t(lang, "intel.insights.sub")}
    >
      {!insights ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonWidget key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {insights.map((ins) => (
              <li
                key={ins.id}
                className={`rounded-2xl border px-4 py-4 text-[14px] leading-relaxed ${
                  ins.tone === "positive"
                    ? "border-brand-500/25 bg-brand-500/5 text-zinc-200"
                    : ins.tone === "warning"
                      ? "border-amber-500/25 bg-amber-500/5 text-zinc-200"
                      : "border-white/[0.08] bg-[#0c0c0e] text-zinc-300"
                }`}
              >
                {ins.text}
              </li>
            ))}
          </ul>
          {at ? (
            <p className="mt-4 text-[11px] text-zinc-600">
              {t(lang, "intel.insights.generated")}{" "}
              {new Date(at).toLocaleString()}
            </p>
          ) : null}
        </>
      )}
    </IntelligenceShell>
  );
}
