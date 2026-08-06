"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Flame, Search, Star } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import {
  CRYPTO_SECTOR_OPTIONS,
  FOREX_TIER_OPTIONS,
  STOCK_KIND_OPTIONS,
  classifyCryptoSector,
  classifyForexTier,
  classifyStockKind,
  type CryptoSectorId,
  type ForexTier,
  type StockKind,
} from "@/lib/market-taxonomy";

type OverviewRow = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  quoteMarket?: string;
  categories: string[];
  cryptoSector?: CryptoSectorId | null;
  forexTier?: ForexTier | null;
  metalKind?: string | null;
  commodityKind?: string | null;
  iconUrl: string | null;
  last: number | null;
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  volumeQuote: number | null;
  sparkline: number[];
};

type MainTab =
  | "all"
  | "crypto"
  | "forex"
  | "stocks"
  | "metals"
  | "commodity"
  | "fav";

type QuoteRail = "USDT" | "USDC" | "ALL";

function rowQuote(row: OverviewRow): "USDT" | "USDC" | "USD" | "OTHER" {
  const qm = (row.quoteMarket || "").toUpperCase();
  if (qm === "USDT" || qm === "USDC" || qm === "USD") return qm;
  const q = (row.quoteAsset || "").toUpperCase();
  if (q === "USDT" || q === "USDC" || q === "USD") return q;
  if (/-SWAP-USDC$/i.test(row.symbol)) return "USDC";
  if (/-SWAP-USDT$/i.test(row.symbol)) return "USDT";
  return "OTHER";
}

function rowSector(row: OverviewRow): CryptoSectorId {
  return row.cryptoSector ?? classifyCryptoSector(row.categories);
}

function rowFxTier(row: OverviewRow): ForexTier | null {
  return (
    row.forexTier ??
    classifyForexTier(row.underlying, row.quoteAsset)
  );
}

function rowStockKind(row: OverviewRow): StockKind | null {
  return classifyStockKind(row.assetClass);
}

function matchesMainTab(row: OverviewRow, tab: MainTab): boolean {
  const ac = (row.assetClass || "").toLowerCase();
  if (tab === "all") return true;
  if (tab === "crypto") return ac === "crypto" || !ac;
  if (tab === "forex") return ac === "forex";
  if (tab === "stocks") return ac === "stock" || ac === "index";
  if (tab === "metals") return ac === "metal";
  if (tab === "commodity") return ac === "commodity";
  return true;
}

type OverviewPayload = {
  count: number;
  source: "db" | "live";
  updatedAt: string | null;
  assetClasses: Record<string, number>;
  rows: OverviewRow[];
};

const FAV_KEY = "celorax.market.favorites";

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  if (!points.length || points.every((p) => !(p > 0))) {
    return <span className="inline-block h-7 w-[100px] rounded bg-white/[0.03]" />;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 100;
  const h = 28;
  const d = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * w;
      const y = h - ((p - min) / span) * (h - 2) - 1;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <path
        d={d}
        fill="none"
        stroke={up ? "#04ac79" : "#f43f5e"}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AssetIcon({
  url,
  label,
}: {
  url: string | null;
  label: string;
}) {
  const [broken, setBroken] = useState(false);
  const initials =
    label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={28}
        height={28}
        className="h-7 w-7 rounded-full bg-[#1a1a1c] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-7 w-7 place-items-center rounded-full bg-[#1a1a1c] text-[10px] font-bold text-zinc-300">
      {initials}
    </span>
  );
}

function fmtVol(n: number | null) {
  if (n == null || !(n > 0)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}

function displayName(m: OverviewRow) {
  return `${m.underlying || m.symbol.replace(/-SWAP-USDT$/i, "")}${m.quoteAsset || "USDT"}`;
}

function RangeBar({
  last,
  low,
  high,
}: {
  last: number | null;
  low: number | null;
  high: number | null;
}) {
  if (!(last && low && high) || high <= low) {
    return <span className="text-[11px] text-zinc-600">—</span>;
  }
  const pct = Math.min(100, Math.max(0, ((last - low) / (high - low)) * 100));
  return (
    <div className="min-w-[140px]">
      <div className="relative h-1 rounded-full bg-white/[0.08]">
        <div
          className="absolute inset-y-0 start-0 rounded-full bg-gradient-to-r from-loss-500/70 via-zinc-400 to-brand-400"
          style={{ width: "100%" }}
        />
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0c0c0e] bg-white"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-zinc-500">
        <span>{fmtMarketPrice(low)}</span>
        <span>{fmtMarketPrice(high)}</span>
      </div>
    </div>
  );
}

function HighlightCard({
  title,
  rows,
  variant,
}: {
  title: string;
  rows: OverviewRow[];
  variant: "gain" | "loss" | "volume";
}) {
  const bg =
    variant === "gain"
      ? "from-[#0d2a22] via-[#0c1614] to-[#0c0c0e]"
      : variant === "loss"
        ? "from-[#2a1218] via-[#160c10] to-[#0c0c0e]"
        : "from-[#2a2210] via-[#16120c] to-[#0c0c0e]";
  const accent =
    variant === "gain"
      ? "text-brand-400"
      : variant === "loss"
        ? "text-loss-500"
        : "text-amber-400";

  return (
    <div
      className={`rounded-2xl border border-white/[0.06] bg-gradient-to-br ${bg} p-4`}
    >
      <p className={`mb-3 text-[13px] font-semibold ${accent}`}>{title}</p>
      <ul className="space-y-3">
        {rows.map((m) => {
          const up = (m.change24hPct ?? 0) >= 0;
          return (
            <li key={m.symbol} className="flex items-center gap-2.5">
              <Link
                href={`/market/${encodeURIComponent(m.symbol)}`}
                className="flex min-w-0 flex-1 items-center gap-2.5 transition hover:opacity-90"
              >
                <AssetIcon url={m.iconUrl} label={m.underlying} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white">
                    {displayName(m)}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-zinc-400">
                    {m.last != null ? fmtMarketPrice(m.last) : "—"}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-[13px] font-semibold tabular-nums ${
                    up ? "text-brand-400" : "text-loss-500"
                  }`}
                >
                  {m.change24hPct != null ? fmtMarketPct(m.change24hPct) : "—"}
                </span>
              </Link>
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className="py-4 text-center text-[12px] text-zinc-600">—</li>
        )}
      </ul>
    </div>
  );
}

export default function MarketListClient() {
  const { lang } = useLanguage();
  const [q, setQ] = useState("");
  const [mainTab, setMainTab] = useState<MainTab>("all");
  const [cryptoSub, setCryptoSub] = useState<CryptoSectorId | "all">("all");
  const [fxSub, setFxSub] = useState<ForexTier | "all">("all");
  const [stockSub, setStockSub] = useState<StockKind | "all">("all");
  const [quoteRail, setQuoteRail] = useState<QuoteRail>("USDT");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      if (raw) setFavorites(JSON.parse(raw) as string[]);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const specs: { assetClass?: string; limit: number }[] = [
          { limit: 400 },
          { assetClass: "crypto", limit: 400 },
          { assetClass: "metal", limit: 40 },
          { assetClass: "commodity", limit: 40 },
          { assetClass: "forex", limit: 80 },
          { assetClass: "stock", limit: 200 },
          { assetClass: "index", limit: 40 },
        ];
        const payloads = await Promise.all(
          specs.map((s) =>
            api.get<OverviewPayload>("/toobit/market/overview", {
              params: { status: "TRADING", ...s },
            }),
          ),
        );
        if (!alive) return;
        const bySymbol = new Map<string, OverviewPayload["rows"][number]>();
        let assetClasses: Record<string, number> = {};
        let updatedAt: string | null = null;
        for (const res of payloads) {
          const d = res.data;
          if (!d) continue;
          if (d.updatedAt) updatedAt = d.updatedAt;
          if (d.assetClasses) assetClasses = { ...assetClasses, ...d.assetClasses };
          for (const r of d.rows ?? []) {
            if (!bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
          }
        }
        const rows = [...bySymbol.values()].sort((a, b) => {
          const va = a.volumeQuote ?? 0;
          const vb = b.volumeQuote ?? 0;
          return vb - va || a.symbol.localeCompare(b.symbol);
        });
        setData({
          count: rows.length,
          source: "db",
          updatedAt,
          assetClasses,
          rows,
        });
        setErr(null);
      } catch {
        if (alive) setErr(t(lang, "market.loadFail"));
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    const id = setInterval(() => void load(), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [lang]);

  useEffect(() => {
    if (mainTab === "forex") setFxSub("all");
    if (mainTab === "crypto") setCryptoSub("all");
    if (mainTab === "stocks") setStockSub("all");
  }, [mainTab]);

  function toggleFav(symbol: string) {
    setFavorites((prev) => {
      const next = prev.includes(symbol)
        ? prev.filter((s) => s !== symbol)
        : [...prev, symbol];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const allRows = data?.rows ?? [];

  const quoteFiltered = useMemo(() => {
    if (quoteRail === "ALL") return allRows;
    return allRows.filter((r) => {
      const q = rowQuote(r);
      if (quoteRail === "USDT") return q === "USDT" || q === "USD";
      return q === "USDC";
    });
  }, [allRows, quoteRail]);

  const hotCoins = useMemo(() => {
    return [...quoteFiltered]
      .filter((r) => r.change24hPct != null && r.volumeQuote != null)
      .sort(
        (a, b) =>
          Math.abs(b.change24hPct ?? 0) * Math.log10((b.volumeQuote ?? 1) + 1) -
          Math.abs(a.change24hPct ?? 0) * Math.log10((a.volumeQuote ?? 1) + 1),
      )
      .slice(0, 16);
  }, [quoteFiltered]);

  const gainers = useMemo(
    () =>
      [...quoteFiltered]
        .filter((r) => (r.change24hPct ?? 0) > 0)
        .sort((a, b) => (b.change24hPct ?? 0) - (a.change24hPct ?? 0))
        .slice(0, 3),
    [quoteFiltered],
  );

  const losers = useMemo(
    () =>
      [...quoteFiltered]
        .filter((r) => (r.change24hPct ?? 0) < 0)
        .sort((a, b) => (a.change24hPct ?? 0) - (b.change24hPct ?? 0))
        .slice(0, 3),
    [quoteFiltered],
  );

  const topVolume = useMemo(
    () =>
      [...quoteFiltered]
        .sort((a, b) => (b.volumeQuote ?? 0) - (a.volumeQuote ?? 0))
        .slice(0, 3),
    [quoteFiltered],
  );

  const cryptoSectorCounts = useMemo(() => {
    const map = new Map<CryptoSectorId, number>();
    for (const r of quoteFiltered) {
      if (!matchesMainTab(r, "crypto")) continue;
      const s = rowSector(r);
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    return map;
  }, [quoteFiltered]);

  const forexTierCounts = useMemo(() => {
    const map = new Map<ForexTier, number>();
    for (const r of quoteFiltered) {
      if (!matchesMainTab(r, "forex")) continue;
      const tier = rowFxTier(r);
      if (!tier) continue;
      map.set(tier, (map.get(tier) ?? 0) + 1);
    }
    return map;
  }, [quoteFiltered]);

  const stockKindCounts = useMemo(() => {
    const map = new Map<StockKind, number>();
    for (const r of quoteFiltered) {
      if (!matchesMainTab(r, "stocks")) continue;
      const kind = rowStockKind(r);
      if (!kind) continue;
      map.set(kind, (map.get(kind) ?? 0) + 1);
    }
    return map;
  }, [quoteFiltered]);

  const tabCounts = useMemo(() => {
    const counts: Record<Exclude<MainTab, "fav">, number> = {
      all: quoteFiltered.length,
      crypto: 0,
      forex: 0,
      stocks: 0,
      metals: 0,
      commodity: 0,
    };
    for (const r of quoteFiltered) {
      for (const tab of ["crypto", "forex", "stocks", "metals", "commodity"] as const) {
        if (matchesMainTab(r, tab)) counts[tab]++;
      }
    }
    return counts;
  }, [quoteFiltered]);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return quoteFiltered.filter((m) => {
      if (mainTab === "fav") {
        if (!favorites.includes(m.symbol)) return false;
      } else if (!matchesMainTab(m, mainTab)) {
        return false;
      }
      if (mainTab === "crypto" && cryptoSub !== "all") {
        if (rowSector(m) !== cryptoSub) return false;
      }
      if (mainTab === "forex" && fxSub !== "all") {
        if (rowFxTier(m) !== fxSub) return false;
      }
      if (mainTab === "stocks" && stockSub !== "all") {
        if (rowStockKind(m) !== stockSub) return false;
      }
      if (!needle) return true;
      return (
        m.symbol.includes(needle) ||
        m.underlying.toUpperCase().includes(needle) ||
        displayName(m).toUpperCase().includes(needle)
      );
    });
  }, [
    quoteFiltered,
    q,
    mainTab,
    cryptoSub,
    fxSub,
    stockSub,
    favorites,
  ]);

  const tickerItems = hotCoins.length ? hotCoins : quoteFiltered.slice(0, 12);

  const mainTabs: { id: MainTab; key: string; count?: number }[] = [
    { id: "fav", key: "market.tabFavorites", count: favorites.length },
    { id: "all", key: "nav.catAll", count: tabCounts.all },
    { id: "crypto", key: "home.catCrypto", count: tabCounts.crypto },
    { id: "forex", key: "home.catForex", count: tabCounts.forex },
    { id: "stocks", key: "home.catStocks", count: tabCounts.stocks },
    { id: "metals", key: "home.catMetals", count: tabCounts.metals },
    { id: "commodity", key: "home.catOilGold", count: tabCounts.commodity },
  ];

  return (
    <div className="min-h-0 w-full bg-[#09090b] text-zinc-200">
      {/* Hot coins marquee */}
      <div className="border-b border-white/[0.06] bg-[#0a0a0c]">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-amber-400">
            <Flame size={14} className="fill-amber-400/30" />
            {t(lang, "market.hotCoins")}
          </div>
          <div className="relative min-w-0 flex-1 overflow-hidden">
            <div className="market-marquee flex w-max gap-6">
              {[...tickerItems, ...tickerItems].map((m, i) => {
                const up = (m.change24hPct ?? 0) >= 0;
                return (
                  <Link
                    key={`${m.symbol}-${i}`}
                    href={`/market/${encodeURIComponent(m.symbol)}`}
                    className="flex shrink-0 items-center gap-2 text-[12px] whitespace-nowrap"
                  >
                    <AssetIcon url={m.iconUrl} label={m.underlying} />
                    <span className="font-medium text-zinc-300">
                      {m.underlying}/{m.quoteAsset || "USDT"}
                    </span>
                    <span className="font-mono tabular-nums text-white">
                      {m.last != null ? fmtMarketPrice(m.last) : "—"}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        up ? "text-brand-400" : "text-loss-500"
                      }`}
                    >
                      {m.change24hPct != null
                        ? `(${fmtMarketPct(m.change24hPct)})`
                        : ""}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          {t(lang, "market.title")}
        </h1>

        {/* Main taxonomy tabs + search + quote rail */}
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.06]">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {mainTabs.map((tab) => {
              const active = mainTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMainTab(tab.id)}
                  className={`relative shrink-0 px-3 py-3 text-[13px] font-medium transition sm:px-3.5 sm:text-[14px] ${
                    active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {t(lang, tab.key)}
                  {tab.count != null ? (
                    <span className="ms-1 font-mono text-[10px] opacity-50">
                      {tab.count}
                    </span>
                  ) : null}
                  {active && (
                    <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-white" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mb-2 flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex gap-0.5 rounded-full bg-black/30 p-0.5">
              {(
                [
                  { id: "USDT" as const, label: "USDT" },
                  { id: "USDC" as const, label: "USDC" },
                  { id: "ALL" as const, label: t(lang, "nav.catAll") },
                ] as const
              ).map((qt) => (
                <button
                  key={qt.id}
                  type="button"
                  onClick={() => setQuoteRail(qt.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide transition ${
                    quoteRail === qt.id
                      ? qt.id === "USDC"
                        ? "bg-[#2775CA]/25 text-[#5B9FE3] ring-1 ring-[#2775CA]/40"
                        : "bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {qt.label}
                </button>
              ))}
            </div>
            <label className="relative block min-w-[200px] flex-1 sm:max-w-xs">
              <Search
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t(lang, "nav.megaSearch")}
                className="w-full rounded-full border border-white/[0.08] bg-[#121214] py-2 pe-3 ps-9 text-[13px] text-white outline-none placeholder:text-zinc-500 focus:border-white/20"
              />
            </label>
          </div>
        </div>

        {/* Sub-category chips from stored taxonomy */}
        {mainTab === "crypto" ||
        mainTab === "forex" ||
        mainTab === "stocks" ? (
          <div className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {mainTab === "crypto"
              ? CRYPTO_SECTOR_OPTIONS.filter(
                  (o) =>
                    o.id === "all" ||
                    (cryptoSectorCounts.get(o.id as CryptoSectorId) ?? 0) > 0,
                ).map((o) => {
                  const active = cryptoSub === o.id;
                  const count =
                    o.id === "all"
                      ? tabCounts.crypto
                      : (cryptoSectorCounts.get(o.id as CryptoSectorId) ?? 0);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setCryptoSub(o.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "bg-white text-[#111114]"
                          : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200"
                      }`}
                    >
                      {t(lang, o.key)}
                      <span className="ms-1 font-mono text-[10px] opacity-60">
                        {count}
                      </span>
                    </button>
                  );
                })
              : null}
            {mainTab === "forex"
              ? FOREX_TIER_OPTIONS.filter(
                  (o) =>
                    o.id === "all" ||
                    (forexTierCounts.get(o.id as ForexTier) ?? 0) > 0,
                ).map((o) => {
                  const active = fxSub === o.id;
                  const count =
                    o.id === "all"
                      ? tabCounts.forex
                      : (forexTierCounts.get(o.id as ForexTier) ?? 0);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setFxSub(o.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "bg-white text-[#111114]"
                          : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200"
                      }`}
                    >
                      {t(lang, o.key)}
                      <span className="ms-1 font-mono text-[10px] opacity-60">
                        {count}
                      </span>
                    </button>
                  );
                })
              : null}
            {mainTab === "stocks"
              ? STOCK_KIND_OPTIONS.filter(
                  (o) =>
                    o.id === "all" ||
                    (stockKindCounts.get(o.id as StockKind) ?? 0) > 0,
                ).map((o) => {
                  const active = stockSub === o.id;
                  const count =
                    o.id === "all"
                      ? tabCounts.stocks
                      : (stockKindCounts.get(o.id as StockKind) ?? 0);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setStockSub(o.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "bg-white text-[#111114]"
                          : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200"
                      }`}
                    >
                      {t(lang, o.key)}
                      <span className="ms-1 font-mono text-[10px] opacity-60">
                        {count}
                      </span>
                    </button>
                  );
                })
              : null}
          </div>
        ) : null}

        {/* Highlight cards */}
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <HighlightCard
            title={t(lang, "market.gainers")}
            rows={gainers}
            variant="gain"
          />
          <HighlightCard
            title={t(lang, "market.losers")}
            rows={losers}
            variant="loss"
          />
          <HighlightCard
            title={t(lang, "market.topVolume")}
            rows={topVolume}
            variant="volume"
          />
        </div>

        <div className="mt-4 flex justify-end">
          <span className="font-mono text-[11px] tabular-nums text-zinc-600">
            {rows.length} {t(lang, "market.pairs")}
          </span>
        </div>

        {err && (
          <p className="mt-4 rounded-xl border border-loss-500/30 bg-loss-500/10 px-3 py-2 text-sm text-loss-500">
            {err}
          </p>
        )}

        {/* Table */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0c0c0e]">
          <div className="max-h-[min(70vh,900px)] overflow-auto scroll-thin">
            <table className="w-full min-w-[980px] border-collapse text-start">
              <thead className="sticky top-0 z-10 bg-[#0c0c0e]/95 backdrop-blur">
                <tr className="border-b border-white/[0.06] text-[11px] text-zinc-500">
                  <th className="px-3 py-3 font-medium sm:px-4">
                    {t(lang, "market.colName")}
                  </th>
                  <th className="px-3 py-3 text-end font-medium sm:px-4">
                    {t(lang, "market.colPrice")}
                  </th>
                  <th className="px-3 py-3 text-end font-medium sm:px-4">
                    {t(lang, "market.colChange")}
                  </th>
                  <th className="hidden px-3 py-3 font-medium lg:table-cell sm:px-4">
                    {t(lang, "market.colRange")}
                  </th>
                  <th className="hidden px-3 py-3 text-end font-medium md:table-cell sm:px-4">
                    {t(lang, "market.colVolume")}
                  </th>
                  <th className="hidden px-3 py-3 font-medium xl:table-cell sm:px-4">
                    {t(lang, "market.colChart")}
                  </th>
                  <th className="px-3 py-3 text-end font-medium sm:px-4">
                    {t(lang, "market.colAction")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-16 text-center text-sm text-zinc-500"
                    >
                      {t(lang, "market.loading")}
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-16 text-center text-sm text-zinc-500"
                    >
                      {t(lang, "nav.megaNoPairs")}
                    </td>
                  </tr>
                ) : (
                  rows.map((m) => {
                    const up = (m.change24hPct ?? 0) >= 0;
                    const fav = favorites.includes(m.symbol);
                    return (
                      <tr
                        key={m.symbol}
                        id={m.symbol}
                        className="border-t border-white/[0.04] transition hover:bg-white/[0.025]"
                      >
                        <td className="px-3 py-3.5 sm:px-4">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleFav(m.symbol)}
                              className="text-zinc-600 transition hover:text-amber-400"
                              aria-label="favorite"
                            >
                              <Star
                                size={14}
                                className={
                                  fav
                                    ? "fill-amber-400 text-amber-400"
                                    : ""
                                }
                              />
                            </button>
                            <AssetIcon url={m.iconUrl} label={m.underlying} />
                            <div className="min-w-0">
                              <Link
                                href={`/market/${encodeURIComponent(m.symbol)}`}
                                className="block truncate text-[13px] font-semibold text-white transition hover:text-brand-400"
                              >
                                {displayName(m)}
                              </Link>
                              <p className="truncate font-mono text-[10px] text-zinc-600">
                                {m.assetClass}
                                {m.cryptoSector ? ` · ${m.cryptoSector}` : ""}
                                {m.forexTier ? ` · ${m.forexTier}` : ""}
                                {" · "}
                                {rowQuote(m)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-end font-mono text-[13px] tabular-nums text-white sm:px-4">
                          {m.last != null ? fmtMarketPrice(m.last) : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-4">
                          <span
                            className={`font-mono text-[13px] font-semibold tabular-nums ${
                              m.change24hPct == null
                                ? "text-zinc-500"
                                : up
                                  ? "text-brand-400"
                                  : "text-loss-500"
                            }`}
                          >
                            {m.change24hPct != null
                              ? fmtMarketPct(m.change24hPct)
                              : "—"}
                          </span>
                        </td>
                        <td className="hidden px-3 py-3.5 lg:table-cell sm:px-4">
                          <RangeBar
                            last={m.last}
                            low={m.low24h}
                            high={m.high24h}
                          />
                        </td>
                        <td className="hidden px-3 py-3.5 text-end font-mono text-[12px] tabular-nums text-zinc-400 md:table-cell sm:px-4">
                          {fmtVol(m.volumeQuote)}
                        </td>
                        <td className="hidden px-3 py-3.5 xl:table-cell sm:px-4">
                          <Sparkline points={m.sparkline ?? []} up={up} />
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-4">
                          <div className="inline-flex items-center gap-2">
                            <Link
                              href={`/market/${encodeURIComponent(m.symbol)}`}
                              className="text-[12px] text-zinc-500 transition hover:text-zinc-300"
                            >
                              {t(lang, "market.details")}
                            </Link>
                            <Link
                              href={`/futures?symbol=${encodeURIComponent(m.symbol)}`}
                              className="inline-flex h-8 items-center rounded-lg bg-white/[0.08] px-3 text-[12px] font-semibold text-white transition hover:bg-white/[0.14]"
                            >
                              {t(lang, "market.trade")}
                            </Link>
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
      </div>
    </div>
  );
}
