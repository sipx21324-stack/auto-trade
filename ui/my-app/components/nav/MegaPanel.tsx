"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Landmark,
  Layers,
  Search,
  Sparkles,
  Trophy,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import {
  classifyCryptoSector,
  classifyForexTier,
  classifyStockKind,
  CRYPTO_SECTOR_OPTIONS,
  FOREX_TIER_OPTIONS,
  STOCK_KIND_OPTIONS,
  type CryptoSectorId,
  type ForexTier,
  type StockKind,
} from "@/lib/market-taxonomy";
import {
  MARKET_SYMBOLS,
  fmtMarketPct,
  fmtMarketPrice,
} from "@/lib/markets";
import { Skeleton } from "@/components/ui/skeletons";
import { pathMatches } from "@/components/nav/pathMatches";
import type { MegaChild, MegaPanelKind } from "@/components/nav/types";

function MegaMarketRowSkeleton() {
  return (
    <div className="flex items-center gap-2 rounded-xl px-2 py-1.5" aria-hidden>
      <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
      <span className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3 w-[72%]" />
        <Skeleton className="h-2 w-[42%]" />
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-2 w-10" />
      </span>
    </div>
  );
}

type QuoteMarket = "USDT" | "USDC";

type MegaMainTab = "hot" | "forex" | "crypto" | "stocks" | "metals" | "oil";

type MarketRow = {
  symbol: string;
  label: string;
  name: string;
  href: string;
  tradeHref: string;
  category: Exclude<MegaMainTab, "hot"> | "other";
  tone: string;
  live: boolean;
  price: number | null;
  change: number | null;
  iconUrl?: string | null;
  quoteMarket?: QuoteMarket;
  underlying: string;
  assetClass: string;
  categories?: string[];
  forexTier?: ForexTier | null;
  cryptoSector?: CryptoSectorId | null;
  volumeQuote?: number | null;
};

type OverviewApiRow = {
  symbol: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  quoteMarket?: string;
  categories?: string[];
  forexTier?: ForexTier | null;
  cryptoSector?: CryptoSectorId | null;
  metalKind?: string | null;
  commodityKind?: string | null;
  iconUrl: string | null;
  last: number | null;
  change24hPct: number | null;
  volumeQuote?: number | null;
};
const GOLD = new Set(["XAU", "XAUT", "PAXG"]);
const OIL = new Set(["XTI", "XBR", "NG", "WTI", "BRENT", "USOIL", "UKOIL"]);

/**
 * Board quote rail for the mega price board.
 * Taxonomy may store settlement as USD for FX/metals — those still belong on the USDT tab.
 */
function detectQuoteMarket(row: {
  symbol: string;
  quoteAsset?: string | null;
  quoteMarket?: string | null;
}): QuoteMarket | null {
  const qm = (row.quoteMarket ?? "").toUpperCase();
  if (qm === "USDC") return "USDC";
  if (qm === "USDT" || qm === "USD") return "USDT";
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDC" || /-SWAP-USDC$/i.test(row.symbol)) return "USDC";
  if (
    q === "USDT" ||
    q === "USD" ||
    /-SWAP-USDT$/i.test(row.symbol) ||
    /-SWAP-USD$/i.test(row.symbol)
  ) {
    return "USDT";
  }
  return null;
}

function classifyMega(row: {
  underlying: string;
  assetClass: string;
}): Exclude<MegaMainTab, "hot"> | "other" {
  const u = (row.underlying || "").toUpperCase();
  const ac = (row.assetClass || "").toLowerCase();
  if (ac === "forex") return "forex";
  if (GOLD.has(u) || u.includes("GOLD") || OIL.has(u) || ac === "commodity") {
    return "oil";
  }
  if (ac === "metal") return "metals";
  if (ac === "stock" || ac === "index") return "stocks";
  if (ac === "crypto" || !ac) return "crypto";
  return "other";
}

function toneForClass(ac: string): string {
  switch (ac) {
    case "metal":
    case "commodity":
      return "#D4AF37";
    case "forex":
      return "#3B82F6";
    case "stock":
      return "#A3E635";
    case "index":
      return "#A78BFA";
    default:
      return "#F7931A";
  }
}

function megaLabel(row: OverviewApiRow, quote: QuoteMarket) {
  const base =
    row.underlying || row.symbol.replace(/-SWAP-(USDT|USDC)$/i, "");
  if ((row.assetClass || "").toLowerCase() === "forex") {
    const q =
      (row.quoteAsset || "").toUpperCase() === "USDT" ||
      (row.quoteAsset || "").toUpperCase() === "USDC"
        ? "USD"
        : (row.quoteAsset || quote).toUpperCase();
    return `${base}${q}`;
  }
  return `${base}/${quote}`;
}

function rowForexTier(row: MarketRow): ForexTier | null {
  return (
    row.forexTier ??
    classifyForexTier(row.underlying, row.quoteMarket === "USDC" ? "USDC" : "USDT")
  );
}

function rowCryptoSector(row: MarketRow): CryptoSectorId {
  return row.cryptoSector ?? classifyCryptoSector(row.categories);
}

function rowStockKind(row: MarketRow): StockKind | null {
  return classifyStockKind(row.assetClass);
}

/** Map all linear USDT-M / USDC-M markets for the mega board. */
function pickMegaMarketRows(rows: OverviewApiRow[]): MarketRow[] {
  const out: MarketRow[] = [];
  for (const r of rows) {
    const quote = detectQuoteMarket(r);
    if (!quote) continue;
    const category = classifyMega(r);
    const base =
      r.underlying || r.symbol.replace(/-SWAP-(USDT|USDC)$/i, "");
    out.push({
      symbol: r.symbol,
      label: megaLabel(r, quote),
      name: base,
      href: `/market/${encodeURIComponent(r.symbol)}`,
      tradeHref: `/futures?symbol=${encodeURIComponent(r.symbol)}`,
      category,
      tone: toneForClass(r.assetClass),
      live: true,
      price: r.last,
      change: r.change24hPct,
      iconUrl: r.iconUrl,
      quoteMarket: quote,
      underlying: base,
      assetClass: r.assetClass || "crypto",
      categories: r.categories ?? [],
      forexTier:
        r.forexTier ?? classifyForexTier(r.underlying, r.quoteAsset),
      cryptoSector:
        r.cryptoSector ?? classifyCryptoSector(r.categories),
      volumeQuote: r.volumeQuote ?? null,
    });
  }
  return out.sort((a, b) => (b.volumeQuote ?? 0) - (a.volumeQuote ?? 0));
}
export function MegaPanel({
  items,
  panel,
  onNavigate,
}: {
  items: MegaChild[];
  panel: MegaPanelKind;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const [q, setQ] = useState("");
  const [mainTab, setMainTab] = useState<MegaMainTab>("hot");
  const [fxSub, setFxSub] = useState<ForexTier | "all">("all");
  const [cryptoSub, setCryptoSub] = useState<CryptoSectorId | "all">("all");
  const [stockSub, setStockSub] = useState<StockKind | "all">("all");
  const [quoteMarket, setQuoteMarket] = useState<QuoteMarket>("USDT");
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(panel === "markets");
  const [megaLeaders, setMegaLeaders] = useState<
    Array<{
      accountId: number;
      name: string;
      roiPct: number;
      currentCopiers: number;
      maxCopiers: number;
    }>
  >([]);

  useEffect(() => {
    if (panel !== "copytrade") return;
    let alive = true;
    void api
      .get<
        Array<{
          accountId: number;
          name: string;
          roiPct: number;
          currentCopiers: number;
          maxCopiers: number;
        }>
      >("/copy-trade/leaders")
      .then((res) => {
        if (!alive || !Array.isArray(res.data)) return;
        setMegaLeaders(res.data.slice(0, 3));
      })
      .catch(() => {
        if (alive) setMegaLeaders([]);
      });
    return () => {
      alive = false;
    };
  }, [panel]);

  useEffect(() => {
    if (panel !== "markets") return;
    let alive = true;
    const load = async (isInitial: boolean) => {
      if (isInitial) setMarketsLoading(true);
      try {
        const specs: { assetClass?: string; limit: number }[] = [
          { limit: 400 },
          { assetClass: "crypto", limit: 200 },
          { assetClass: "forex", limit: 80 },
          { assetClass: "metal", limit: 40 },
          { assetClass: "commodity", limit: 40 },
          { assetClass: "stock", limit: 120 },
          { assetClass: "index", limit: 40 },
        ];
        const payloads = await Promise.all(
          specs.map((s) =>
            api.get<{ rows?: OverviewApiRow[] }>("/toobit/market/overview", {
              params: { status: "TRADING", ...s },
            }),
          ),
        );
        if (!alive) return;
        const bySymbol = new Map<string, OverviewApiRow>();
        for (const res of payloads) {
          for (const r of res.data?.rows ?? []) {
            if (!bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
          }
        }
        const next = pickMegaMarketRows([...bySymbol.values()]);
        if (next.length) setMarkets(next);
      } catch {
        /* keep fallback MARKET_SYMBOLS prices */
        const next = await Promise.all(
          MARKET_SYMBOLS.filter((m) => m.live).map(async (m) => {
            try {
              const res = await api.get<{
                last?: number;
                change24hPct?: number;
              }>("/toobit/market/ticker", { params: { symbol: m.symbol } });
              return {
                symbol: m.symbol,
                label: m.label,
                name: m.name,
                href: m.href,
                tradeHref:
                  m.tradeHref ??
                  `/futures?symbol=${encodeURIComponent(m.symbol)}`,
                category: m.category as Exclude<MegaMainTab, "hot">,
                tone: m.tone,
                live: m.live,
                price: Number(res.data?.last) || null,
                change:
                  res.data?.change24hPct != null
                    ? Number(res.data.change24hPct)
                    : null,
                quoteMarket: "USDT" as QuoteMarket,
                underlying: m.name,
                assetClass: m.category,
                categories: [] as string[],
                volumeQuote: null as number | null,
              } satisfies MarketRow;
            } catch {
              return {
                symbol: m.symbol,
                label: m.label,
                name: m.name,
                href: m.href,
                tradeHref:
                  m.tradeHref ??
                  `/futures?symbol=${encodeURIComponent(m.symbol)}`,
                category: m.category as Exclude<MegaMainTab, "hot">,
                tone: m.tone,
                live: m.live,
                price: null,
                change: null,
                quoteMarket: "USDT" as QuoteMarket,
                underlying: m.name,
                assetClass: m.category,
                categories: [] as string[],
                volumeQuote: null as number | null,
              } satisfies MarketRow;
            }
          }),
        );
        if (alive && next.length) setMarkets(next);
      } finally {
        if (alive && isInitial) setMarketsLoading(false);
      }
    };
    void load(true);
    const id = setInterval(() => void load(false), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [panel]);

  useEffect(() => {
    if (mainTab === "forex") setFxSub("all");
    if (mainTab === "crypto") setCryptoSub("all");
    if (mainTab === "stocks") setStockSub("all");
  }, [mainTab]);

  const quoteTabs: { id: QuoteMarket; key: string }[] = [
    { id: "USDT", key: "nav.quoteUsdt" },
    { id: "USDC", key: "nav.quoteUsdc" },
  ];

  const mainTabs: { id: MegaMainTab; key: string }[] = [
    { id: "hot", key: "home.showcase.hot" },
    { id: "forex", key: "home.catForex" },
    { id: "crypto", key: "home.catCrypto" },
    { id: "stocks", key: "home.catStocks" },
    { id: "metals", key: "home.catMetals" },
    { id: "oil", key: "home.catOilGold" },
  ];

  const matchesQuoteRail = (m: MarketRow) => {
    const rail = m.quoteMarket ?? "USDT";
    if (quoteMarket === "USDC") return rail === "USDC";
    // USDT tab also shows USD-settlement TradFi (forex / metals)
    return rail === "USDT" || String(rail) === "USD";
  };

  const classRows = useMemo(() => {
    const byQuote = markets.filter(matchesQuoteRail);
    if (mainTab === "hot") return byQuote;
    return byQuote.filter((m) => m.category === mainTab);
  }, [markets, mainTab, quoteMarket]);

  const cryptoSectorCounts = useMemo(() => {
    const map = new Map<CryptoSectorId, number>();
    for (const r of markets) {
      if (!matchesQuoteRail(r)) continue;
      if (r.category !== "crypto") continue;
      const s = rowCryptoSector(r);
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    return map;
  }, [markets, quoteMarket]);

  const forexTierCounts = useMemo(() => {
    const map = new Map<ForexTier, number>();
    for (const r of markets) {
      if (!matchesQuoteRail(r)) continue;
      if (r.category !== "forex") continue;
      const tier = rowForexTier(r);
      if (!tier) continue;
      map.set(tier, (map.get(tier) ?? 0) + 1);
    }
    return map;
  }, [markets, quoteMarket]);

  const stockKindCounts = useMemo(() => {
    const map = new Map<StockKind, number>();
    for (const r of markets) {
      if (!matchesQuoteRail(r)) continue;
      if (r.category !== "stocks") continue;
      const kind = rowStockKind(r);
      if (!kind) continue;
      map.set(kind, (map.get(kind) ?? 0) + 1);
    }
    return map;
  }, [markets, quoteMarket]);

  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    let list = classRows;
    if (mainTab === "forex" && fxSub !== "all") {
      list = list.filter((r) => rowForexTier(r) === fxSub);
    } else if (mainTab === "crypto" && cryptoSub !== "all") {
      list = list.filter((r) => rowCryptoSector(r) === cryptoSub);
    } else if (mainTab === "stocks" && stockSub !== "all") {
      list = list.filter((r) => rowStockKind(r) === stockSub);
    }
    if (!needle) return list;
    return list.filter(
      (m) =>
        m.label.toUpperCase().includes(needle) ||
        m.name.toUpperCase().includes(needle) ||
        m.symbol.toUpperCase().includes(needle) ||
        m.underlying.toUpperCase().includes(needle),
    );
  }, [classRows, q, mainTab, fxSub, cryptoSub, stockSub]);

  const catName = (row: MarketRow) => {
    if (row.category === "forex") {
      const tier = rowForexTier(row);
      return tier
        ? `${t(lang, "home.catForex")} · ${tier.toUpperCase()}`
        : t(lang, "home.catForex");
    }
    if (row.category === "crypto") {
      const sector = rowCryptoSector(row);
      const opt = CRYPTO_SECTOR_OPTIONS.find((o) => o.id === sector);
      return opt ? t(lang, opt.key) : t(lang, "home.catCrypto");
    }
    if (row.category === "stocks") {
      const kind = rowStockKind(row);
      if (kind === "index") return t(lang, "home.sub.indices");
      return t(lang, "home.sub.stocks");
    }
    if (row.category === "oil") return t(lang, "home.catOilGold");
    if (row.category === "metals") return t(lang, "home.catMetals");
    return t(lang, "nav.catAll");
  };

  return (
    <div
      className="isolate grid h-full min-h-0 w-full max-h-full flex-1 grid-cols-1 overflow-hidden rounded-sm md:grid-cols-[minmax(340px,0.95fr)_minmax(420px,1.15fr)]"
      style={{ backgroundColor: "#1c1c1e" }}
    >
      <div
        className="flex flex-col gap-0.5 border-white/10 p-2 md:border-e md:p-3"
        style={{ backgroundColor: "#1c1c1e" }}
      >
        {items.map((child) => {
          const Icon = child.icon;
          const routeActive = pathMatches(child.href, pathname);
          return (
            <Link
              key={child.href}
              href={child.href}
              onClick={onNavigate}
              className={`group flex items-center gap-3.5 rounded-sm px-3 py-3 transition-colors duration-75 ${
                routeActive
                  ? "bg-white/[0.08]"
                  : "hover:bg-white/[0.06]"
              }`}
            >
              <span
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-sm transition-colors duration-75 ${
                  routeActive
                    ? "bg-brand-500/20 text-brand-400"
                    : "bg-white/[0.06] text-zinc-300 group-hover:bg-brand-500/15 group-hover:text-brand-400"
                }`}
              >
                <Icon size={20} strokeWidth={1.7} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold tracking-tight text-white">
                    {child.label}
                  </span>
                  {child.badge === "new" && (
                    <span
                      className="rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#09090b]"
                      style={{ background: "#F7A600" }}
                    >
                      {t(lang, "nav.badgeNew")}
                    </span>
                  )}
                  {child.badge === "soon" && (
                    <span className="rounded-sm bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-400">
                      {t(lang, "nav.badgeSoon")}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-zinc-400">
                  {child.desc}
                </span>
              </span>
              <ArrowRight
                size={16}
                className="-translate-x-0.5 shrink-0 text-zinc-500 opacity-0 transition duration-75 group-hover:translate-x-0 group-hover:opacity-70"
              />
            </Link>
          );
        })}
      </div>

      <div
        className="flex min-h-0 flex-col overflow-hidden p-3.5"
        style={{ backgroundColor: "#161618" }}
      >
        {panel === "markets" ? (
          <>
            <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {t(lang, "nav.megaPairsHint")}
                {!marketsLoading && filtered.length > 0 ? (
                  <span className="ms-1.5 font-normal normal-case tracking-normal text-zinc-600">
                    ({filtered.length})
                  </span>
                ) : null}
              </p>
              <Link
                href="/market"
                onClick={onNavigate}
                className="inline-flex items-center gap-1 rounded-lg bg-brand-500/15 px-2 py-1 text-[11px] font-semibold text-brand-400 transition hover:bg-brand-500/25"
              >
                {t(lang, "nav.marketsLink")}
                <ArrowRight size={12} />
              </Link>
            </div>

            <label className="relative mb-2 block shrink-0">
              <Search
                size={14}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t(lang, "nav.megaSearch")}
                className="w-full rounded-xl border border-white/10 py-2 pe-3 ps-9 text-[12px] text-white outline-none placeholder:text-zinc-500 focus:border-brand-500/40"
                style={{ backgroundColor: "#0f0f11" }}
              />
            </label>

            <div className="mb-2 flex shrink-0 gap-1 rounded-xl bg-black/30 p-0.5">
              {quoteTabs.map((qt) => {
                const active = quoteMarket === qt.id;
                return (
                  <button
                    key={qt.id}
                    type="button"
                    onClick={() => setQuoteMarket(qt.id)}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold tracking-wide transition ${
                      active
                        ? qt.id === "USDC"
                          ? "bg-[#2775CA]/25 text-[#5B9FE3] ring-1 ring-[#2775CA]/40"
                          : "bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {t(lang, qt.key)}
                  </button>
                );
              })}
            </div>

            <div className="mb-1.5 flex shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {mainTabs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setMainTab(c.id)}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                    mainTab === c.id
                      ? "bg-brand-500/20 text-brand-400"
                      : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  {t(lang, c.key)}
                </button>
              ))}
            </div>

            {mainTab === "forex" ||
            mainTab === "crypto" ||
            mainTab === "stocks" ? (
              <div className="mb-2 flex shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {mainTab === "forex"
                  ? FOREX_TIER_OPTIONS.filter(
                      (o) =>
                        o.id === "all" ||
                        (forexTierCounts.get(o.id as ForexTier) ?? 0) > 0,
                    ).map((o) => {
                      const active = fxSub === o.id;
                      const count =
                        o.id === "all"
                          ? classRows.length
                          : (forexTierCounts.get(o.id as ForexTier) ?? 0);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setFxSub(o.id)}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold transition ${
                            active
                              ? "bg-white text-[#111114]"
                              : "bg-white/[0.04] text-zinc-500 ring-1 ring-white/[0.06] hover:text-zinc-300"
                          }`}
                        >
                          {t(lang, o.key)}
                          <span className="ms-1 font-mono opacity-60">{count}</span>
                        </button>
                      );
                    })
                  : null}
                {mainTab === "crypto"
                  ? CRYPTO_SECTOR_OPTIONS.filter(
                      (o) =>
                        o.id === "all" ||
                        (cryptoSectorCounts.get(o.id as CryptoSectorId) ?? 0) >
                          0,
                    ).map((o) => {
                      const active = cryptoSub === o.id;
                      const count =
                        o.id === "all"
                          ? classRows.length
                          : (cryptoSectorCounts.get(o.id as CryptoSectorId) ??
                            0);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setCryptoSub(o.id)}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold transition ${
                            active
                              ? "bg-white text-[#111114]"
                              : "bg-white/[0.04] text-zinc-500 ring-1 ring-white/[0.06] hover:text-zinc-300"
                          }`}
                        >
                          {t(lang, o.key)}
                          <span className="ms-1 font-mono opacity-60">{count}</span>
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
                          ? classRows.length
                          : (stockKindCounts.get(o.id as StockKind) ?? 0);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setStockSub(o.id)}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold transition ${
                            active
                              ? "bg-white text-[#111114]"
                              : "bg-white/[0.04] text-zinc-500 ring-1 ring-white/[0.06] hover:text-zinc-300"
                          }`}
                        >
                          {t(lang, o.key)}
                          <span className="ms-1 font-mono opacity-60">{count}</span>
                        </button>
                      );
                    })
                  : null}
              </div>
            ) : (
              <div className="mb-2" />
            )}

            <div className="grid max-h-[min(300px,36vh)] min-h-0 flex-1 grid-cols-2 content-start gap-1 overflow-y-auto scroll-thin">
              {marketsLoading
                ? Array.from({ length: 12 }, (_, i) => (
                    <MegaMarketRowSkeleton key={`sk-${i}`} />
                  ))
                : filtered.map((m) => {
                    const up = (m.change ?? 0) >= 0;
                    return (
                      <Link
                        key={m.symbol}
                        href={m.tradeHref || m.href}
                        onClick={onNavigate}
                        className="flex items-center gap-2 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.06]"
                      >
                        {m.iconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={m.iconUrl}
                            alt=""
                            width={28}
                            height={28}
                            className="h-7 w-7 rounded-full bg-white/[0.04] object-cover"
                          />
                        ) : (
                          <span
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[9px] font-bold"
                            style={{
                              backgroundColor: `${m.tone}33`,
                              color: m.tone,
                            }}
                          >
                            {m.label.replace("/", "").slice(0, 2)}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1">
                            <span className="block truncate text-[12px] font-semibold text-white">
                              {m.label}
                            </span>
                            {m.quoteMarket === "USDC" ? (
                              <span className="shrink-0 rounded px-1 py-px text-[8px] font-bold uppercase tracking-wide text-[#5B9FE3] ring-1 ring-[#2775CA]/35">
                                USDC
                              </span>
                            ) : null}
                          </span>
                          <span className="block truncate text-[9px] text-zinc-500">
                            {catName(m)}
                          </span>
                        </span>
                        <span className="shrink-0 text-end">
                          {m.price != null ? (
                            <>
                              <span className="block font-mono text-[11px] tabular-nums text-white">
                                {fmtMarketPrice(m.price)}
                              </span>
                              <span
                                className={`block font-mono text-[9px] tabular-nums ${
                                  up ? "text-brand-400" : "text-loss-500"
                                }`}
                              >
                                {m.change != null
                                  ? fmtMarketPct(m.change)
                                  : "—"}
                              </span>
                            </>
                          ) : (
                            <span className="inline-flex flex-col items-end gap-1">
                              <Skeleton className="h-3 w-14" />
                              <Skeleton className="h-2 w-10" />
                            </span>
                          )}
                        </span>
                      </Link>
                    );
                  })}
              {!marketsLoading && filtered.length === 0 && (
                <p className="col-span-2 px-2 py-6 text-center text-[12px] text-zinc-500">
                  {t(lang, "nav.megaNoPairs")}
                </p>
              )}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
              {marketsLoading
                ? t(lang, "nav.megaAssetHint")
                : filtered.length > 0
                  ? `${filtered.length} · ${t(lang, "nav.megaAssetHint")}`
                  : t(lang, "nav.megaAssetHint")}
            </p>
          </>
        ) : panel === "copytrade" ? (
          <div className="flex min-h-[260px] flex-1 flex-col">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white">
                <Trophy size={14} className="text-amber-400" />
                {t(lang, "nav.copyLeaderboard")}
              </p>
              <Link
                href="/copy-trade"
                onClick={onNavigate}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 transition hover:text-brand-400"
              >
                {t(lang, "nav.copyMore")}
                <ArrowRight size={12} />
              </Link>
            </div>
            {megaLeaders.length === 0 ? (
              <div
                className="flex flex-1 flex-col items-center justify-center rounded-sm border border-white/10 px-4 py-8 text-center"
                style={{ backgroundColor: "#0f0f11" }}
              >
                <p className="text-[13px] text-zinc-400">
                  {t(lang, "copy.leadersEmpty")}
                </p>
                <Link
                  href="/copy-trade/become"
                  onClick={onNavigate}
                  className="mt-4 text-[12px] font-semibold text-brand-400 hover:text-brand-300"
                >
                  {t(lang, "nav.copyBeLead")}
                </Link>
              </div>
            ) : (
              <div className="grid flex-1 grid-cols-3 items-end gap-2">
                {[1, 0, 2].map((rankIdx) => {
                  const leader = megaLeaders[rankIdx];
                  if (!leader) {
                    return <div key={`empty-${rankIdx}`} />;
                  }
                  const place = rankIdx + 1;
                  const themes = {
                    1: {
                      ring: "ring-amber-400/70",
                      bg: "from-amber-500/25 to-transparent",
                      badge: "bg-amber-400 text-[#09090b]",
                    },
                    2: {
                      ring: "ring-zinc-300/60",
                      bg: "from-zinc-400/20 to-transparent",
                      badge: "bg-zinc-300 text-[#09090b]",
                    },
                    3: {
                      ring: "ring-orange-400/60",
                      bg: "from-orange-500/20 to-transparent",
                      badge: "bg-orange-400 text-[#09090b]",
                    },
                  } as const;
                  const theme = themes[place as 1 | 2 | 3];
                  const initials = leader.name.slice(0, 2).toUpperCase();
                  return (
                    <Link
                      key={leader.accountId}
                      href={`/copy-trade/trader/${leader.accountId}`}
                      onClick={onNavigate}
                      className={`relative flex flex-col items-center rounded-xl bg-gradient-to-b ${theme.bg} px-1.5 pb-3 pt-4 transition hover:bg-white/[0.04] ${
                        place === 1 ? "min-h-[200px]" : "min-h-[168px]"
                      }`}
                    >
                      <span
                        className={`relative grid place-items-center rounded-full bg-white/10 text-[11px] font-bold text-white ring-2 ${theme.ring} ${
                          place === 1 ? "h-14 w-14" : "h-12 w-12"
                        }`}
                      >
                        {initials}
                        <span
                          className={`absolute -bottom-1.5 grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${theme.badge}`}
                        >
                          {place}
                        </span>
                      </span>
                      <p className="mt-3 max-w-full truncate text-center text-[12px] font-semibold text-white">
                        {leader.name}
                      </p>
                      <p className="mt-1 font-mono text-[10px] tabular-nums text-zinc-500">
                        {leader.currentCopiers}/{leader.maxCopiers}
                      </p>
                      <p className="mt-2 text-[10px] uppercase tracking-wide text-zinc-500">
                        ROI
                      </p>
                      <p className="font-mono text-[13px] font-semibold tabular-nums text-brand-400">
                        {leader.roiPct.toFixed(2)}%
                      </p>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        ) : panel === "company" ? (
          <div
            className="flex flex-1 flex-col justify-between gap-5 rounded-sm border border-white/10 p-5"
            style={{ backgroundColor: "#0f0f11" }}
          >
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-sm bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                <Landmark size={22} strokeWidth={1.7} />
              </span>
              <p className="mt-4 text-[15px] font-semibold tracking-tight text-white">
                {t(lang, "nav.more")}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
                {t(lang, "about.sub")}
              </p>
            </div>
            <Link
              href="/partners"
              onClick={onNavigate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "nav.becomeBroker")}
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : panel === "earn" ? (
          <div
            className="flex flex-1 flex-col justify-between gap-5 rounded-sm border border-white/10 p-5"
            style={{ backgroundColor: "#0f0f11" }}
          >
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-sm bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                <Layers size={22} strokeWidth={1.7} />
              </span>
              <p className="mt-4 text-[15px] font-semibold tracking-tight text-white">
                {t(lang, "nav.megaEarnTitle")}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
                {t(lang, "nav.megaEarnBody")}
              </p>
            </div>
            <Link
              href="/staking"
              onClick={onNavigate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "nav.megaEarnCta")}
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : panel === "ai" ? (
          <div
            className="flex flex-1 flex-col justify-between gap-5 rounded-sm border border-white/10 p-5"
            style={{ backgroundColor: "#0f0f11" }}
          >
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-sm bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                <Sparkles size={22} strokeWidth={1.7} />
              </span>
              <p className="mt-4 text-[15px] font-semibold tracking-tight text-white">
                {t(lang, "nav.megaAiTitle")}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
                {t(lang, "nav.megaAiBody")}
              </p>
            </div>
            <Link
              href="/intelligence"
              onClick={onNavigate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "nav.megaAiCta")}
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div
            className="flex flex-1 flex-col justify-between gap-5 rounded-sm border border-white/10 p-5"
            style={{ backgroundColor: "#0f0f11" }}
          >
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-sm bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                <Bot size={22} strokeWidth={1.7} />
              </span>
              <p className="mt-4 text-[15px] font-semibold tracking-tight text-white">
                {t(lang, "nav.megaAutoTitle")}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
                {t(lang, "nav.megaAutoBody")}
              </p>
            </div>
            <Link
              href="/dashboard"
              onClick={onNavigate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "nav.megaAutoCta")}
              <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
