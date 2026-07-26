"use client";

import { useState } from "react";
import type { ExchangeOpView, LedgerEntryView } from "@/lib/dal";

type Tab = "ledger" | "exchange";

export function AccountingPanel({
  ledger,
  exchangeOps,
}: {
  ledger: LedgerEntryView[];
  exchangeOps: ExchangeOpView[];
}) {
  const [tab, setTab] = useState<Tab>("ledger");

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
              {ledger.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    No ledger entries yet.
                  </td>
                </tr>
              )}
              {ledger.map((e) => {
                const pnl =
                  e.meta && typeof e.meta.realizedPnlUsd === "number"
                    ? e.meta.realizedPnlUsd
                    : e.meta?.realizedPnlUsd != null
                      ? Number(e.meta.realizedPnlUsd)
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
                        <div className="truncate max-w-[140px]" title={e.externalTxId}>
                          {e.externalTxId.slice(0, 18)}…
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-zinc-500">
                      {pnl != null && Number.isFinite(pnl) ? (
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
              {exchangeOps.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    No exchange ops yet. Transfers and futures trades will
                    appear here.
                  </td>
                </tr>
              )}
              {exchangeOps.map((o) => (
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
                    className="px-3 py-2 font-mono text-[11px] text-zinc-500 max-w-[160px] truncate"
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
    </section>
  );
}
