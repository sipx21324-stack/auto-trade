"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  fetchToobitFuturesMarkets,
  type FuturesMarketRow,
  type FuturesMarketsPayload,
} from "./actions";

const ASSET_TABS = [
  { id: "ALL", label: "All" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "metal", label: "Metal" },
  { id: "stock", label: "Stock" },
  { id: "index", label: "Index" },
  { id: "commodity", label: "Commodity" },
] as const;

function AssetIcon({
  url,
  label,
}: {
  url?: string | null;
  label: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) {
    return (
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-400">
        {label.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className="h-8 w-8 shrink-0 rounded-full bg-white/[0.04] object-cover"
      onError={() => setBroken(true)}
    />
  );
}

export function ToobitFuturesMarketsClient() {
  const [pending, start] = useTransition();
  const [data, setData] = useState<FuturesMarketsPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [assetClass, setAssetClass] =
    useState<(typeof ASSET_TABS)[number]["id"]>("ALL");
  const [status, setStatus] = useState<"ALL" | "TRADING" | "OTHER">("TRADING");
  const [category, setCategory] = useState<string>("ALL");

  function load() {
    start(async () => {
      setErr(null);
      const res = await fetchToobitFuturesMarkets();
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setData(res.data);
    });
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return (data?.contracts ?? []).filter((c) => {
      if (assetClass !== "ALL" && c.assetClass !== assetClass) return false;
      if (status === "TRADING" && c.status !== "TRADING") return false;
      if (status === "OTHER" && c.status === "TRADING") return false;
      if (category !== "ALL" && !c.categories.includes(category)) return false;
      if (!needle) return true;
      const name = (c.displayName ?? "").toUpperCase();
      return (
        c.symbol.includes(needle) ||
        c.underlying.toUpperCase().includes(needle) ||
        c.index.toUpperCase().includes(needle) ||
        name.includes(needle)
      );
    });
  }, [data, q, assetClass, status, category]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Toobit Futures markets
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Click a contract to edit name, logo, and details. Custom logos are
            kept across exchange syncs.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={pending}
          className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
        >
          {pending ? "Loading…" : "Refresh"}
        </button>
      </header>

      {data?.assetClasses && (
        <div className="mb-4 flex flex-wrap gap-2">
          {ASSET_TABS.map((tab) => {
            const n =
              tab.id === "ALL"
                ? data.count
                : data.assetClasses[tab.id] ?? 0;
            const active = assetClass === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAssetClass(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/40"
                    : "bg-white/[.04] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-[10px] opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search symbol / underlying…"
          className="min-w-[200px] flex-1 rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All statuses</option>
          <option value="TRADING">TRADING</option>
          <option value="OTHER">Non-trading</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All categories</option>
          {(data?.categories ?? []).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {err && (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {err}
        </p>
      )}

      <p className="mb-2 text-xs text-zinc-500">
        Showing {rows.length}
        {data ? ` of ${data.count}` : ""}
      </p>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="sticky top-0 bg-[#121212] text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-white/[.08]">
                <th className="px-4 py-3 font-medium">Contract</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Quote</th>
                <th className="px-4 py-3 font-medium">Logo</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    {pending ? "Loading…" : "No contracts match filters"}
                  </td>
                </tr>
              ) : (
                rows.map((c: FuturesMarketRow) => {
                  const label = c.displayName || c.underlying || c.symbol;
                  const href = `/adminpanel/toobit-futures/${encodeURIComponent(c.symbol)}`;
                  return (
                    <tr
                      key={c.symbol}
                      className="border-t border-white/[.05] text-zinc-200 transition hover:bg-white/[.03]"
                    >
                      <td className="px-4 py-2.5">
                        <Link href={href} className="flex items-center gap-3">
                          <AssetIcon
                            url={c.iconUrl}
                            label={c.underlying || c.symbol}
                          />
                          <span>
                            <span className="block font-mono text-xs font-medium text-zinc-50">
                              {c.symbol}
                            </span>
                            <span className="block text-xs text-zinc-500">
                              {label}
                              {c.hasCustomName ? (
                                <span className="ms-1 text-emerald-400/80">
                                  · edited
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <ClassPill assetClass={c.assetClass} />
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400">
                        {c.quoteAsset}
                        {c.inverse ? " · inv" : ""}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-zinc-400">
                        {c.hasCustomIcon
                          ? "custom"
                          : c.iconUrl
                            ? "CDN"
                            : "missing"}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            c.status === "TRADING"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-zinc-500/20 text-zinc-400"
                          }`}
                        >
                          {c.status || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <Link
                          href={href}
                          className="rounded-lg border border-white/[.12] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/[.05]"
                        >
                          Edit
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

function ClassPill({ assetClass }: { assetClass: string }) {
  const colors: Record<string, string> = {
    crypto: "bg-sky-500/15 text-sky-300",
    forex: "bg-violet-500/15 text-violet-300",
    metal: "bg-amber-500/15 text-amber-200",
    stock: "bg-emerald-500/15 text-emerald-300",
    index: "bg-rose-500/15 text-rose-300",
    commodity: "bg-orange-500/15 text-orange-200",
  };
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
        colors[assetClass] ?? "bg-zinc-500/20 text-zinc-400"
      }`}
    >
      {assetClass}
    </span>
  );
}
