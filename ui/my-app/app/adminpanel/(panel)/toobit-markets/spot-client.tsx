"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  fetchToobitSpotMarkets,
  type SpotMarketRow,
  type SpotMarketsPayload,
} from "../toobit-markets/actions";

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

export function ToobitSpotMarketsClient() {
  const [pending, start] = useTransition();
  const [data, setData] = useState<SpotMarketsPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"ALL" | "TRADING" | "OTHER">("TRADING");
  const [quote, setQuote] = useState<"ALL" | string>("USDT");

  function load() {
    start(async () => {
      setErr(null);
      const res = await fetchToobitSpotMarkets();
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

  const quotes = useMemo(() => {
    const set = new Set<string>();
    for (const s of data?.symbols ?? []) {
      if (s.quoteAsset) set.add(s.quoteAsset);
    }
    return ["ALL", ...[...set].sort()];
  }, [data]);

  /** One row per base asset (prefer USDT pair when present). */
  const assetRows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const byBase = new Map<string, SpotMarketRow>();
    for (const s of data?.symbols ?? []) {
      if (status === "TRADING" && s.status !== "TRADING") continue;
      if (status === "OTHER" && s.status === "TRADING") continue;
      if (quote !== "ALL" && s.quoteAsset !== quote) continue;
      if (needle) {
        const hay =
          `${s.symbol} ${s.baseAsset} ${s.baseAssetName} ${s.displayName ?? ""}`.toUpperCase();
        if (!hay.includes(needle)) continue;
      }
      const prev = byBase.get(s.baseAsset);
      if (!prev) {
        byBase.set(s.baseAsset, s);
        continue;
      }
      // Prefer USDT quote as the representative pair
      if (prev.quoteAsset !== "USDT" && s.quoteAsset === "USDT") {
        byBase.set(s.baseAsset, s);
      }
    }
    return [...byBase.values()].sort((a, b) =>
      a.baseAsset.localeCompare(b.baseAsset),
    );
  }, [data, q, status, quote]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Toobit Spot markets
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Click an asset to edit name, logo, and details. Logos without a CDN
            match show initials until you upload/set a URL.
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

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search symbol / base…"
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
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          {quotes.map((x) => (
            <option key={x} value={x}>
              {x === "ALL" ? "All quotes" : `Quote ${x}`}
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
        Showing {assetRows.length} assets
        {data ? ` · ${data.count} pairs` : ""}
      </p>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="sticky top-0 bg-[#121212] text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-white/[.08]">
                <th className="px-4 py-3 font-medium">Asset</th>
                <th className="px-4 py-3 font-medium">Pair</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Logo</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {assetRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    {pending ? "Loading…" : "No symbols match filters"}
                  </td>
                </tr>
              ) : (
                assetRows.map((s) => {
                  const name =
                    s.displayName || s.baseAssetName || s.baseAsset;
                  return (
                    <tr
                      key={s.baseAsset}
                      className="border-t border-white/[.05] text-zinc-200 transition hover:bg-white/[.03]"
                    >
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/adminpanel/toobit-spot/${encodeURIComponent(s.baseAsset)}`}
                          className="flex items-center gap-3"
                        >
                          <AssetIcon url={s.iconUrl} label={s.baseAsset} />
                          <span>
                            <span className="block font-medium text-zinc-50">
                              {s.baseAsset}
                            </span>
                            <span className="block text-xs text-zinc-500">
                              {name}
                              {s.hasCustomName ? (
                                <span className="ms-1 text-emerald-400/80">
                                  · edited
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-zinc-300">
                        {s.symbol}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={s.status} />
                      </td>
                      <td className="px-4 py-2.5 text-xs text-zinc-400">
                        {s.hasCustomIcon
                          ? "custom"
                          : s.iconUrl
                            ? "CDN"
                            : "missing"}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <Link
                          href={`/adminpanel/toobit-spot/${encodeURIComponent(s.baseAsset)}`}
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

function StatusPill({ status }: { status: string }) {
  const ok = status === "TRADING";
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
        ok
          ? "bg-emerald-500/15 text-emerald-300"
          : "bg-zinc-500/20 text-zinc-400"
      }`}
    >
      {status || "—"}
    </span>
  );
}
