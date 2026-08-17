"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { isFuturesDeskAccount } from "@/lib/account-types";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import type { Account, Position } from "@/lib/types";
import OrdersShell from "../OrdersShell";

function toContract(symbol: string) {
  return normalizeFuturesSymbol(symbol);
}

function unrealizedPnl(pos: Position, mark: number | null): number | null {
  if (mark == null || !(mark > 0)) return null;
  const qty = Number(pos.quantity);
  const entry = Number(pos.entryPrice);
  if (!(qty > 0) || !(entry > 0)) return null;
  const dir = pos.side === "long" ? 1 : -1;
  return dir * qty * (mark - entry);
}

export default function FuturesOrdersClient({
  accounts,
}: {
  accounts: Account[];
}) {
  const { lang } = useLanguage();
  const isFa = lang === "fa";
  const deskAccounts = useMemo(
    () => accounts.filter((a) => isFuturesDeskAccount(a.type)),
    [accounts],
  );

  const [accountId, setAccountId] = useState<number | null>(
    deskAccounts.find((a) => a.isActive)?.id ?? deskAccounts[0]?.id ?? null,
  );
  const [tab, setTab] = useState<"open" | "history">("open");
  const [rows, setRows] = useState<Position[]>([]);
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.get<Position[]>("/positions");
      const list = Array.isArray(res.data) ? res.data : [];
      setRows(
        list.filter((p) => accountId == null || p.accountId === accountId),
      );
    } catch {
      setErr(isFa ? "بارگذاری پوزیشن‌ها ناموفق بود" : "Failed to load positions");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [accountId, isFa]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 8_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const open = useMemo(
    () => rows.filter((p) => p.status === "open"),
    [rows],
  );
  const history = useMemo(
    () =>
      rows
        .filter((p) => p.status === "closed")
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    [rows],
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      const contracts = [
        ...new Set(open.map((p) => toContract(String(p.symbol)))),
      ];
      if (contracts.length === 0) return;
      const next: Record<string, number> = {};
      await Promise.all(
        contracts.map(async (c) => {
          try {
            const res = await api.get<{ price?: string | number }>(
              "/toobit/market/mark-price",
              { params: { symbol: c } },
            );
            const px = Number(res.data?.price);
            if (px > 0) next[c] = px;
          } catch {
            /* keep */
          }
        }),
      );
      if (alive && Object.keys(next).length) {
        setMarks((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  async function closePos(pos: Position) {
    setClosingId(pos.id);
    setErr(null);
    try {
      await api.post(`/positions/${pos.id}/close`, {});
      await refresh();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(
        typeof msg === "string"
          ? msg
          : isFa
            ? "بستن پوزیشن ناموفق بود"
            : "Close failed",
      );
    } finally {
      setClosingId(null);
    }
  }

  const shown = tab === "open" ? open : history;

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
            {deskAccounts.length === 0 ? (
              <option value="">{isFa ? "حسابی نیست" : "No account"}</option>
            ) : (
              deskAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} · {a.type}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="ms-auto flex rounded-lg border border-white/[0.08] p-0.5">
          <button
            type="button"
            onClick={() => setTab("open")}
            className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${
              tab === "open" ? "bg-white/[0.08] text-white" : "text-zinc-500"
            }`}
          >
            {t(lang, "orders.openPositions")} ({open.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${
              tab === "history" ? "bg-white/[0.08] text-white" : "text-zinc-500"
            }`}
          >
            {t(lang, "orders.history")} ({history.length})
          </button>
        </div>
      </div>

      {err ? (
        <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
          {err}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0e10]">
        {loading && shown.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-zinc-500">
            <Loader2 size={16} className="animate-spin text-sky-400" />
            {t(lang, "orders.loading")}
          </div>
        ) : shown.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <p className="text-[13px] text-zinc-400">
              {tab === "open"
                ? t(lang, "orders.noFuturesOpen")
                : t(lang, "orders.noFuturesHistory")}
            </p>
            <Link
              href="/futures"
              className="mt-3 inline-block text-[12px] font-semibold text-sky-400 hover:text-sky-300"
            >
              {t(lang, "orders.tradeFutures")} →
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-start text-[12px]">
              <thead className="border-b border-white/[0.06] text-[10px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">{t(lang, "orders.colSymbol")}</th>
                  <th className="px-3 py-2.5 font-medium">{t(lang, "orders.colSide")}</th>
                  <th className="px-3 py-2.5 font-medium">{t(lang, "orders.colSize")}</th>
                  <th className="px-3 py-2.5 font-medium">{t(lang, "orders.colEntry")}</th>
                  <th className="px-3 py-2.5 font-medium">
                    {tab === "open"
                      ? t(lang, "orders.colMark")
                      : t(lang, "orders.colClose")}
                  </th>
                  <th className="px-3 py-2.5 font-medium">{t(lang, "orders.colPnl")}</th>
                  <th className="px-3 py-2.5 font-medium" />
                </tr>
              </thead>
              <tbody>
                {shown.map((pos) => {
                  const contract = toContract(String(pos.symbol));
                  const mark = marks[contract] ?? null;
                  const pnl =
                    tab === "open"
                      ? unrealizedPnl(pos, mark)
                      : pos.realizedPnl != null
                        ? Number(pos.realizedPnl)
                        : null;
                  const pnlPos = (pnl ?? 0) >= 0;
                  return (
                    <tr
                      key={pos.id}
                      className="border-b border-white/[0.04] last:border-0"
                    >
                      <td className="px-3 py-3">
                        <Link
                          href={`/futures?symbol=${encodeURIComponent(contract)}${
                            accountId ? `&accountId=${accountId}` : ""
                          }`}
                          className="font-mono text-[12px] font-semibold text-white hover:text-sky-300"
                        >
                          {contract}
                        </Link>
                        <p className="mt-0.5 text-[10px] text-zinc-600">
                          {pos.leverage}x
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={
                            pos.side === "long"
                              ? "font-semibold text-brand-400"
                              : "font-semibold text-loss-500"
                          }
                        >
                          {pos.side.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-300">
                        {Number(pos.quantity)}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-300">
                        {Number(pos.entryPrice)}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-300">
                        {tab === "open"
                          ? mark ?? "—"
                          : pos.closePrice != null
                            ? Number(pos.closePrice)
                            : "—"}
                      </td>
                      <td
                        className={`px-3 py-3 font-mono font-semibold ${
                          pnl == null
                            ? "text-zinc-500"
                            : pnlPos
                              ? "text-brand-400"
                              : "text-loss-500"
                        }`}
                      >
                        {pnl == null
                          ? "—"
                          : `${pnlPos ? "+" : ""}${pnl.toFixed(2)}`}
                      </td>
                      <td className="px-3 py-3 text-end">
                        {tab === "open" ? (
                          <button
                            type="button"
                            disabled={closingId === pos.id}
                            onClick={() => void closePos(pos)}
                            className="rounded-md border border-white/[0.1] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-loss-500/40 hover:text-loss-500 disabled:opacity-40"
                          >
                            {closingId === pos.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              t(lang, "orders.close")
                            )}
                          </button>
                        ) : (
                          <span className="text-[10px] text-zinc-600">
                            {new Date(pos.updatedAt).toLocaleString()}
                          </span>
                        )}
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
