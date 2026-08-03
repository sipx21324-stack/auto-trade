"use client";

import { useEffect, useMemo, useState } from "react";
import type { WalletDepositView } from "@/lib/dal";
import {
  DEPOSIT_NETWORKS,
  EXPLORER_ADDRESS_URL,
  EXPLORER_TX_URL,
  NETWORK_CODE,
  NETWORK_STYLES,
  formatUsdt,
  resolveDepositNetwork,
  truncateAddress,
  type DepositNetwork,
} from "@/lib/networks";

const PAGE_SIZES = [10, 25, 50, 100] as const;

function NetworkBadge({ network }: { network: DepositNetwork }) {
  const styles = NETWORK_STYLES[network];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles.badge}`}
    >
      {NETWORK_CODE[network]}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-yellow-500/15 text-yellow-300",
    credited: "bg-emerald-500/15 text-emerald-300",
    ignored: "bg-zinc-500/15 text-zinc-400",
  };
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status] ?? styles.pending}`}
    >
      {status}
    </span>
  );
}

export function DepositsPanel({ deposits }: { deposits: WalletDepositView[] }) {
  const [q, setQ] = useState("");
  const [networkFilter, setNetworkFilter] = useState<"ALL" | DepositNetwork>(
    "ALL",
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(25);
  const [page, setPage] = useState(1);

  const statuses = useMemo(() => {
    const s = new Set(deposits.map((d) => d.status).filter(Boolean));
    return ["ALL", ...[...s].sort()];
  }, [deposits]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return deposits.filter((d) => {
      const network = resolveDepositNetwork(d.network);
      if (networkFilter !== "ALL" && network !== networkFilter) return false;
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (!needle) return true;
      const hay = [
        d.id,
        network,
        d.txId,
        d.address,
        d.amount,
        d.status,
        d.blockNumber,
        new Date(d.createdAt).toLocaleString(),
      ]
        .filter((x) => x != null && x !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [deposits, q, networkFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [q, networkFilter, statusFilter, pageSize]);

  useEffect(() => {
    setPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const from = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, filtered.length);

  return (
    <section className="mb-2">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-sm font-semibold text-zinc-300">
          On-chain deposits
          <span className="ml-2 font-normal text-zinc-500">
            ({filtered.length}
            {filtered.length !== deposits.length
              ? ` / ${deposits.length}`
              : ""}
            )
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tx, address…"
            className="h-9 w-44 rounded-lg border border-white/[.12] bg-[#09090b] px-3 text-sm text-zinc-200 outline-none focus:border-indigo-500/50 sm:w-56"
          />
          <select
            value={networkFilter}
            onChange={(e) =>
              setNetworkFilter(e.target.value as "ALL" | DepositNetwork)
            }
            className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
          >
            <option value="ALL">All networks</option>
            {DEPOSIT_NETWORKS.map((n) => (
              <option key={n} value={n}>
                {NETWORK_CODE[n]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-white/[.12] bg-[#09090b] px-2 text-xs text-zinc-300"
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s === "ALL" ? "All status" : s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Network</th>
              <th className="px-4 py-3 font-medium">TX Hash</th>
              <th className="px-4 py-3 font-medium">Address</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Block</th>
              <th className="px-4 py-3 font-medium">Detected at</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-zinc-500"
                >
                  {deposits.length === 0
                    ? "No deposits detected yet for this account."
                    : "No rows match filters."}
                </td>
              </tr>
            )}
            {pageRows.map((d) => {
              const network = resolveDepositNetwork(d.network);
              return (
                <tr
                  key={d.id}
                  className="border-t border-white/[.06] text-zinc-200"
                >
                  <td className="px-4 py-3">{d.id}</td>
                  <td className="px-4 py-3">
                    <NetworkBadge network={network} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <a
                      href={EXPLORER_TX_URL[network](d.txId)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-300 hover:underline"
                      title={d.txId}
                    >
                      {d.txId.slice(0, 16)}…
                    </a>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <a
                      href={EXPLORER_ADDRESS_URL[network](d.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-zinc-300 hover:text-indigo-300 hover:underline"
                      title={d.address}
                    >
                      {truncateAddress(d.address)}
                    </a>
                  </td>
                  <td className="px-4 py-3 font-medium text-emerald-300">
                    {formatUsdt(d.amount)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {Number(d.blockNumber).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {new Date(d.createdAt).toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <span>
            {from}–{to} of {filtered.length}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5">
              <span>Per page</span>
              <select
                value={pageSize}
                onChange={(e) =>
                  setPageSize(
                    Number(e.target.value) as (typeof PAGE_SIZES)[number],
                  )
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
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
              className="rounded-md border border-white/[.12] px-2.5 py-1 text-zinc-300 hover:bg-white/[.06] disabled:opacity-40"
            >
              Prev
            </button>
            <span className="tabular-nums text-zinc-400">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(safePage + 1)}
              className="rounded-md border border-white/[.12] px-2.5 py-1 text-zinc-300 hover:bg-white/[.06] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
