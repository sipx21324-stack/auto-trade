"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import type { Account, AccountType } from "@/lib/types";
import { DeleteButton } from "./account-form";

const PAGE_SIZES = [20, 50, 100] as const;

type SortKey = "id" | "label" | "type" | "balance" | "owner" | "active";
type SortDir = "asc" | "desc";

function typeTone(type: AccountType | string): string {
  switch (normalizeType(type)) {
    case "real":
      return "bg-rose-500/15 text-rose-300";
    case "prop":
      return "bg-sky-500/15 text-sky-300";
    case "autotrade":
      return "bg-violet-500/15 text-violet-300";
    case "copy":
      return "bg-fuchsia-500/15 text-fuchsia-300";
    default:
      return "bg-emerald-500/15 text-emerald-300";
  }
}

function normalizeType(type: AccountType | string | null | undefined): string {
  const raw = String(type ?? "demo").trim().toLowerCase();
  if (raw === "challenge") return "prop";
  if (!raw) return "demo";
  return raw;
}

function fmtBal(n: number | string, currency = "USDT") {
  const v = Number(n);
  if (!Number.isFinite(v)) return `— ${currency}`;
  return `${v.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
}

function cmp(a: string | number, b: string | number, dir: SortDir) {
  const mul = dir === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") {
    return (a - b) * mul;
  }
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  }) * mul;
}

export default function AccountsTableClient({
  accounts,
}: {
  accounts: Account[];
}) {
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [activeFilter, setActiveFilter] = useState<"ALL" | "yes" | "no">("ALL");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(20);
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const baseList = useMemo(() => accounts ?? [], [accounts]);

  const counts = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const a of baseList) {
      const key = normalizeType(a.type);
      acc[key] = (acc[key] ?? 0) + 1;
    }
    return acc;
  }, [baseList]);

  const typeOptions = useMemo(
    () => ["ALL", ...Object.keys(counts).sort()],
    [counts],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return baseList.filter((a) => {
      const t = normalizeType(a.type);
      if (typeFilter !== "ALL" && t !== typeFilter) return false;
      if (activeFilter === "yes" && !a.isActive) return false;
      if (activeFilter === "no" && a.isActive) return false;
      if (!needle) return true;
      const hay = [
        a.id,
        a.label,
        a.type,
        t,
        a.currency,
        a.userId,
        a.user?.email,
        a.user?.name,
        a.balance,
      ]
        .filter((x) => x != null && x !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [baseList, q, typeFilter, activeFilter]);

  const sorted = useMemo(() => {
    const rows = [...filtered];
    rows.sort((a, b) => {
      switch (sortKey) {
        case "id":
          return cmp(a.id, b.id, sortDir);
        case "label":
          return cmp(a.label ?? "", b.label ?? "", sortDir);
        case "type":
          return cmp(normalizeType(a.type), normalizeType(b.type), sortDir);
        case "balance":
          return cmp(Number(a.balance) || 0, Number(b.balance) || 0, sortDir);
        case "owner":
          return cmp(
            a.user?.email ?? String(a.userId),
            b.user?.email ?? String(b.userId),
            sortDir,
          );
        case "active":
          return cmp(a.isActive ? 1 : 0, b.isActive ? 1 : 0, sortDir);
        default:
          return 0;
      }
    });
    return rows;
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));

  useEffect(() => {
    setPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = sorted.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const filteredLedger = filtered.reduce(
    (sum, a) => sum + (Number(a.balance) || 0),
    0,
  );

  function setType(next: string) {
    setTypeFilter(next);
    setPage(1);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "id" || key === "balance" ? "desc" : "asc");
    }
    setPage(1);
  }

  function SortHead({
    col,
    children,
    className = "",
  }: {
    col: SortKey;
    children: ReactNode;
    className?: string;
  }) {
    const active = sortKey === col;
    const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th className={`px-4 py-3 font-medium ${className}`}>
        <button
          type="button"
          onClick={() => toggleSort(col)}
          className={`inline-flex items-center gap-1.5 transition hover:text-zinc-200 ${
            active ? "text-amber-200" : "text-zinc-500"
          }`}
        >
          {children}
          <Icon className="h-3.5 w-3.5 opacity-80" />
        </button>
      </th>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs text-zinc-400">
          <button
            type="button"
            onClick={() => {
              setTypeFilter("ALL");
              setActiveFilter("ALL");
              setQ("");
              setPage(1);
            }}
            className={`rounded-lg border px-2.5 py-1 transition ${
              typeFilter === "ALL" && activeFilter === "ALL" && !q.trim()
                ? "border-amber-400/40 bg-amber-400/15 text-amber-100"
                : "border-white/[.08] bg-white/[.03] hover:border-white/[.16]"
            }`}
          >
            {baseList.length} total
          </button>
          {Object.entries(counts).map(([k, n]) => (
            <button
              key={k}
              type="button"
              onClick={() => setType(typeFilter === k ? "ALL" : k)}
              className={`rounded-lg border px-2.5 py-1 capitalize transition ${
                typeFilter === k
                  ? "border-amber-400/40 bg-amber-400/15 text-amber-100"
                  : "border-white/[.08] bg-white/[.03] hover:border-white/[.16]"
              }`}
            >
              {k}: {n}
            </button>
          ))}
        </div>
        <p className="font-mono text-xs tabular-nums text-zinc-400">
          Filtered ledger{" "}
          <span className="font-semibold text-zinc-200">
            {fmtBal(filteredLedger)}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search id, label, email, user…"
            className="w-full rounded-lg border border-white/[.12] bg-black/30 py-2 pe-3 ps-9 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-amber-400/40"
          />
        </label>
        <select
          value={typeFilter}
          onChange={(e) => setType(e.target.value)}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          {typeOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt === "ALL" ? "All types" : opt}
            </option>
          ))}
        </select>
        <select
          value={activeFilter}
          onChange={(e) => {
            setActiveFilter(e.target.value as "ALL" | "yes" | "no");
            setPage(1);
          }}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All status</option>
          <option value="yes">Active only</option>
          <option value="no">Inactive only</option>
        </select>
        <select
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number]);
            setPage(1);
          }}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n} / page
            </option>
          ))}
        </select>
      </div>

      <p className="text-xs text-zinc-500">
        Showing {pageRows.length} of {sorted.length}
        {sorted.length !== baseList.length
          ? ` (filtered from ${baseList.length})`
          : ""}
        {typeFilter !== "ALL" ? ` · type=${typeFilter}` : ""}
      </p>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="overflow-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-[#121212] text-[11px] uppercase tracking-wide">
              <tr className="border-b border-white/[.08]">
                <SortHead col="id">ID</SortHead>
                <SortHead col="label">Account</SortHead>
                <SortHead col="type">Type</SortHead>
                <SortHead col="balance">Balance</SortHead>
                <SortHead col="owner">Owner</SortHead>
                <SortHead col="active">Active</SortHead>
                <th className="px-4 py-3 font-medium text-zinc-500" />
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-zinc-500"
                  >
                    No accounts match filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((a) => {
                  const href = `/adminpanel/accounts/${a.id}/wallet-log`;
                  const t = normalizeType(a.type);
                  return (
                    <tr
                      key={a.id}
                      className="border-t border-white/[.06] text-zinc-200 transition hover:bg-white/[.03]"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={href}
                          className="font-mono text-zinc-400 hover:text-zinc-200"
                        >
                          #{a.id}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <Link href={href} className="block min-w-0">
                          <span className="font-medium text-zinc-50">
                            {a.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-zinc-500">
                            {a.currency}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setType(typeFilter === t ? "ALL" : t)}
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${typeTone(a.type)}`}
                          title={`Filter ${t}`}
                        >
                          {t}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-zinc-100">
                        <Link href={href}>{fmtBal(a.balance, a.currency)}</Link>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href="/adminpanel/users"
                          className="text-indigo-300 hover:underline"
                        >
                          #{a.userId}
                        </Link>
                        <span className="mt-0.5 block truncate text-[11px] text-zinc-500">
                          {a.user?.email ?? a.user?.name ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {a.isActive ? (
                          <span className="text-emerald-400">●</span>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={href}
                            className="rounded-lg border border-white/[.12] px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/[.05]"
                          >
                            Log
                          </Link>
                          <DeleteButton id={a.id} />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">
          Page {safePage} of {totalPages}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[.05] disabled:opacity-40"
          >
            Previous
          </button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => {
                if (totalPages <= 7) return true;
                if (p === 1 || p === totalPages) return true;
                return Math.abs(p - safePage) <= 1;
              })
              .reduce<(number | "…")[]>((acc, p, idx, arr) => {
                if (idx > 0) {
                  const prev = arr[idx - 1];
                  if (typeof prev === "number" && p - prev > 1) acc.push("…");
                }
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === "…" ? (
                  <span key={`e-${i}`} className="px-1 text-xs text-zinc-600">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`min-w-8 rounded-lg px-2 py-1.5 text-xs transition ${
                      p === safePage
                        ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/40"
                        : "border border-white/[.12] text-zinc-300 hover:bg-white/[.05]"
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}
          </div>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[.05] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
