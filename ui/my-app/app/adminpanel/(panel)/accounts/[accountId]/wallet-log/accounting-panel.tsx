"use client";

import { useEffect, useMemo, useState } from "react";
import type { ExchangeOpView, LedgerEntryView } from "@/lib/dal";

type Tab = "ledger" | "exchange";

const PAGE_SIZES = [10, 25, 50, 100] as const;

function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPage,
  onPageSize,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPage: (p: number) => void;
  onPageSize: (n: (typeof PAGE_SIZES)[number]) => void;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
      <span>
        {from}–{to} of {total}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          <span>Per page</span>
          <select
            value={pageSize}
            onChange={(e) =>
              onPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number])
            }
            className="rounded-md border border-white/[.12] bg-[#09090b] px-2 py-1 text-zinc-300"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="rounded-md border border-white/[.12] px-2.5 py-1 text-zinc-300 hover:bg-white/[.06] disabled:opacity-40"
        >
          Prev
        </button>
        <span className="tabular-nums text-zinc-400">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="rounded-md border border-white/[.12] px-2.5 py-1 text-zinc-300 hover:bg-white/[.06] disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function AccountingPanel({
  ledger,
  exchangeOps,
}: {
  ledger: LedgerEntryView[];
  exchangeOps: ExchangeOpView[];
}) {
  const [tab, setTab] = useState<Tab>("ledger");
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [dirFilter, setDirFilter] = useState<"ALL" | "credit" | "debit">("ALL");
  const [opFilter, setOpFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(25);
  const [page, setPage] = useState(1);

  const ledgerTypes = useMemo(() => {
    const s = new Set(ledger.map((e) => e.type).filter(Boolean));
    return ["ALL", ...[...s].sort()];
  }, [ledger]);

  const exchangeOpsList = useMemo(() => {
    const s = new Set(exchangeOps.map((o) => `${o.venue}/${o.op}`));
    return ["ALL", ...[...s].sort()];
  }, [exchangeOps]);

  const exchangeStatuses = useMemo(() => {
    const s = new Set(exchangeOps.map((o) => o.status).filter(Boolean));
    return ["ALL", ...[...s].sort()];
  }, [exchangeOps]);

  const filteredLedger = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ledger.filter((e) => {
      if (typeFilter !== "ALL" && e.type !== typeFilter) return false;
      if (dirFilter !== "ALL" && e.direction !== dirFilter) return false;
      if (!needle) return true;
      const hay = [
        e.id,
        e.type,
        e.direction,
        e.amount,
        e.currency,
        e.balanceAfter,
        e.refTable,
        e.refId,
        e.externalTxId,
        e.meta ? JSON.stringify(e.meta) : "",
        new Date(e.createdAt).toLocaleString(),
      ]
        .filter((x) => x != null && x !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [ledger, q, typeFilter, dirFilter]);

  const filteredOps = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exchangeOps.filter((o) => {
      const key = `${o.venue}/${o.op}`;
      if (opFilter !== "ALL" && key !== opFilter) return false;
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (!needle) return true;
      const hay = [
        o.id,
        o.venue,
        o.op,
        o.side,
        o.amount,
        o.leverage,
        o.notional,
        o.externalId,
        o.status,
        o.betId,
        o.realizedPnl,
        new Date(o.createdAt).toLocaleString(),
      ]
        .filter((x) => x != null && x !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [exchangeOps, q, opFilter, statusFilter]);

  const rows = tab === "ledger" ? filteredLedger : filteredOps;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [tab, q, typeFilter, dirFilter, opFilter, statusFilter, pageSize]);

  useEffect(() => {
    setPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = rows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  return (
    <section className="mb-8 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">Accounting</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Ledger movements and Toobit exchange ops for this account.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-white/[.12] p-0.5">
          <button
            type="button"
            onClick={() => setTab("ledger")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === "ledger"
                ? "bg-white/[.1] text-zinc-50"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Ledger ({ledger.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("exchange")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === "exchange"
                ? "bg-white/[.1] text-zinc-50"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Exchange ops ({exchangeOps.length})
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            tab === "ledger"
              ? "Search type, note, tx, amount…"
              : "Search op, status, external id…"
          }
          className="h-9 min-w-[180px] flex-1 rounded-lg border border-white/[.12] bg-[#09090b] px-3 text-sm text-zinc-200 outline-none focus:border-indigo-500/50"
        />
        {tab === "ledger" ? (
          <>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
            >
              {ledgerTypes.map((t) => (
                <option key={t} value={t}>
                  {t === "ALL" ? "All types" : t}
                </option>
              ))}
            </select>
            <select
              value={dirFilter}
              onChange={(e) =>
                setDirFilter(e.target.value as "ALL" | "credit" | "debit")
              }
              className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
            >
              <option value="ALL">All dirs</option>
              <option value="credit">credit</option>
              <option value="debit">debit</option>
            </select>
          </>
        ) : (
          <>
            <select
              value={opFilter}
              onChange={(e) => setOpFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
            >
              {exchangeOpsList.map((t) => (
                <option key={t} value={t}>
                  {t === "ALL" ? "All ops" : t}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
            >
              {exchangeStatuses.map((t) => (
                <option key={t} value={t}>
                  {t === "ALL" ? "All status" : t}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {tab === "ledger" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-white/[.04] text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Dir</th>
                <th className="px-3 py-2 font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Balance after</th>
                <th className="px-3 py-2 font-medium">Ref / Tx</th>
                <th className="px-3 py-2 font-medium">Meta</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    {ledger.length === 0
                      ? "No ledger entries yet."
                      : "No rows match filters."}
                  </td>
                </tr>
              )}
              {(pageRows as LedgerEntryView[]).map((e) => {
                const pnl =
                  e.meta && typeof e.meta.realizedPnlUsd === "number"
                    ? e.meta.realizedPnlUsd
                    : e.meta?.realizedPnlUsd != null
                      ? Number(e.meta.realizedPnlUsd)
                      : null;
                const note =
                  e.meta && typeof e.meta.note === "string"
                    ? e.meta.note
                    : null;
                return (
                  <tr
                    key={e.id}
                    className="border-t border-white/[.06] text-zinc-200"
                  >
                    <td className="px-3 py-2 text-xs text-zinc-400">
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-white/[.06] px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
                        {e.type}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          e.direction === "credit"
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }
                      >
                        {e.direction}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {Number(e.amount).toFixed(4)} {e.currency}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-zinc-400">
                      {e.balanceAfter != null
                        ? Number(e.balanceAfter).toFixed(4)
                        : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                      {e.refTable
                        ? `${e.refTable}#${e.refId ?? "?"}`
                        : "—"}
                      {e.externalTxId ? (
                        <div
                          className="max-w-[140px] truncate"
                          title={e.externalTxId}
                        >
                          {e.externalTxId.slice(0, 18)}…
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-zinc-500">
                      {note ? (
                        <span title={note} className="line-clamp-2">
                          {note}
                        </span>
                      ) : pnl != null && Number.isFinite(pnl) ? (
                        <span
                          className={
                            pnl >= 0 ? "text-emerald-400" : "text-rose-400"
                          }
                        >
                          PnL {pnl >= 0 ? "+" : ""}
                          {pnl.toFixed(4)}
                        </span>
                      ) : e.meta?.exitReason ? (
                        String(e.meta.exitReason)
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-white/[.04] text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Op</th>
                <th className="px-3 py-2 font-medium">Side</th>
                <th className="px-3 py-2 font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Lev / Notional</th>
                <th className="px-3 py-2 font-medium">External</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    {exchangeOps.length === 0
                      ? "No exchange ops yet. Transfers and futures trades will appear here."
                      : "No rows match filters."}
                  </td>
                </tr>
              )}
              {(pageRows as ExchangeOpView[]).map((o) => (
                <tr
                  key={o.id}
                  className="border-t border-white/[.06] text-zinc-200"
                >
                  <td className="px-3 py-2 text-xs text-zinc-400">
                    {new Date(o.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-medium text-violet-300">
                      {o.venue}/{o.op}
                    </span>
                    {o.betId != null && (
                      <span className="ml-1 text-[10px] text-zinc-500">
                        bet#{o.betId}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">{o.side ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {o.amount != null ? Number(o.amount).toFixed(4) : "—"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-zinc-400">
                    {o.leverage != null ? `${o.leverage}x` : "—"}
                    {o.notional != null
                      ? ` · $${Number(o.notional).toFixed(2)}`
                      : ""}
                  </td>
                  <td
                    className="max-w-[160px] truncate px-3 py-2 font-mono text-[11px] text-zinc-500"
                    title={o.externalId ?? undefined}
                  >
                    {o.externalId ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-xs text-zinc-400">
                    {o.status}
                    {o.realizedPnl != null && (
                      <span
                        className={`ml-1 ${
                          Number(o.realizedPnl) >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        ({Number(o.realizedPnl) >= 0 ? "+" : ""}
                        {Number(o.realizedPnl).toFixed(2)})
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar
        page={safePage}
        totalPages={totalPages}
        total={rows.length}
        pageSize={pageSize}
        onPage={setPage}
        onPageSize={setPageSize}
      />
    </section>
  );
}
