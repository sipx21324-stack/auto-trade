"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ContentShell from "@/components/ContentShell";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type Sub = {
  id: number;
  leadAccountId: number;
  copyAccountId: number;
  allocatedUsd: number;
  leadEquitySnapshot: number;
  settledProfitUsd: number;
  copyBalance: number;
  scale: number;
  status: string;
  leadName: string;
  createdAt: string;
  stoppedAt: string | null;
};

type Fill = {
  id: number;
  subscriptionId: number;
  leadAccountId: number;
  leadPositionId: number;
  followerPositionId: number | null;
  event: string;
  symbol: string;
  side: string;
  leadQuantity: string | number;
  followerQuantity: string | number;
  scale: string | number;
  realizedPnl: string | number | null;
  settledToWallet: string | number | null;
  note: string | null;
  createdAt: string;
};

function n(v: string | number | null | undefined) {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

export default function CopyHistoryClient() {
  const { lang } = useLanguage();
  const router = useRouter();
  const [subs, setSubs] = useState<Sub[]>([]);
  const [fills, setFills] = useState<Fill[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      await api.get("/auth/profile");
    } catch {
      router.push("/login?next=/copy-trade/history");
      return;
    }
    try {
      const [s, h] = await Promise.all([
        api.get<Sub[]>("/copy-trade/subscriptions"),
        api.get<Fill[]>("/copy-trade/history"),
      ]);
      setSubs(Array.isArray(s.data) ? s.data : []);
      setFills(Array.isArray(h.data) ? h.data : []);
      setError("");
    } catch {
      setError(t(lang, "copy.historyLoadErr"));
    }
  }, [lang, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function stop(id: number) {
    if (!confirm(t(lang, "copy.stopConfirm"))) return;
    setBusyId(id);
    try {
      await api.post(`/copy-trade/subscriptions/${id}/stop`);
      await load();
    } catch {
      setError(t(lang, "copy.stopErr"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ContentShell
      eyebrow={`CELORAX · ${t(lang, "copy.historyLink")}`}
      title={t(lang, "copy.historyTitle")}
      subtitle={t(lang, "copy.historySub")}
    >
      {error && (
        <p className="mb-4 border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-200">
          {error}
        </p>
      )}

      <section>
        <h2 className="text-[14px] font-semibold text-white">
          {t(lang, "copy.mySubs")}
        </h2>
        <div className="mt-3 overflow-x-auto border border-white/[0.07]">
          <table className="w-full min-w-[640px] text-start text-[13px]">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colLead")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colAllocated")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colCopyBal")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colSettled")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colStatus")}</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id} className="border-b border-white/[0.04]">
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/copy-trade/trader/${s.leadAccountId}`}
                      className="font-medium text-white hover:text-brand-400"
                    >
                      {s.leadName}
                    </Link>
                    <div className="text-[11px] text-zinc-500">
                      scale {(s.scale * 100).toFixed(2)}%
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {n(s.allocatedUsd).toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {n(s.copyBalance).toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-brand-400">
                    {n(s.settledProfitUsd).toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5">{s.status}</td>
                  <td className="px-3 py-2.5 text-end">
                    {s.status === "active" && (
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => void stop(s.id)}
                        className="text-[11px] font-semibold text-amber-400 hover:underline disabled:opacity-50"
                      >
                        {t(lang, "copy.stopBtn")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {subs.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    {t(lang, "copy.noSubs")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-[14px] font-semibold text-white">
          {t(lang, "copy.fillLog")}
        </h2>
        <div className="mt-3 overflow-x-auto border border-white/[0.07]">
          <table className="w-full min-w-[720px] text-start text-[13px]">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colEvent")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colSymbol")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colQty")}</th>
                <th className="px-3 py-2 font-medium">PnL</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colSettled")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "copy.colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {fills.map((f) => (
                <tr key={f.id} className="border-b border-white/[0.04]">
                  <td className="px-3 py-2.5 font-medium text-white">
                    {f.event}
                    {f.note ? (
                      <span className="ms-1 text-[10px] text-zinc-500">
                        ({f.note})
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">
                    {f.symbol}{" "}
                    <span
                      className={
                        f.side === "long" ? "text-brand-400" : "text-loss-500"
                      }
                    >
                      {f.side}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px]">
                    {n(f.followerQuantity).toFixed(6)}
                    <span className="text-zinc-600">
                      {" "}
                      / {n(f.leadQuantity).toFixed(6)}
                    </span>
                  </td>
                  <td
                    className={`px-3 py-2.5 font-mono ${
                      n(f.realizedPnl) >= 0
                        ? "text-brand-400"
                        : "text-loss-500"
                    }`}
                  >
                    {f.realizedPnl != null ? n(f.realizedPnl).toFixed(4) : "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-brand-400">
                    {f.settledToWallet != null
                      ? n(f.settledToWallet).toFixed(4)
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-500">
                    {new Date(f.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
              {fills.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    {t(lang, "copy.noFills")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </ContentShell>
  );
}
