"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import type { Account } from "@/lib/types";
import OrdersShell from "../OrdersShell";

type Holding = { asset: string; amount: number };

type SpotMe = {
  account: { id: number; label: string; type: string; currency: string } | null;
  balanceUsdt: number;
  holdings: Holding[];
};

export default function SpotOrdersClient({
  accounts,
}: {
  accounts: Account[];
}) {
  const { lang } = useLanguage();
  const isFa = lang === "fa";

  const [accountId, setAccountId] = useState<number | null>(
    accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? null,
  );
  const [balanceUsdt, setBalanceUsdt] = useState(0);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [tickers, setTickers] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      if (accountId == null) {
        const me = await api.get<SpotMe>("/spot/me");
        setBalanceUsdt(Number(me.data?.balanceUsdt ?? 0));
        setHoldings(me.data?.holdings ?? []);
        if (me.data?.account?.id) setAccountId(me.data.account.id);
      } else {
        const [holdRes, accRes] = await Promise.all([
          api.get<Holding[]>(`/spot/holdings/${accountId}`),
          api.get<Account[]>(`/accounts`),
        ]);
        setHoldings(Array.isArray(holdRes.data) ? holdRes.data : []);
        const acc = (accRes.data ?? []).find((a) => a.id === accountId);
        setBalanceUsdt(acc ? Number(acc.balance) : 0);
      }
    } catch {
      setErr(isFa ? "بارگذاری دارایی اسپات ناموفق بود" : "Failed to load spot holdings");
      setHoldings([]);
    } finally {
      setLoading(false);
    }
  }, [accountId, isFa]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const nonZero = useMemo(
    () =>
      holdings
        .filter((h) => Number(h.amount) > 0)
        .sort((a, b) => Number(b.amount) - Number(a.amount)),
    [holdings],
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await api.get<Record<string, { lastPrice?: string | number } | number>>(
          "/toobit/market/tickers",
        );
        const raw = res.data ?? {};
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw)) {
          const px =
            typeof v === "number"
              ? v
              : Number((v as { lastPrice?: string | number })?.lastPrice);
          if (px > 0) next[k.toUpperCase()] = px;
        }
        if (alive) setTickers(next);
      } catch {
        /* optional */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  function spotHref(asset: string) {
    const a = asset.toUpperCase();
    if (a === "USDT" || a === "USDC") return "/spot";
    return `/spot/${a}USDT`;
  }

  function estUsdt(asset: string, amount: number): number | null {
    const a = asset.toUpperCase();
    if (a === "USDT" || a === "USDC") return amount;
    const px =
      tickers[`${a}USDT`] ??
      tickers[`${a}_USDT`] ??
      tickers[`${a}-USDT`] ??
      null;
    if (px == null || !(px > 0)) return null;
    return amount * px;
  }

  return (
    <OrdersShell>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="text-[11px] text-zinc-500">
          {t(lang, "orders.account")}
          <select
            value={accountId ?? ""}
            onChange={(e) =>
              setAccountId(e.target.value ? Number(e.target.value) : null)
            }
            className="ms-2 h-8 rounded-lg border border-white/[0.08] bg-[#121214] px-2 text-[12px] text-white outline-none"
          >
            {accounts.length === 0 ? (
              <option value="">{isFa ? "حسابی نیست" : "No account"}</option>
            ) : (
              accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} · {a.type}
                </option>
              ))
            )}
          </select>
        </label>
        <p className="ms-auto font-mono text-[12px] text-zinc-400">
          USDT {balanceUsdt.toFixed(2)}
        </p>
      </div>

      {err ? (
        <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
          {err}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0e10]">
        {loading && nonZero.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-zinc-500">
            <Loader2 size={16} className="animate-spin text-sky-400" />
            {t(lang, "orders.loading")}
          </div>
        ) : nonZero.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <p className="text-[13px] text-zinc-400">
              {t(lang, "orders.noSpotHoldings")}
            </p>
            <Link
              href="/spot"
              className="mt-3 inline-block text-[12px] font-semibold text-sky-400 hover:text-sky-300"
            >
              {t(lang, "orders.tradeSpot")} →
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-start text-[12px]">
              <thead className="border-b border-white/[0.06] text-[10px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">
                    {t(lang, "orders.colAsset")}
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    {t(lang, "orders.colAmount")}
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    {t(lang, "orders.colEstUsdt")}
                  </th>
                  <th className="px-3 py-2.5 font-medium" />
                </tr>
              </thead>
              <tbody>
                {nonZero.map((h) => {
                  const est = estUsdt(h.asset, Number(h.amount));
                  return (
                    <tr
                      key={h.asset}
                      className="border-b border-white/[0.04] last:border-0"
                    >
                      <td className="px-3 py-3 font-mono text-[13px] font-semibold text-white">
                        {h.asset.toUpperCase()}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-300">
                        {Number(h.amount)}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-400">
                        {est == null ? "—" : est.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-end">
                        <Link
                          href={spotHref(h.asset)}
                          className="rounded-md border border-white/[0.1] px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:border-sky-500/40"
                        >
                          {t(lang, "orders.trade")}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </OrdersShell>
  );
}
