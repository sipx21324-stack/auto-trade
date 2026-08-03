"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeletons";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { headingFontClass } from "@/lib/typography";
import { cn } from "@/lib/utils";

const FAV_KEY = "celorax.spot.favorites";
const PAGE_SIZE = 40;
const QUOTE_PRIORITY = ["USDT", "BTC", "ETH", "USDC", "BNB"];

type SpotMarketRow = {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  baseAssetName: string;
  quoteAssetName: string;
  allowMargin: boolean;
  displayName?: string;
  iconUrl?: string | null;
};

type SpotMarketsPayload = {
  count: number;
  serverTime: number | null;
  symbols: SpotMarketRow[];
};

type ToobitTicker = {
  symbol: string;
  last: number;
  change24hPct: number;
  high?: number;
  low?: number;
  volumeQuote?: number;
};

type DisplayRow = SpotMarketRow & {
  last: number | null;
  change24h: number | null;
  volumeQuote: number | null;
  high: number | null;
  low: number | null;
};

type SortKey = "name" | "price" | "change" | "vol" | "range";
type SortDir = "asc" | "desc";
type PerfFilter = "ALL" | "GAINERS" | "LOSERS" | "FAVS";

function isSpotSymbol(sym: string) {
  const s = sym.toUpperCase();
  return Boolean(s) && !s.includes("-SWAP-") && !s.includes("_");
}

function priceDecimals(last: number | null, quote: string) {
  if (last == null || !(last > 0)) return quote === "USDT" ? 4 : 6;
  if (last >= 1000) return 2;
  if (last >= 1) return 4;
  if (last >= 0.01) return 6;
  return 8;
}

function fmtPrice(n: number | null, decimals: number) {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
}

function fmtChange(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

function fmtVol(n: number | null) {
  if (n == null || !Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function rangePosition(last: number | null, low: number | null, high: number | null) {
  if (last == null || low == null || high == null) return null;
  if (!(high > low) || !(last > 0)) return null;
  const pct = ((last - low) / (high - low)) * 100;
  return Math.min(100, Math.max(0, pct));
}

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}

function saveFavorites(set: Set<string>) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
}

function AssetIcon({ url, label }: { url?: string | null; label: string }) {
  const [broken, setBroken] = useState(false);
  const initials =
    label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={36}
        height={36}
        className="h-9 w-9 rounded-full bg-white/[0.04] object-cover ring-1 ring-white/[0.06]"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-400 ring-1 ring-white/[0.06]">
      {initials}
    </span>
  );
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
  return dir === "asc" ? (
    <ArrowUp className="h-3 w-3 text-brand-400" />
  ) : (
    <ArrowDown className="h-3 w-3 text-brand-400" />
  );
}

function RangeBar({
  last,
  low,
  high,
  quote,
}: {
  last: number | null;
  low: number | null;
  high: number | null;
  quote: string;
}) {
  const pos = rangePosition(last, low, high);
  const decimals = priceDecimals(last, quote);
  if (pos == null) {
    return <span className="text-zinc-600">—</span>;
  }
  return (
    <div className="min-w-[7.5rem]">
      <div className="relative h-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className="absolute inset-y-0 start-0 rounded-full bg-gradient-to-r from-loss-500/50 via-zinc-400/40 to-brand-400/60"
          style={{ width: "100%" }}
        />
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-[#0c0c0e] bg-white shadow-[0_0_0_1px_rgba(255,255,255,0.12)]"
          style={{ insetInlineStart: `calc(${pos}% - 5px)` }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-zinc-500">
        <span>{fmtPrice(low, decimals)}</span>
        <span>{fmtPrice(high, decimals)}</span>
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-0 divide-y divide-white/[0.04]">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="grid grid-cols-[1.4fr_1fr_auto] items-center gap-3 px-3 py-3.5 sm:grid-cols-[1.6fr_1fr_0.9fr_1fr_1.1fr_auto] sm:px-4"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-2.5 w-14" />
            </div>
          </div>
          <Skeleton className="ms-auto h-3.5 w-16 sm:ms-0" />
          <Skeleton className="hidden h-6 w-14 rounded-md sm:block" />
          <Skeleton className="hidden h-3.5 w-12 md:block" />
          <Skeleton className="hidden h-5 w-28 lg:block" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export default function SpotMarketsClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [symbols, setSymbols] = useState<SpotMarketRow[]>([]);
  const [tickers, setTickers] = useState<Map<string, ToobitTicker>>(
    () => new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"ALL" | "TRADING" | "OTHER">("TRADING");
  const [quote, setQuote] = useState<string>("USDT");
  const [perf, setPerf] = useState<PerfFilter>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("vol");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [flash, setFlash] = useState<Map<string, "up" | "down">>(() => new Map());
  const prevLast = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    setFavorites(loadFavorites());
  }, []);

  const loadMarkets = useCallback(async () => {
    try {
      const res = await api.get<SpotMarketsPayload>("/toobit/market/spot");
      const rows = (res.data?.symbols ?? []).filter(
        (s) => s.symbol && isSpotSymbol(s.symbol),
      );
      setSymbols(rows);
      setError("");
    } catch {
      setError(t(lang, "spot.loadErr"));
      setSymbols([]);
    }
  }, [lang]);

  const loadTickers = useCallback(async () => {
    try {
      const bulk = await api.get<{ tickers?: ToobitTicker[] }>(
        "/toobit/market/tickers",
      );
      const map = new Map<string, ToobitTicker>();
      const nextFlash = new Map<string, "up" | "down">();
      for (const row of bulk.data?.tickers ?? []) {
        const sym = String(row.symbol ?? "").toUpperCase();
        if (!isSpotSymbol(sym)) continue;
        map.set(sym, row);
        const last = Number(row.last);
        if (!Number.isFinite(last) || !(last > 0)) continue;
        const prev = prevLast.current.get(sym);
        if (prev != null && prev !== last) {
          nextFlash.set(sym, last > prev ? "up" : "down");
        }
        prevLast.current.set(sym, last);
      }
      setTickers(map);
      if (nextFlash.size) {
        setFlash(nextFlash);
        window.setTimeout(() => setFlash(new Map()), 700);
      }
      setUpdatedAt(new Date().toLocaleTimeString());
    } catch {
      /* keep last */
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadMarkets(), loadTickers()]);
    } finally {
      setLoading(false);
    }
  }, [loadMarkets, loadTickers]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void loadTickers(), 10_000);
    return () => clearInterval(id);
  }, [refresh, loadTickers]);

  const quotes = useMemo(() => {
    const set = new Set<string>();
    for (const s of symbols) {
      if (s.quoteAsset) set.add(s.quoteAsset);
    }
    const ranked = QUOTE_PRIORITY.filter((q) => set.has(q));
    const rest = [...set].filter((q) => !QUOTE_PRIORITY.includes(q)).sort();
    return ["ALL", ...ranked, ...rest];
  }, [symbols]);

  useEffect(() => {
    setPage(1);
  }, [q, status, quote, perf, sortKey, sortDir]);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const list: DisplayRow[] = [];
    for (const s of symbols) {
      if (status === "TRADING" && s.status !== "TRADING") continue;
      if (status === "OTHER" && s.status === "TRADING") continue;
      if (quote !== "ALL" && s.quoteAsset !== quote) continue;
      if (needle) {
        const hay =
          `${s.symbol} ${s.baseAsset} ${s.baseAssetName} ${s.displayName ?? ""}`.toUpperCase();
        if (!hay.includes(needle)) continue;
      }
      const tick = tickers.get(s.symbol.toUpperCase());
      const last = Number(tick?.last);
      const change = Number(tick?.change24hPct);
      const vol = Number(tick?.volumeQuote);
      const high = Number(tick?.high);
      const low = Number(tick?.low);
      const change24h = Number.isFinite(change) ? change : null;
      if (perf === "GAINERS" && !(change24h != null && change24h > 0)) continue;
      if (perf === "LOSERS" && !(change24h != null && change24h < 0)) continue;
      if (perf === "FAVS" && !favorites.has(s.symbol.toUpperCase())) continue;
      list.push({
        ...s,
        last: Number.isFinite(last) && last > 0 ? last : null,
        change24h,
        volumeQuote: Number.isFinite(vol) && vol > 0 ? vol : null,
        high: Number.isFinite(high) && high > 0 ? high : null,
        low: Number.isFinite(low) && low > 0 ? low : null,
      });
    }

    const mul = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === "name") return mul * a.symbol.localeCompare(b.symbol);
      if (sortKey === "price") {
        return mul * ((a.last ?? -1) - (b.last ?? -1));
      }
      if (sortKey === "change") {
        return mul * ((a.change24h ?? -Infinity) - (b.change24h ?? -Infinity));
      }
      if (sortKey === "range") {
        const ra = rangePosition(a.last, a.low, a.high) ?? -1;
        const rb = rangePosition(b.last, b.low, b.high) ?? -1;
        return mul * (ra - rb);
      }
      return mul * ((a.volumeQuote ?? -1) - (b.volumeQuote ?? -1));
    });
    return list;
  }, [symbols, tickers, q, status, quote, sortKey, sortDir, perf, favorites]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return rows.slice(start, start + PAGE_SIZE);
  }, [rows, safePage]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const toggleFav = (symbol: string) => {
    const sym = symbol.toUpperCase();
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(sym)) next.delete(sym);
      else next.add(sym);
      saveFavorites(next);
      return next;
    });
  };

  const from = rows.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const to = Math.min(safePage * PAGE_SIZE, rows.length);

  const thBtn = (key: SortKey, label: string, className?: string) => (
    <th className={cn("px-3 py-3 font-medium sm:px-4", className)}>
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={cn(
          "inline-flex items-center gap-1 transition hover:text-foreground",
          sortKey === key ? "text-foreground" : "text-muted",
        )}
      >
        {label}
        <SortIcon active={sortKey === key} dir={sortDir} />
      </button>
    </th>
  );

  return (
    <section aria-labelledby="spot-markets-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="spot-markets-heading"
            className={cn(
              headingFontClass(dir),
              "text-xl font-semibold tracking-tight text-foreground sm:text-2xl",
            )}
          >
            {t(lang, "nav.spot")}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {t(lang, "spot.subtitle")}
            <span className="ms-2 text-[11px] text-zinc-600">
              Toobit · {symbols.length ? `${symbols.length}` : "…"}
              {updatedAt ? ` · ${updatedAt}` : ""}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle px-3 py-2 text-xs font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          {t(lang, "spot.refresh")}
        </button>
      </div>

      {/* Quote tabs — primary filter */}
      <div
        className="mt-5 flex gap-1 overflow-x-auto border-b border-white/[0.06] pb-px [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label={t(lang, "spot.filterQuoteAll")}
      >
        {quotes.map((qAsset) => {
          const active = quote === qAsset;
          return (
            <button
              key={qAsset}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setQuote(qAsset)}
              className={cn(
                "shrink-0 border-b-2 px-3 py-2 text-[12px] font-semibold tracking-wide transition",
                active
                  ? "border-brand-400 text-foreground"
                  : "border-transparent text-zinc-500 hover:text-zinc-300",
              )}
            >
              {qAsset === "ALL" ? t(lang, "spot.filterQuoteAll") : qAsset}
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t(lang, "spot.search")}
            className="w-full rounded-lg border border-border-subtle bg-surface-sunken/40 py-2.5 pe-3 ps-9 text-sm text-foreground placeholder:text-zinc-600 outline-none transition focus:border-brand-500/40"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["ALL", "spot.perfAll"],
              ["GAINERS", "spot.perfGainers"],
              ["LOSERS", "spot.perfLosers"],
              ["FAVS", "spot.perfFavs"],
            ] as const
          ).map(([id, key]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPerf(id)}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition",
                perf === id
                  ? "bg-white/[0.1] text-white"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300",
              )}
            >
              {t(lang, key)}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          className="rounded-lg border border-border-subtle bg-surface-sunken/40 px-3 py-2 text-sm text-foreground"
        >
          <option value="TRADING">{t(lang, "spot.filterTrading")}</option>
          <option value="ALL">{t(lang, "spot.filterAll")}</option>
          <option value="OTHER">{t(lang, "spot.filterOther")}</option>
        </select>
      </div>

      {error ? (
        <p className="mt-4 border border-loss-500/30 bg-loss-500/10 px-4 py-3 text-[13px] text-loss-400">
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span>
          {t(lang, "spot.showing")
            .replace("{n}", String(rows.length))
            .replace("{from}", String(from))
            .replace("{to}", String(to))}
        </span>
        {favorites.size > 0 ? (
          <span className="inline-flex items-center gap-1 text-zinc-400">
            <Star className="h-3 w-3 fill-amber-400/80 text-amber-400/80" />
            {favorites.size}
          </span>
        ) : null}
      </div>

      <div className="mt-2 overflow-hidden rounded-xl border border-border-subtle bg-[#0a0a0c]/60">
        <div className="max-h-[min(72vh,780px)] overflow-auto">
          {loading && rows.length === 0 ? (
            <TableSkeleton />
          ) : rows.length === 0 ? (
            <p className="px-4 py-16 text-center text-sm text-zinc-500">
              {t(lang, "spot.empty")}
            </p>
          ) : (
            <table className="w-full text-start text-sm">
              <thead className="sticky top-0 z-10 border-b border-border-subtle bg-[#0c0c0e]/95 text-[11px] uppercase tracking-wide backdrop-blur-sm">
                <tr>
                  <th className="w-10 px-2 py-3 sm:px-3" aria-hidden />
                  {thBtn("name", t(lang, "spot.colPair"))}
                  {thBtn("price", t(lang, "spot.colPrice"), "text-end sm:text-start")}
                  {thBtn(
                    "change",
                    t(lang, "spot.colChange"),
                    "hidden sm:table-cell",
                  )}
                  {thBtn(
                    "vol",
                    t(lang, "spot.colVolume"),
                    "hidden md:table-cell",
                  )}
                  {thBtn(
                    "range",
                    t(lang, "spot.colRange"),
                    "hidden lg:table-cell",
                  )}
                  <th className="px-3 py-3 font-medium sm:px-4" />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const up = (row.change24h ?? 0) > 0;
                  const down = (row.change24h ?? 0) < 0;
                  const decimals = priceDecimals(row.last, row.quoteAsset);
                  const sym = row.symbol.toUpperCase();
                  const isFav = favorites.has(sym);
                  const flashDir = flash.get(sym);
                  const tradeHref = `/spot/${encodeURIComponent(sym)}`;
                  return (
                    <tr
                      key={row.symbol}
                      className={cn(
                        "border-b border-white/[0.04] transition last:border-0 hover:bg-white/[0.025]",
                        flashDir === "up" && "bg-brand-500/[0.06]",
                        flashDir === "down" && "bg-loss-500/[0.06]",
                      )}
                    >
                      <td className="px-2 py-3 sm:px-3">
                        <button
                          type="button"
                          onClick={() => toggleFav(row.symbol)}
                          aria-label={
                            isFav
                              ? t(lang, "spot.unfav")
                              : t(lang, "spot.fav")
                          }
                          className={cn(
                            "grid h-8 w-8 place-items-center rounded-md transition",
                            isFav
                              ? "text-amber-400"
                              : "text-zinc-600 hover:text-zinc-400",
                          )}
                        >
                          <Star
                            className={cn(
                              "h-3.5 w-3.5",
                              isFav && "fill-amber-400",
                            )}
                          />
                        </button>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <div className="flex items-center gap-3">
                          <AssetIcon
                            url={row.iconUrl}
                            label={row.baseAsset}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">
                              {row.baseAsset}
                              <span className="font-normal text-zinc-500">
                                /{row.quoteAsset}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-muted">
                              {row.displayName ||
                                row.baseAssetName ||
                                row.symbol}
                              {row.status !== "TRADING" ? (
                                <span className="ms-1 text-amber-400/80">
                                  · {row.status}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-end sm:px-4 sm:text-start">
                        <div
                          className={cn(
                            "font-mono text-[13px] font-medium tabular-nums transition-colors",
                            flashDir === "up" && "text-brand-400",
                            flashDir === "down" && "text-loss-500",
                            !flashDir && "text-foreground",
                          )}
                        >
                          {fmtPrice(row.last, decimals)}
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 font-mono text-[11px] tabular-nums sm:hidden",
                            up
                              ? "text-brand-400"
                              : down
                                ? "text-loss-500"
                                : "text-muted",
                          )}
                        >
                          {fmtChange(row.change24h)}
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell sm:px-4">
                        <span
                          className={cn(
                            "inline-flex min-w-[4.25rem] items-center justify-center rounded-md px-2 py-1 font-mono text-[12px] font-semibold tabular-nums",
                            up && "bg-brand-500/12 text-brand-400",
                            down && "bg-loss-500/12 text-loss-500",
                            !up && !down && "bg-white/[0.04] text-muted",
                          )}
                        >
                          {fmtChange(row.change24h)}
                        </span>
                      </td>
                      <td className="hidden px-3 py-3 font-mono text-[12px] tabular-nums text-zinc-400 md:table-cell md:px-4">
                        {fmtVol(row.volumeQuote)}
                      </td>
                      <td className="hidden px-3 py-3 lg:table-cell lg:px-4">
                        <RangeBar
                          last={row.last}
                          low={row.low}
                          high={row.high}
                          quote={row.quoteAsset}
                        />
                      </td>
                      <td className="px-3 py-3 text-end sm:px-4">
                        <Link
                          href={tradeHref}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-500/15 px-2.5 py-1.5 text-xs font-semibold text-brand-400 transition hover:bg-brand-500/25"
                        >
                          {t(lang, "spot.trade")}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {rows.length > PAGE_SIZE ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3 py-3 text-[12px] text-zinc-500 sm:px-4">
            <span className="tabular-nums">
              {from}–{to} / {rows.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-lg border border-white/12 px-3 text-zinc-300 transition hover:bg-white/[0.04] disabled:opacity-35"
              >
                {t(lang, "spot.prev")}
              </button>
              <span className="min-w-[4.5rem] text-center tabular-nums text-zinc-400">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 rounded-lg border border-white/12 px-3 text-zinc-300 transition hover:bg-white/[0.04] disabled:opacity-35"
              >
                {t(lang, "spot.next")}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
