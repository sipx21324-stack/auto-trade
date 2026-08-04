"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelAsset } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function AssetsClient() {
  const { lang } = useLanguage();
  const [assets, setAssets] = useState<IntelAsset[] | null>(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    void intelligenceApi
      .assets()
      .then((d) => {
        setAssets(d.assets);
        setTotal(d.totalValue);
      })
      .catch(() => setAssets([]));
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.assets.title")}
      subtitle={t(lang, "intel.assets.sub", { n: fmtUsd(total) })}
    >
      {!assets ? (
        <SkeletonWidget className="h-64" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full min-w-[800px] text-start text-[13px]">
            <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.symbol")}</th>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.alloc")}</th>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.entry")}</th>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.value")}</th>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.uPnl")}</th>
                <th className="px-3 py-2.5 font-medium">{t(lang, "intel.assets.rPnl")}</th>
                <th className="px-3 py-2.5 font-medium">ROI</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.symbol} className="border-t border-white/[0.05]">
                  <td className="px-3 py-3 font-medium text-white">
                    {a.symbol}
                    {a.openCount > 0 ? (
                      <span className="ms-2 text-[11px] text-zinc-500">
                        {a.openCount} open
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 font-mono text-zinc-300">
                    {a.allocation.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 font-mono text-zinc-400">
                    {a.averageEntry}
                  </td>
                  <td className="px-3 py-3 font-mono text-white">
                    {fmtUsd(a.currentValue)}
                  </td>
                  <td className={`px-3 py-3 font-mono ${pnlTone(a.unrealizedPnl)}`}>
                    {fmtUsd(a.unrealizedPnl)}
                  </td>
                  <td className={`px-3 py-3 font-mono ${pnlTone(a.realizedPnl)}`}>
                    {fmtUsd(a.realizedPnl)}
                  </td>
                  <td className={`px-3 py-3 font-mono ${pnlTone(a.roi)}`}>
                    {fmtPct(a.roi)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </IntelligenceShell>
  );
}
