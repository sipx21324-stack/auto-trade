"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  aiCompleteCoins,
  enrichCoinIcons,
  fetchToobitSpotMarkets,
  syncBrokerMarkets,
  updateSpotAsset,
  type MatchStatus,
  type SpotMarketRow,
  type SpotMarketsPayload,
  type Venue,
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

function MatchPill({ status }: { status?: MatchStatus }) {
  const map: Record<MatchStatus, string> = {
    matched: "bg-emerald-500/15 text-emerald-300",
    toobit_only: "bg-sky-500/15 text-sky-300",
    bingx_only: "bg-amber-500/15 text-amber-200",
    mexc_only: "bg-rose-500/15 text-rose-300",
  };
  const label: Record<MatchStatus, string> = {
    matched: "Multi",
    toobit_only: "Toobit only",
    bingx_only: "BingX only",
    mexc_only: "MEXC only",
  };
  if (!status) return <span className="text-xs text-zinc-500">—</span>;
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${map[status]}`}>
      {label[status]}
    </span>
  );
}

export function ToobitSpotMarketsClient() {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [data, setData] = useState<SpotMarketsPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"ALL" | "TRADING" | "OTHER">("TRADING");
  const [quote, setQuote] = useState<"ALL" | string>("USDT");
  const [visibility, setVisibility] = useState<"ALL" | "VISIBLE" | "HIDDEN">(
    "ALL",
  );
  const [match, setMatch] = useState<"ALL" | MatchStatus>("ALL");

  function load() {
    start(async () => {
      setErr(null);
      const res = await fetchToobitSpotMarkets({ force: true });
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

  const assetRows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const byBase = new Map<string, SpotMarketRow>();
    for (const s of data?.symbols ?? []) {
      if (status === "TRADING" && s.status !== "TRADING") continue;
      if (status === "OTHER" && s.status === "TRADING") continue;
      if (quote !== "ALL" && s.quoteAsset !== quote) continue;
      const isVisible = s.visible !== false;
      if (visibility === "VISIBLE" && !isVisible) continue;
      if (visibility === "HIDDEN" && isVisible) continue;
      if (match !== "ALL" && s.matchStatus !== match) continue;
      if (needle) {
        const hay =
          `${s.symbol} ${s.baseAsset} ${s.displayName ?? ""} ${s.toobitSymbol ?? ""} ${s.bingxSymbol ?? ""} ${s.mexcSymbol ?? ""}`.toUpperCase();
        if (!hay.includes(needle)) continue;
      }
      const prev = byBase.get(s.baseAsset);
      if (!prev) {
        byBase.set(s.baseAsset, s);
        continue;
      }
      if (prev.quoteAsset !== "USDT" && s.quoteAsset === "USDT") {
        byBase.set(s.baseAsset, s);
      }
    }
    return [...byBase.values()].sort((a, b) =>
      a.baseAsset.localeCompare(b.baseAsset),
    );
  }, [data, q, status, quote, visibility, match]);

  async function syncNow() {
    setBusy("sync");
    setMsg(null);
    const res = await syncBrokerMarkets();
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setMsg(
      `Synced · matched ${res.data.matched} · toobit-only ${res.data.toobitOnly} · bingx-only ${res.data.bingxOnly} · mexc-only ${res.data.mexcOnly}`,
    );
    load();
  }

  async function setVenue(row: SpotMarketRow, preferredVenue: Venue) {
    setBusy(row.baseAsset);
    const res = await updateSpotAsset(row.baseAsset, { preferredVenue });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    load();
  }

  async function toggleVisible(row: SpotMarketRow) {
    const next = row.visible === false;
    setBusy(row.baseAsset);
    const res = await updateSpotAsset(row.baseAsset, { visible: next });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        symbols: prev.symbols.map((s) =>
          s.baseAsset === row.baseAsset ? { ...s, visible: next } : s,
        ),
      };
    });
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Spot markets · Toobit + BingX + MEXC
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            ادغام نمادهای همسان سه صرافی، تشخیص only-one، و انتخاب venue اجرای
            سفارش.
          </p>
          {data?.summary && (
            <p className="mt-2 text-xs text-zinc-500">
              Matched {data.summary.matched} · Toobit-only{" "}
              {data.summary.toobitOnly} · BingX-only {data.summary.bingxOnly} ·
              MEXC-only {data.summary.mexcOnly ?? 0}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void enrichCoinIcons(40).then(load)}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04]"
          >
            Enrich logos
          </button>
          <button
            type="button"
            onClick={() => void aiCompleteCoins(10).then(load)}
            className="rounded-lg border border-violet-400/30 bg-violet-400/10 px-3 py-1.5 text-xs text-violet-100"
          >
            AI complete
          </button>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={busy === "sync"}
            className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-100 disabled:opacity-50"
          >
            {busy === "sync" ? "Syncing…" : "Sync both exchanges"}
          </button>
          <button
            type="button"
            onClick={load}
            disabled={pending}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
          >
            {pending ? "Loading…" : "Refresh"}
          </button>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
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
        <select
          value={match}
          onChange={(e) => setMatch(e.target.value as typeof match)}
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All matches</option>
          <option value="matched">Matched (2+)</option>
          <option value="toobit_only">Toobit only</option>
          <option value="bingx_only">BingX only</option>
          <option value="mexc_only">MEXC only</option>
        </select>
        <select
          value={visibility}
          onChange={(e) =>
            setVisibility(e.target.value as typeof visibility)
          }
          className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
        >
          <option value="ALL">All listing</option>
          <option value="VISIBLE">Listed</option>
          <option value="HIDDEN">Hidden</option>
        </select>
      </div>

      {err && (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {err}
        </p>
      )}
      {msg && (
        <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {msg}
        </p>
      )}

      <p className="mb-2 text-xs text-zinc-500">
        Showing {assetRows.length} assets
        {data ? ` · ${data.count} pairs` : ""}
      </p>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="sticky top-0 bg-[#121212] text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-white/[.08]">
                <th className="px-4 py-3 font-medium">Asset</th>
                <th className="px-4 py-3 font-medium">Match</th>
                <th className="px-4 py-3 font-medium">Toobit</th>
                <th className="px-4 py-3 font-medium">BingX</th>
                <th className="px-4 py-3 font-medium">MEXC</th>
                <th className="px-4 py-3 font-medium">Exec venue</th>
                <th className="px-4 py-3 font-medium">Listing</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {assetRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    {pending ? "Loading…" : "No symbols match filters"}
                  </td>
                </tr>
              ) : (
                assetRows.map((s) => {
                  const name = s.displayName || s.baseAssetName || s.baseAsset;
                  const listed = s.visible !== false;
                  return (
                    <tr
                      key={`${s.baseAsset}-${s.quoteAsset}`}
                      className={`border-t border-white/[.05] text-zinc-200 transition hover:bg-white/[.03] ${
                        listed ? "" : "opacity-60"
                      }`}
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
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <MatchPill status={s.matchStatus} />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        {s.toobitSymbol ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        {s.bingxSymbol ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        {s.mexcSymbol ?? "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={s.preferredVenue ?? "auto"}
                          disabled={busy === s.baseAsset}
                          onChange={(e) =>
                            void setVenue(s, e.target.value as Venue)
                          }
                          className="rounded border border-white/[.12] bg-black/40 px-2 py-1 text-[11px] text-zinc-100"
                        >
                          <option value="auto">
                            Auto → {s.executionVenue ?? "—"}
                          </option>
                          <option value="toobit" disabled={!s.toobitSymbol}>
                            Toobit
                          </option>
                          <option value="bingx" disabled={!s.bingxSymbol}>
                            BingX
                          </option>
                          <option value="mexc" disabled={!s.mexcSymbol}>
                            MEXC
                          </option>
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          disabled={busy === s.baseAsset}
                          onClick={() => void toggleVisible(s)}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold disabled:opacity-50 ${
                            listed
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {listed ? "Listed" : "Hidden"}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            s.status === "TRADING"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-zinc-500/20 text-zinc-400"
                          }`}
                        >
                          {s.status || "—"}
                        </span>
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
