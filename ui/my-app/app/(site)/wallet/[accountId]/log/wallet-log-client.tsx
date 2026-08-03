"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";

type LedgerRow = {
  id: number;
  type: string;
  direction: "credit" | "debit";
  amount: number | string;
  balanceAfter: number | string | null;
  currency: string;
  status: string;
  accountId: number;
  externalTxId: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

/** Filter groups shown in UI (maps to one or more ledger types). */
const FILTERS: { id: string; label: string; types: string[] | null }[] = [
  { id: "ALL", label: "همه", types: null },
  { id: "deposit", label: "واریز", types: ["deposit"] },
  { id: "withdrawal", label: "برداشت", types: ["withdrawal"] },
  {
    id: "autotrade",
    label: "معاملات اتو ترید",
    types: ["bet_freeze", "bet_unfreeze", "bet_payout"],
  },
  {
    id: "spot",
    label: "معاملات اسپات",
    types: ["spot_buy", "spot_sell"],
  },
  {
    id: "futures",
    label: "معاملات فیوچرز",
    types: ["exchange_pnl", "transfer_to_exchange"],
  },
  { id: "adjustment", label: "تعدیل", types: ["adjustment"] },
];

const TYPE_LABELS: Record<string, string> = {
  deposit: "واریز",
  withdrawal: "برداشت",
  bet_freeze: "قفل موجودی — اتو ترید",
  bet_unfreeze: "آزادسازی — اتو ترید",
  bet_payout: "تسویه — اتو ترید",
  transfer_to_exchange: "انتقال به صرافی — فیوچرز",
  exchange_pnl: "سود/زیان — فیوچرز",
  spot_buy: "خرید اسپات",
  spot_sell: "فروش اسپات",
  adjustment: "تعدیل دستی",
};

const STATUS_LABELS: Record<string, string> = {
  posted: "ثبت‌شده",
  pending: "در انتظار",
  failed: "ناموفق",
  void: "باطل",
};

const PAGE_SIZES = [10, 25, 50] as const;

function fmtAmt(n: number) {
  return n.toLocaleString("fa-IR", {
    maximumFractionDigits: 4,
    minimumFractionDigits: 0,
  });
}

function typeLabel(type: string) {
  return TYPE_LABELS[type] ?? type;
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status;
}

export default function WalletLogClient({ accountId }: { accountId: number }) {
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [category, setCategory] = useState("ALL");
  const [dirFilter, setDirFilter] = useState<"ALL" | "credit" | "debit">("ALL");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(10);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.get<LedgerRow[]>(
        `/wallet/accounts/${accountId}/ledger`,
        { params: { limit: 500 } },
      );
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch {
      setErr("بارگذاری لاگ حساب ناموفق بود.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [category, dirFilter, pageSize]);

  const filtered = useMemo(() => {
    const group = FILTERS.find((f) => f.id === category);
    return rows.filter((r) => {
      if (group?.types && !group.types.includes(r.type)) return false;
      if (dirFilter !== "ALL" && r.direction !== dirFilter) return false;
      return true;
    });
  }, [rows, category, dirFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const from = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, filtered.length);

  return (
    <div className="min-h-full bg-[#09090b] text-zinc-200" dir="rtl">
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/wallet"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-zinc-400 transition hover:text-white"
            >
              <ArrowRight size={14} />
              بازگشت به کیف پول
            </Link>
            <h1 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(1.4rem,4vw,1.85rem)] font-semibold tracking-tight text-white">
              لاگ حساب
            </h1>
            <p className="mt-1 text-[13px] text-zinc-500">
              تاریخچه حساب #{accountId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/12 bg-[#121216] px-3.5 text-[12px] font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            بروزرسانی
          </button>
        </div>

        {/* Filters */}
        <div className="mb-4 space-y-3 rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-3 sm:p-4">
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const active = category === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCategory(f.id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                    active
                      ? "bg-white text-[#09090b]"
                      : "bg-[#16161c] text-zinc-400 hover:bg-[#1e1e26] hover:text-zinc-200"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-zinc-500">سمت</span>
            {(
              [
                ["ALL", "همه"],
                ["credit", "بستانکار"],
                ["debit", "بدهکار"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDirFilter(id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  dirFilter === id
                    ? "bg-white/10 text-white"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {label}
              </button>
            ))}
            <label className="ms-auto inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
              در هر صفحه
              <select
                value={pageSize}
                onChange={(e) =>
                  setPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number])
                }
                className="h-8 rounded-lg border border-white/12 bg-[#121216] px-2 text-[12px] text-zinc-200 outline-none"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {err && (
          <div className="mb-4 rounded-2xl border border-loss-500/30 bg-loss-500/10 px-4 py-3 text-[13px] text-loss-500">
            {err}
          </div>
        )}

        <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e]">
          {loading && rows.length === 0 ? (
            <p className="px-4 py-14 text-center text-[13px] text-zinc-500">
              در حال بارگذاری…
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-4 py-14 text-center text-[13px] text-zinc-500">
              موردی با این فیلتر پیدا نشد.
            </p>
          ) : (
            <>
              {/* Compact card list — no fake wide table scroll */}
              <ul className="divide-y divide-white/[0.05]">
                {pageRows.map((row) => {
                  const amount = Number(row.amount);
                  const bal =
                    row.balanceAfter != null
                      ? Number(row.balanceAfter)
                      : null;
                  const credit = row.direction === "credit";
                  return (
                    <li
                      key={row.id}
                      className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-3.5 py-3 sm:px-4"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-zinc-100">
                          {typeLabel(row.type)}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-zinc-500">
                          {new Date(row.createdAt).toLocaleString("fa-IR")}
                          <span className="mx-1.5 text-zinc-700">·</span>
                          {statusLabel(row.status)}
                        </p>
                      </div>
                      <div className="text-end">
                        <p
                          className={`font-mono text-[13px] font-semibold tabular-nums ${
                            credit ? "text-brand-400" : "text-loss-500"
                          }`}
                        >
                          {credit ? "+" : "−"}
                          {fmtAmt(Math.abs(amount))}
                          <span className="ms-1 text-[10px] font-normal text-zinc-500">
                            {row.currency || "USDT"}
                          </span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-zinc-500">
                          موجودی:{" "}
                          {bal != null && Number.isFinite(bal)
                            ? fmtAmt(bal)
                            : "—"}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3.5 py-3 text-[12px] text-zinc-500 sm:px-4">
                <span className="tabular-nums">
                  {from}–{to} از {filtered.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 rounded-lg border border-white/12 px-3 text-zinc-300 transition hover:bg-white/[0.04] disabled:opacity-35"
                  >
                    قبلی
                  </button>
                  <span className="min-w-[4.5rem] text-center tabular-nums text-zinc-400">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="h-8 rounded-lg border border-white/12 px-3 text-zinc-300 transition hover:bg-white/[0.04] disabled:opacity-35"
                  >
                    بعدی
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
