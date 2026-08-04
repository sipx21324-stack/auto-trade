"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelPosition } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const STATUSES = ["all", "open", "closed"] as const;

export default function PositionsClient() {
  const { lang } = useLanguage();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("open");
  const [symbol, setSymbol] = useState("");
  const [items, setItems] = useState<IntelPosition[] | null>(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setItems(null);
    void intelligenceApi
      .positions({
        status,
        symbol: symbol.trim() || undefined,
        limit: 150,
      })
      .then((d) => {
        setItems(d.items);
        setTotal(d.total);
      })
      .catch(() => setItems([]));
  }, [status, symbol]);

  return (
    <IntelligenceShell
      title={t(lang, "intel.pos.title")}
      subtitle={t(lang, "intel.pos.sub", { n: total })}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`h-8 rounded-lg px-3 text-[12px] font-medium ${
              status === s
                ? "bg-white/10 text-white"
                : "text-zinc-500 hover:bg-white/[0.04]"
            }`}
          >
            {t(lang, `intel.pos.${s}`)}
          </button>
        ))}
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder={t(lang, "intel.pos.filterSymbol")}
          className="ms-auto h-8 w-full max-w-[200px] rounded-lg border border-white/10 bg-black/30 px-3 text-[12px] text-zinc-200 outline-none focus:border-brand-500/40"
        />
      </div>

      {!items ? (
        <SkeletonWidget className="h-64" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full min-w-[900px] text-start text-[13px]">
            <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2.5">ID</th>
                <th className="px-3 py-2.5">{t(lang, "intel.assets.symbol")}</th>
                <th className="px-3 py-2.5">Side</th>
                <th className="px-3 py-2.5">{t(lang, "intel.pos.status")}</th>
                <th className="px-3 py-2.5">Qty</th>
                <th className="px-3 py-2.5">Entry</th>
                <th className="px-3 py-2.5">Lev</th>
                <th className="px-3 py-2.5">PnL</th>
                <th className="px-3 py-2.5">{t(lang, "intel.pos.strategy")}</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-10 text-center text-zinc-500">
                    {t(lang, "intel.empty")}
                  </td>
                </tr>
              ) : (
                items.map((p) => (
                  <tr key={p.id} className="border-t border-white/[0.05]">
                    <td className="px-3 py-2.5 font-mono text-zinc-500">#{p.id}</td>
                    <td className="px-3 py-2.5 text-white">{p.symbol}</td>
                    <td
                      className={`px-3 py-2.5 font-medium ${
                        p.side === "long" ? "text-brand-400" : "text-rose-400"
                      }`}
                    >
                      {p.side}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-400">{p.status}</td>
                    <td className="px-3 py-2.5 font-mono text-zinc-300">
                      {p.quantity}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-300">
                      {p.entryPrice}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-400">
                      {p.leverage}×
                    </td>
                    <td
                      className={`px-3 py-2.5 font-mono ${pnlTone(p.realizedPnl ?? 0)}`}
                    >
                      {p.realizedPnl != null ? fmtUsd(p.realizedPnl) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-500">{p.strategy}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </IntelligenceShell>
  );
}
