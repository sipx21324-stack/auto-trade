"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Account, Position } from "@/lib/types";

type AdminSpotHoldingRow = {
  id: number;
  accountId: number;
  userId: number;
  asset: string;
  amount: number;
  accountLabel: string | null;
  accountType: string | null;
  userEmail: string | null;
  userName: string | null;
  updatedAt: string;
};

type AdminSpotTradeRow = {
  id: number;
  type: string;
  direction: string;
  amount: number;
  currency: string;
  status: string;
  accountId: number;
  userId: number;
  symbol: string | null;
  baseAsset: string | null;
  fillPrice: number | null;
  baseAmount: number | null;
  createdAt: string;
};

type Tab = "futures-open" | "futures-closed" | "spot-holdings" | "spot-trades";

/** Parse API numeric / decimal string without losing precision in display. */
function toNum(v: unknown): number {
  if (v == null || v === "") return NaN;
  if (typeof v === "number") return v;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Full-precision display: keeps up to `max` fraction digits (default 8),
 * never forces 2-dp rounding on PnL, strips only trailing zeros.
 */
function fmtFull(v: unknown, max = 8): string {
  if (v == null || v === "") return "—";
  const raw = typeof v === "string" ? v.trim() : String(v);
  const n = toNum(raw);
  if (!Number.isFinite(n)) return "—";

  // Prefer original decimal string when API sent one (TypeORM numeric).
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(raw)) {
    const [i, f = ""] = raw.split(".");
    const frac = f.slice(0, max).replace(/0+$/, "");
    const intPart = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return frac ? `${intPart}.${frac}` : intPart;
  }

  return n.toLocaleString("en-US", {
    useGrouping: true,
    maximumFractionDigits: max,
    minimumFractionDigits: 0,
  });
}

function fmtSignedFull(v: unknown, max = 8): string {
  const n = toNum(v);
  if (!Number.isFinite(n)) return "—";
  const body = fmtFull(Math.abs(n), max);
  if (n > 0) return `+${body}`;
  if (n < 0) return `-${body}`;
  return body;
}

function fmtPct(n: number, max = 4): string {
  if (!Number.isFinite(n)) return "—";
  const body = Math.abs(n).toLocaleString("en-US", {
    maximumFractionDigits: max,
    minimumFractionDigits: 0,
  });
  if (n > 0) return `+${body}%`;
  if (n < 0) return `-${body}%`;
  return `${body}%`;
}

function fmtTime(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function durationLabel(from: string, to: string) {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return "—";
  const sec = Math.floor((b - a) / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ${min % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

function marginOf(p: Position): number {
  const qty = toNum(p.quantity);
  const entry = toNum(p.entryPrice);
  const lev = p.leverage || 1;
  if (!Number.isFinite(qty) || !Number.isFinite(entry) || lev <= 0) return NaN;
  return (qty * entry) / lev;
}

function notionalOf(p: Position): number {
  const qty = toNum(p.quantity);
  const entry = toNum(p.entryPrice);
  if (!Number.isFinite(qty) || !Number.isFinite(entry)) return NaN;
  return qty * entry;
}

function roiPct(p: Position): number {
  const pnl = toNum(p.realizedPnl);
  const m = marginOf(p);
  if (!Number.isFinite(pnl) || !Number.isFinite(m) || m === 0) return NaN;
  return (pnl / m) * 100;
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const esc = (c: string) => `"${String(c).replace(/"/g, '""')}"`;
  const body = [headers, ...rows]
    .map((r) => r.map(esc).join(","))
    .join("\n");
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function UserTradesClient({
  positions,
  accounts,
  holdings,
  spotTrades,
}: {
  positions: Position[];
  accounts: Account[];
  holdings: AdminSpotHoldingRow[];
  spotTrades: AdminSpotTradeRow[];
}) {
  const [tab, setTab] = useState<Tab>("futures-open");
  const [q, setQ] = useState("");
  const [accountType, setAccountType] = useState<string>("ALL");
  const [symbolFilter, setSymbolFilter] = useState<string>("ALL");
  const [sideFilter, setSideFilter] = useState<"ALL" | "long" | "short">("ALL");
  const [pnlFilter, setPnlFilter] = useState<"ALL" | "profit" | "loss">("ALL");

  const accountById = useMemo(() => {
    const m = new Map<number, Account>();
    for (const a of accounts) m.set(a.id, a);
    return m;
  }, [accounts]);

  const accountTypes = useMemo(() => {
    const s = new Set<string>();
    for (const a of accounts) if (a.type) s.add(a.type);
    return ["ALL", ...[...s].sort()];
  }, [accounts]);

  const symbols = useMemo(() => {
    const s = new Set<string>();
    for (const p of positions) if (p.symbol) s.add(p.symbol);
    return ["ALL", ...[...s].sort()];
  }, [positions]);

  const needle = q.trim().toLowerCase();

  const matchOwner = (userId: number, accountId: number) => {
    const acc = accountById.get(accountId);
    if (accountType !== "ALL" && (acc?.type ?? "") !== accountType) {
      return false;
    }
    if (!needle) return true;
    const hay = [
      String(userId),
      String(accountId),
      acc?.label,
      acc?.type,
      acc?.user?.email,
      acc?.user?.name,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(needle);
  };

  const matchFutures = (p: Position) => {
    const acc = accountById.get(p.accountId);
    if (accountType !== "ALL" && (acc?.type ?? "") !== accountType) {
      return false;
    }
    if (symbolFilter !== "ALL" && p.symbol !== symbolFilter) return false;
    if (sideFilter !== "ALL" && p.side !== sideFilter) return false;
    if (p.status === "closed" && pnlFilter !== "ALL") {
      const pnl = toNum(p.realizedPnl);
      if (pnlFilter === "profit" && !(pnl > 0)) return false;
      if (pnlFilter === "loss" && !(pnl < 0)) return false;
    }
    if (!needle) return true;
    const hay = [
      String(p.id),
      String(p.userId),
      String(p.accountId),
      p.symbol,
      p.side,
      acc?.label,
      acc?.type,
      acc?.user?.email,
      acc?.user?.name,
      String(p.realizedPnl ?? ""),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(needle);
  };

  const openFutures = useMemo(
    () => positions.filter((p) => p.status === "open" && matchFutures(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [positions, needle, accountType, symbolFilter, sideFilter, accountById],
  );

  const closedFutures = useMemo(
    () =>
      positions
        .filter((p) => p.status === "closed" && matchFutures(p))
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      positions,
      needle,
      accountType,
      symbolFilter,
      sideFilter,
      pnlFilter,
      accountById,
    ],
  );

  const filteredHoldings = useMemo(
    () =>
      holdings.filter((h) => {
        if (accountType !== "ALL" && (h.accountType ?? "") !== accountType) {
          return false;
        }
        if (!needle) return true;
        const hay = [
          h.asset,
          h.userEmail,
          h.userName,
          h.accountLabel,
          h.accountType,
          String(h.userId),
          String(h.accountId),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(needle);
      }),
    [holdings, needle, accountType],
  );

  const filteredSpotTrades = useMemo(
    () =>
      spotTrades.filter((t) => {
        const acc = accountById.get(t.accountId);
        if (accountType !== "ALL" && (acc?.type ?? "") !== accountType) {
          return false;
        }
        if (!needle) return true;
        const hay = [
          t.type,
          t.symbol,
          t.baseAsset,
          String(t.userId),
          String(t.accountId),
          acc?.user?.email,
          acc?.label,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(needle);
      }),
    [spotTrades, needle, accountType, accountById],
  );

  const report = useMemo(() => {
    const closedAll = positions.filter((p) => p.status === "closed");
    const openAll = positions.filter((p) => p.status === "open");

    let realizedTotal = 0;
    let wins = 0;
    let losses = 0;
    let breakeven = 0;
    let winSum = 0;
    let lossSum = 0;
    let openNotional = 0;
    let openMargin = 0;

    for (const p of closedFutures) {
      const pnl = toNum(p.realizedPnl);
      if (!Number.isFinite(pnl)) continue;
      realizedTotal += pnl;
      if (pnl > 0) {
        wins += 1;
        winSum += pnl;
      } else if (pnl < 0) {
        losses += 1;
        lossSum += pnl;
      } else {
        breakeven += 1;
      }
    }

    for (const p of openFutures) {
      const n = notionalOf(p);
      const m = marginOf(p);
      if (Number.isFinite(n)) openNotional += n;
      if (Number.isFinite(m)) openMargin += m;
    }

    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : NaN;

    let spotVolume = 0;
    for (const t of filteredSpotTrades) {
      const a = toNum(t.amount);
      if (Number.isFinite(a)) spotVolume += a;
    }

    return {
      openCount: openFutures.length,
      closedCount: closedFutures.length,
      closedAllCount: closedAll.length,
      openAllCount: openAll.length,
      realizedTotal,
      wins,
      losses,
      breakeven,
      winSum,
      lossSum,
      winRate,
      openNotional,
      openMargin,
      spotVolume,
      holdingsCount: filteredHoldings.length,
    };
  }, [
    positions,
    openFutures,
    closedFutures,
    filteredSpotTrades,
    filteredHoldings,
  ]);

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "futures-open", label: "Futures open", count: openFutures.length },
    {
      id: "futures-closed",
      label: "Futures closed",
      count: closedFutures.length,
    },
    {
      id: "spot-holdings",
      label: "Spot holdings",
      count: filteredHoldings.length,
    },
    {
      id: "spot-trades",
      label: "Spot trades",
      count: filteredSpotTrades.length,
    },
  ];

  const ownerCell = (userId: number, accountId: number) => {
    const acc = accountById.get(accountId);
    return (
      <div className="min-w-0">
        <div className="truncate text-[13px] text-zinc-100">
          {acc?.user?.email ?? acc?.user?.name ?? `user #${userId}`}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
          <span>uid {userId}</span>
          <Link
            href={`/adminpanel/accounts/${accountId}/wallet-log`}
            className="text-brand-400 hover:underline"
          >
            acct #{accountId}
          </Link>
          {acc?.type ? (
            <span className="rounded bg-white/[0.06] px-1.5 py-px uppercase tracking-wide text-zinc-400">
              {acc.type}
            </span>
          ) : null}
        </div>
      </div>
    );
  };

  function exportCurrent() {
    if (tab === "futures-open" || tab === "futures-closed") {
      const rows = tab === "futures-open" ? openFutures : closedFutures;
      downloadCsv(
        `futures-${tab === "futures-open" ? "open" : "closed"}.csv`,
        [
          "id",
          "userId",
          "accountId",
          "email",
          "accountType",
          "symbol",
          "side",
          "orderType",
          "quantity",
          "entryPrice",
          "fillPrice",
          "closePrice",
          "leverage",
          "margin",
          "notional",
          "stopLoss",
          "takeProfit",
          "realizedPnl",
          "roiPct",
          "status",
          "createdAt",
          "updatedAt",
        ],
        rows.map((p) => {
          const acc = accountById.get(p.accountId);
          return [
            String(p.id),
            String(p.userId),
            String(p.accountId),
            acc?.user?.email ?? "",
            acc?.type ?? "",
            p.symbol,
            p.side,
            p.orderType,
            String(p.quantity ?? ""),
            String(p.entryPrice ?? ""),
            String(p.fillPrice ?? ""),
            String(p.closePrice ?? ""),
            String(p.leverage),
            String(marginOf(p)),
            String(notionalOf(p)),
            String(p.stopLoss ?? ""),
            String(p.takeProfit ?? ""),
            String(p.realizedPnl ?? ""),
            String(roiPct(p)),
            p.status,
            p.createdAt,
            p.updatedAt,
          ];
        }),
      );
      return;
    }
    if (tab === "spot-holdings") {
      downloadCsv(
        "spot-holdings.csv",
        [
          "id",
          "userId",
          "accountId",
          "email",
          "asset",
          "amount",
          "accountType",
          "updatedAt",
        ],
        filteredHoldings.map((h) => [
          String(h.id),
          String(h.userId),
          String(h.accountId),
          h.userEmail ?? "",
          h.asset,
          String(h.amount),
          h.accountType ?? "",
          h.updatedAt,
        ]),
      );
      return;
    }
    downloadCsv(
      "spot-trades.csv",
      [
        "id",
        "userId",
        "accountId",
        "type",
        "baseAsset",
        "baseAmount",
        "usdtAmount",
        "fillPrice",
        "createdAt",
      ],
      filteredSpotTrades.map((t) => [
        String(t.id),
        String(t.userId),
        String(t.accountId),
        t.type,
        t.baseAsset ?? "",
        String(t.baseAmount ?? ""),
        String(t.amount),
        String(t.fillPrice ?? ""),
        t.createdAt,
      ]),
    );
  }

  return (
    <div className="space-y-5">
      {/* Management summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <SummaryCard
          label="Open positions"
          value={String(report.openCount)}
          hint={`${fmtFull(report.openNotional, 2)} notional`}
        />
        <SummaryCard
          label="Open margin"
          value={fmtFull(report.openMargin, 8)}
          hint="USDT locked (filtered)"
        />
        <SummaryCard
          label="Closed realized PnL"
          value={fmtSignedFull(report.realizedTotal, 8)}
          hint={`${report.closedCount} filtered closes`}
          tone={
            report.realizedTotal > 0
              ? "profit"
              : report.realizedTotal < 0
                ? "loss"
                : "neutral"
          }
        />
        <SummaryCard
          label="Win / Loss"
          value={`${report.wins} / ${report.losses}`}
          hint={
            Number.isFinite(report.winRate)
              ? `win rate ${fmtFull(report.winRate, 2)}% · BE ${report.breakeven}`
              : `BE ${report.breakeven}`
          }
        />
        <SummaryCard
          label="Gross profit"
          value={fmtSignedFull(report.winSum, 8)}
          tone="profit"
          hint="sum of winning closes"
        />
        <SummaryCard
          label="Gross loss"
          value={fmtSignedFull(report.lossSum, 8)}
          tone="loss"
          hint="sum of losing closes"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search email, user id, account, position id, symbol…"
          className="min-w-[220px] flex-1 rounded-lg border border-white/[.1] bg-[#121212] px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-brand-500/40"
        />
        <select
          value={accountType}
          onChange={(e) => setAccountType(e.target.value)}
          className="rounded-lg border border-white/[.1] bg-[#121212] px-3 py-2 text-sm text-zinc-100"
        >
          {accountTypes.map((t) => (
            <option key={t} value={t}>
              {t === "ALL" ? "All account types" : t}
            </option>
          ))}
        </select>
        <select
          value={symbolFilter}
          onChange={(e) => setSymbolFilter(e.target.value)}
          className="rounded-lg border border-white/[.1] bg-[#121212] px-3 py-2 text-sm text-zinc-100"
        >
          {symbols.map((s) => (
            <option key={s} value={s}>
              {s === "ALL" ? "All symbols" : s}
            </option>
          ))}
        </select>
        <select
          value={sideFilter}
          onChange={(e) =>
            setSideFilter(e.target.value as "ALL" | "long" | "short")
          }
          className="rounded-lg border border-white/[.1] bg-[#121212] px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All sides</option>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
        <select
          value={pnlFilter}
          onChange={(e) =>
            setPnlFilter(e.target.value as "ALL" | "profit" | "loss")
          }
          className="rounded-lg border border-white/[.1] bg-[#121212] px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All PnL</option>
          <option value="profit">Profit only</option>
          <option value="loss">Loss only</option>
        </select>
        <button
          type="button"
          onClick={exportCurrent}
          className="rounded-lg border border-white/[.12] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/[.05]"
        >
          Export CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-white/[.08] pb-px">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-t-lg px-3 py-2 text-[12px] font-semibold transition ${
              tab === t.id
                ? "bg-white/[.08] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t.label}
            <span className="ms-1.5 font-mono text-zinc-500">{t.count}</span>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="max-h-[min(72vh,900px)] overflow-auto">
          {tab === "futures-open" || tab === "futures-closed" ? (
            <FuturesTable
              rows={tab === "futures-open" ? openFutures : closedFutures}
              closed={tab === "futures-closed"}
              ownerCell={ownerCell}
              totalPnl={tab === "futures-closed" ? report.realizedTotal : null}
            />
          ) : null}

          {tab === "spot-holdings" ? (
            <SpotHoldingsTable rows={filteredHoldings} />
          ) : null}

          {tab === "spot-trades" ? (
            <SpotTradesTable
              rows={filteredSpotTrades}
              ownerCell={ownerCell}
              totalUsdt={report.spotVolume}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "profit" | "loss";
}) {
  const valueClass =
    tone === "profit"
      ? "text-emerald-400"
      : tone === "loss"
        ? "text-rose-400"
        : "text-zinc-50";
  return (
    <div className="rounded-xl border border-white/[.1] bg-white/[.03] px-3 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </p>
      <p
        className={`mt-1 font-mono text-[15px] font-semibold tabular-nums tracking-tight ${valueClass}`}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1 truncate text-[11px] text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}

function FuturesTable({
  rows,
  closed,
  ownerCell,
  totalPnl,
}: {
  rows: Position[];
  closed: boolean;
  ownerCell: (userId: number, accountId: number) => React.ReactNode;
  totalPnl: number | null;
}) {
  if (rows.length === 0) {
    return (
      <p className="px-4 py-14 text-center text-sm text-zinc-500">
        No futures positions match.
      </p>
    );
  }
  return (
    <table className="w-full min-w-[1280px] text-left text-sm">
      <thead className="sticky top-0 z-10 border-b border-white/[.08] bg-[#121212] text-[11px] uppercase tracking-wide text-zinc-500">
        <tr>
          <th className="px-3 py-3 font-medium">ID</th>
          <th className="px-3 py-3 font-medium">Owner</th>
          <th className="px-3 py-3 font-medium">Symbol</th>
          <th className="px-3 py-3 font-medium">Side</th>
          <th className="px-3 py-3 font-medium text-end">Qty</th>
          <th className="px-3 py-3 font-medium text-end">Entry</th>
          <th className="px-3 py-3 font-medium text-end">Lev</th>
          <th className="px-3 py-3 font-medium text-end">Margin</th>
          <th className="px-3 py-3 font-medium text-end">Notional</th>
          {closed ? (
            <>
              <th className="px-3 py-3 font-medium text-end">Close</th>
              <th className="px-3 py-3 font-medium text-end">PnL (USDT)</th>
              <th className="px-3 py-3 font-medium text-end">ROI</th>
              <th className="px-3 py-3 font-medium">Duration</th>
            </>
          ) : (
            <>
              <th className="px-3 py-3 font-medium text-end">SL</th>
              <th className="px-3 py-3 font-medium text-end">TP</th>
              <th className="px-3 py-3 font-medium">Order</th>
            </>
          )}
          <th className="px-3 py-3 font-medium">Opened</th>
          <th className="px-3 py-3 font-medium">{closed ? "Closed" : "Updated"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const pnl = toNum(p.realizedPnl);
          const m = marginOf(p);
          const n = notionalOf(p);
          const roi = roiPct(p);
          return (
            <tr
              key={p.id}
              className="border-t border-white/[.06] hover:bg-white/[.02]"
            >
              <td className="px-3 py-3 font-mono text-[12px] text-zinc-500">
                #{p.id}
              </td>
              <td className="px-3 py-3">{ownerCell(p.userId, p.accountId)}</td>
              <td className="px-3 py-3 font-medium text-zinc-100">
                {p.symbol}
              </td>
              <td className="px-3 py-3">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    p.side === "long"
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-rose-500/15 text-rose-400"
                  }`}
                >
                  {p.side}
                </span>
              </td>
              <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-300">
                {fmtFull(p.quantity, 8)}
              </td>
              <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-300">
                {fmtFull(p.entryPrice, 8)}
              </td>
              <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-400">
                {p.leverage}x
              </td>
              <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-300">
                {fmtFull(m, 8)}
              </td>
              <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-400">
                {fmtFull(n, 8)}
              </td>
              {closed ? (
                <>
                  <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-400">
                    {p.closePrice != null ? fmtFull(p.closePrice, 8) : "—"}
                  </td>
                  <td
                    className={`px-3 py-3 text-end font-mono text-[13px] font-semibold tabular-nums ${
                      Number.isFinite(pnl) && pnl >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                    title={String(p.realizedPnl ?? "")}
                  >
                    {fmtSignedFull(p.realizedPnl, 8)}
                  </td>
                  <td
                    className={`px-3 py-3 text-end font-mono tabular-nums ${
                      Number.isFinite(roi) && roi >= 0
                        ? "text-emerald-400/90"
                        : "text-rose-400/90"
                    }`}
                  >
                    {fmtPct(roi, 4)}
                  </td>
                  <td className="px-3 py-3 text-[12px] text-zinc-500">
                    {durationLabel(p.createdAt, p.updatedAt)}
                  </td>
                </>
              ) : (
                <>
                  <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-500">
                    {p.stopLoss != null ? fmtFull(p.stopLoss, 8) : "—"}
                  </td>
                  <td className="px-3 py-3 text-end font-mono tabular-nums text-zinc-500">
                    {p.takeProfit != null ? fmtFull(p.takeProfit, 8) : "—"}
                  </td>
                  <td className="px-3 py-3 text-[11px] uppercase text-zinc-500">
                    {p.orderType}
                  </td>
                </>
              )}
              <td className="px-3 py-3 text-[12px] text-zinc-500">
                {fmtTime(p.createdAt)}
              </td>
              <td className="px-3 py-3 text-[12px] text-zinc-500">
                {fmtTime(p.updatedAt)}
              </td>
            </tr>
          );
        })}
      </tbody>
      {closed && totalPnl != null ? (
        <tfoot className="sticky bottom-0 border-t border-white/[.12] bg-[#141414]">
          <tr>
            <td
              colSpan={10}
              className="px-3 py-3 text-end text-[12px] font-semibold uppercase tracking-wide text-zinc-500"
            >
              Filtered total realized PnL
            </td>
            <td
              className={`px-3 py-3 text-end font-mono text-[14px] font-bold tabular-nums ${
                totalPnl >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {fmtSignedFull(totalPnl, 8)}
            </td>
            <td colSpan={4} />
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

function SpotHoldingsTable({ rows }: { rows: AdminSpotHoldingRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="px-4 py-14 text-center text-sm text-zinc-500">
        No spot holdings match.
      </p>
    );
  }
  return (
    <table className="w-full min-w-[720px] text-left text-sm">
      <thead className="sticky top-0 z-10 border-b border-white/[.08] bg-[#121212] text-[11px] uppercase tracking-wide text-zinc-500">
        <tr>
          <th className="px-4 py-3 font-medium">Owner</th>
          <th className="px-4 py-3 font-medium">Asset</th>
          <th className="px-4 py-3 font-medium text-end">Amount</th>
          <th className="px-4 py-3 font-medium">Account</th>
          <th className="px-4 py-3 font-medium">Updated</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((h) => (
          <tr
            key={h.id}
            className="border-t border-white/[.06] hover:bg-white/[.02]"
          >
            <td className="px-4 py-3">
              <div className="text-[13px] text-zinc-100">
                {h.userEmail ?? h.userName ?? `user #${h.userId}`}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                uid {h.userId} ·{" "}
                <Link
                  href={`/adminpanel/accounts/${h.accountId}/wallet-log`}
                  className="text-brand-400 hover:underline"
                >
                  acct #{h.accountId}
                </Link>
              </div>
            </td>
            <td className="px-4 py-3 font-semibold text-zinc-100">{h.asset}</td>
            <td className="px-4 py-3 text-end font-mono tabular-nums text-zinc-300">
              {fmtFull(h.amount, 8)}
            </td>
            <td className="px-4 py-3 text-[12px] text-zinc-400">
              {h.accountLabel ?? "—"}
              {h.accountType ? (
                <span className="ms-1.5 rounded bg-white/[0.06] px-1.5 py-px text-[10px] uppercase text-zinc-500">
                  {h.accountType}
                </span>
              ) : null}
            </td>
            <td className="px-4 py-3 text-[12px] text-zinc-500">
              {fmtTime(h.updatedAt)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SpotTradesTable({
  rows,
  ownerCell,
  totalUsdt,
}: {
  rows: AdminSpotTradeRow[];
  ownerCell: (userId: number, accountId: number) => React.ReactNode;
  totalUsdt: number;
}) {
  if (rows.length === 0) {
    return (
      <p className="px-4 py-14 text-center text-sm text-zinc-500">
        No spot trades match.
      </p>
    );
  }
  return (
    <table className="w-full min-w-[960px] text-left text-sm">
      <thead className="sticky top-0 z-10 border-b border-white/[.08] bg-[#121212] text-[11px] uppercase tracking-wide text-zinc-500">
        <tr>
          <th className="px-4 py-3 font-medium">ID</th>
          <th className="px-4 py-3 font-medium">Owner</th>
          <th className="px-4 py-3 font-medium">Side</th>
          <th className="px-4 py-3 font-medium">Asset</th>
          <th className="px-4 py-3 font-medium text-end">Base qty</th>
          <th className="px-4 py-3 font-medium text-end">USDT</th>
          <th className="px-4 py-3 font-medium text-end">Fill</th>
          <th className="px-4 py-3 font-medium">When</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => {
          const buy = t.type === "spot_buy";
          return (
            <tr
              key={t.id}
              className="border-t border-white/[.06] hover:bg-white/[.02]"
            >
              <td className="px-4 py-3 font-mono text-[12px] text-zinc-500">
                #{t.id}
              </td>
              <td className="px-4 py-3">{ownerCell(t.userId, t.accountId)}</td>
              <td className="px-4 py-3">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    buy
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-rose-500/15 text-rose-400"
                  }`}
                >
                  {buy ? "buy" : "sell"}
                </span>
              </td>
              <td className="px-4 py-3 font-medium text-zinc-100">
                {t.baseAsset ?? t.symbol ?? "—"}
              </td>
              <td className="px-4 py-3 text-end font-mono tabular-nums text-zinc-300">
                {t.baseAmount != null ? fmtFull(t.baseAmount, 8) : "—"}
              </td>
              <td className="px-4 py-3 text-end font-mono tabular-nums text-zinc-300">
                {fmtFull(t.amount, 8)}
              </td>
              <td className="px-4 py-3 text-end font-mono tabular-nums text-zinc-400">
                {t.fillPrice != null ? fmtFull(t.fillPrice, 8) : "—"}
              </td>
              <td className="px-4 py-3 text-[12px] text-zinc-500">
                {fmtTime(t.createdAt)}
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot className="sticky bottom-0 border-t border-white/[.12] bg-[#141414]">
        <tr>
          <td
            colSpan={5}
            className="px-4 py-3 text-end text-[12px] font-semibold uppercase tracking-wide text-zinc-500"
          >
            Filtered USDT volume
          </td>
          <td className="px-4 py-3 text-end font-mono text-[14px] font-bold tabular-nums text-zinc-100">
            {fmtFull(totalUsdt, 8)}
          </td>
          <td colSpan={2} />
        </tr>
      </tfoot>
    </table>
  );
}
