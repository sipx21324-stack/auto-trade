"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Briefcase,
  ChartCandlestick,
  ChevronDown,
  Coins,
  GraduationCap,
  History,
  Layers,
  Landmark,
  Menu,
  Search,
  Trophy,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Logo } from "@/components/ui";
import LanguageSelector from "@/components/LanguageSelector";
import WalletBalanceBadge from "@/components/WalletBalanceBadge";
import UserMenu from "@/components/UserMenu";
import NavOrdersMenu from "@/components/NavOrdersMenu";
import NavNotifications from "@/components/NavNotifications";
import SymbolSearch from "@/components/SymbolSearch";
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

type NavbarUser = {
  name: string;
  email?: string | null;
  id?: number | null;
  kycStatus?: string | null;
} | null;

type MegaChild = {
  href: string;
  label: string;
  desc: string;
  icon: ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;
  badge?: "new" | "soon";
};

type NavItem =
  | { type: "link"; href: string; label: string }
  | {
      type: "mega";
      id: string;
      label: string;
      children: MegaChild[];
      panel: "markets" | "autotrade" | "copytrade" | "company";
    };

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
  categories?: string[];
  forexTier?: ForexTier | null;
  cryptoSector?: CryptoSectorId | null;
  iconUrl: string | null;
  last: number | null;
  change24hPct: number | null;
  volumeQuote?: number | null;
};

const GOLD = new Set(["XAU", "XAUT", "PAXG"]);
const OIL = new Set(["XTI", "XBR", "NG", "WTI", "BRENT", "USOIL", "UKOIL"]);

function detectQuoteMarket(row: {
  symbol: string;
  quoteAsset?: string | null;
}): QuoteMarket | null {
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDT" || /-SWAP-USDT$/i.test(row.symbol)) return "USDT";
  if (q === "USDC" || /-SWAP-USDC$/i.test(row.symbol)) return "USDC";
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

function pathMatches(href: string, pathname: string) {
  if (href === "/futures") return pathname === "/futures";
  if (href === "/dashboard") {
    return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function MegaMenuPanel({
  items,
  panel,
  onNavigate,
}: {
  items: MegaChild[];
  panel: "markets" | "autotrade" | "copytrade" | "company";
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const [q, setQ] = useState("");
  const [mainTab, setMainTab] = useState<MegaMainTab>("hot");
  const [fxSub, setFxSub] = useState<ForexTier | "all">("major");
  const [cryptoSub, setCryptoSub] = useState<CryptoSectorId | "all">("all");
  const [stockSub, setStockSub] = useState<StockKind | "all">("all");
  const [quoteMarket, setQuoteMarket] = useState<QuoteMarket>("USDT");
  const [markets, setMarkets] = useState<MarketRow[]>(() =>
    MARKET_SYMBOLS.filter((m) => m.live).map((m) => ({
      symbol: m.symbol,
      label: m.label,
      name: m.name,
      href: m.href,
      tradeHref: m.tradeHref ?? `/futures?symbol=${encodeURIComponent(m.symbol)}`,
      category: (m.category === "metals" ? "metals" : m.category) as Exclude<
        MegaMainTab,
        "hot"
      >,
      tone: m.tone,
      live: m.live,
      price: null,
      change: null,
      quoteMarket: "USDT" as QuoteMarket,
      underlying: m.name,
      assetClass: m.category === "crypto" ? "crypto" : m.category,
      categories: [],
      volumeQuote: null,
    })),
  );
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
    const load = async () => {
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
      }
    };
    void load();
    const id = setInterval(() => void load(), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [panel]);

  useEffect(() => {
    if (mainTab === "forex") setFxSub("major");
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

  const classRows = useMemo(() => {
    const byQuote = markets.filter(
      (m) => (m.quoteMarket ?? "USDT") === quoteMarket,
    );
    if (mainTab === "hot") return byQuote;
    return byQuote.filter((m) => m.category === mainTab);
  }, [markets, mainTab, quoteMarket]);

  const cryptoSectorCounts = useMemo(() => {
    const map = new Map<CryptoSectorId, number>();
    for (const r of markets) {
      if ((r.quoteMarket ?? "USDT") !== quoteMarket) continue;
      if (r.category !== "crypto") continue;
      const s = rowCryptoSector(r);
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    return map;
  }, [markets, quoteMarket]);

  const forexTierCounts = useMemo(() => {
    const map = new Map<ForexTier, number>();
    for (const r of markets) {
      if ((r.quoteMarket ?? "USDT") !== quoteMarket) continue;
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
      if ((r.quoteMarket ?? "USDT") !== quoteMarket) continue;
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
                {filtered.length > 0 ? (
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
              {filtered.map((m) => {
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
                            {m.change != null ? fmtMarketPct(m.change) : "—"}
                          </span>
                        </>
                      ) : (
                        <span className="rounded bg-white/10 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-zinc-400">
                          {t(lang, "nav.badgeSoon")}
                        </span>
                      )}
                    </span>
                  </Link>
                );
              })}
              {filtered.length === 0 && (
                <p className="col-span-2 px-2 py-6 text-center text-[12px] text-zinc-500">
                  {t(lang, "nav.megaNoPairs")}
                </p>
              )}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
              {filtered.length > 0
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
                {t(lang, "nav.company")}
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

function DesktopMega({
  label,
  items,
  panel,
  active,
}: {
  label: string;
  items: MegaChild[];
  panel: "markets" | "autotrade" | "copytrade" | "company";
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLLIElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 16;
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const width = Math.min(980, vw - pad * 2);
    let left = r.left + r.width / 2 - width / 2;
    left = Math.max(pad, Math.min(left, vw - width - pad));
    const top = Math.round(r.bottom + 8);
    const maxHeight = Math.max(260, Math.min(520, vh - top - pad));
    setCoords({ top, left, width, maxHeight });
  }, []);

  useEffect(() => {
    clearTimers();
    setOpen(false);
  }, [pathname, clearTimers]);

  useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    place();
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) {
        return;
      }
      clearTimers();
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        clearTimers();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  function openSoon() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (open) {
      place();
      return;
    }
    if (openTimer.current) return;
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      window.dispatchEvent(
        new CustomEvent("celorax:mega-open", { detail: { id: panel } }),
      );
      place();
      setOpen(true);
    }, 140);
  }

  function closeSoon() {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, 240);
  }

  function closeNow() {
    clearTimers();
    setOpen(false);
  }

  function toggleClick() {
    clearTimers();
    if (open) {
      setOpen(false);
      return;
    }
    window.dispatchEvent(
      new CustomEvent("celorax:mega-open", { detail: { id: panel } }),
    );
    place();
    setOpen(true);
  }

  useEffect(() => {
    const onPeer = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id && id !== panel) closeNow();
    };
    window.addEventListener("celorax:mega-open", onPeer);
    return () => window.removeEventListener("celorax:mega-open", onPeer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);

  const portal =
    open &&
    coords &&
    typeof document !== "undefined" &&
    createPortal(
      <>
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 bg-black/35"
          style={{ zIndex: 2147483000 }}
        />
        <div
          aria-hidden
          className="fixed"
          style={{
            top: Math.max(0, coords.top - 12),
            left: coords.left,
            width: coords.width,
            height: 16,
            zIndex: 2147483001,
          }}
          onMouseEnter={openSoon}
          onMouseLeave={closeSoon}
        />
        <div
          ref={menuRef}
          style={{
            top: coords.top,
            left: coords.left,
            width: coords.width,
            maxHeight: coords.maxHeight,
            zIndex: 2147483002,
          }}
          className="fixed flex flex-col overflow-hidden rounded-2xl bg-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.35),0_12px_32px_rgba(0,0,0,0.5)]"
          onMouseEnter={openSoon}
          onMouseLeave={closeSoon}
        >
          <MegaMenuPanel
            items={items}
            panel={panel}
            onNavigate={closeNow}
          />
        </div>
      </>,
      document.body,
    );

  return (
    <li
      ref={triggerRef}
      className="relative"
      onMouseEnter={openSoon}
      onMouseLeave={closeSoon}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={toggleClick}
        className={`relative flex items-center gap-1 rounded-xl px-3.5 py-2 text-[13px] font-medium tracking-wide transition-colors duration-150 ${
          active || open
            ? "bg-white/[0.08] text-foreground"
            : "text-muted hover:bg-white/[0.05] hover:text-foreground"
        }`}
      >
        {label}
        <ChevronDown
          size={14}
          className={`opacity-70 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {portal}
    </li>
  );
}

function MobileMegaGroup({
  label,
  items,
  defaultOpen,
  onNavigate,
}: {
  label: string;
  items: MegaChild[];
  defaultOpen: boolean;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pathname = usePathname();

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-foreground"
      >
        {label}
        <ChevronDown
          size={16}
          className={`text-muted transition ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <ul className="mb-2 space-y-1.5 px-1 pb-1">
          {items.map((child) => {
            const Icon = child.icon;
            const childActive = pathMatches(child.href, pathname);
            return (
              <li key={child.href}>
                <Link
                  href={child.href}
                  onClick={onNavigate}
                  className={`flex items-start gap-3.5 rounded-lg px-3.5 py-3 transition-colors duration-75 ${
                    childActive
                      ? "bg-surface-sunken"
                      : "hover:bg-surface-sunken/60"
                  }`}
                >
                  <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-md bg-white/[0.04] text-brand-400 ring-1 ring-white/[0.08]">
                    <Icon size={18} strokeWidth={1.7} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-foreground">
                      {child.label}
                      {child.badge === "new" && (
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#09090b]"
                          style={{ background: "#F7A600" }}
                        >
                          NEW
                        </span>
                      )}
                      {child.badge === "soon" && (
                        <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold text-muted">
                          SOON
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-muted">
                      {child.desc}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export default function Navbar({ user }: { user?: NavbarUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [symbolSearchOpen, setSymbolSearchOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const openSymbolSearch = useCallback(() => {
    setMobileOpen(false);
    setSymbolSearchOpen(true);
  }, []);

  const onSymbolSelect = useCallback(
    (symbol: string) => {
      router.push(`/futures?symbol=${encodeURIComponent(symbol)}`);
    },
    [router],
  );

  const items: NavItem[] = [
    {
      type: "link",
      href: "/spot",
      label: t(lang, "nav.spot"),
    },
    {
      type: "mega",
      id: "futures",
      label: t(lang, "nav.futures"),
      panel: "markets",
      children: [
        {
          href: "/futures",
          label: t(lang, "nav.futuresLeverage"),
          desc: t(lang, "nav.futuresLeverageDesc"),
          icon: ChartCandlestick,
          badge: "new",
        },
        {
          href: "/practice",
          label: t(lang, "nav.practice"),
          desc: t(lang, "nav.practiceDesc"),
          icon: GraduationCap,
        },
      ],
    },
    {
      type: "link",
      href: "/funding",
      label: t(lang, "nav.futuresFunding"),
    },
    {
      type: "link",
      href: "/staking",
      label: t(lang, "nav.staking"),
    },
    {
      type: "link",
      href: "/portfolios",
      label: t(lang, "nav.portfolios"),
    },
    {
      type: "link",
      href: "/intelligence",
      label: t(lang, "nav.intelligence"),
    },
    {
      type: "link",
      href: "/market-scanner",
      label: t(lang, "scanner.nav"),
    },
    {
      type: "link",
      href: "/bonuses",
      label: t(lang, "nav.bonuses"),
    },
    {
      type: "link",
      href: "/news",
      label: t(lang, "nav.news"),
    },
    {
      type: "mega",
      id: "autotrade",
      label: t(lang, "nav.autotrade"),
      panel: "autotrade",
      children: [
        {
          href: "/dashboard",
          label: t(lang, "nav.autotradeDesk"),
          desc: t(lang, "nav.autotradeDeskDesc"),
          icon: Bot,
        },
        {
          href: "/history",
          label: t(lang, "nav.autotradeHistory"),
          desc: t(lang, "nav.autotradeHistoryDesc"),
          icon: History,
        },
      ],
    },
    {
      type: "mega",
      id: "copytrade",
      label: t(lang, "nav.copyTrade"),
      panel: "copytrade",
      children: [
        {
          href: "/copy-trade",
          label: t(lang, "nav.copyFollow"),
          desc: t(lang, "nav.copyFollowDesc"),
          icon: Users,
        },
        {
          href: "/copy-trade/history",
          label: t(lang, "copy.historyLink"),
          desc: t(lang, "copy.historySub"),
          icon: History,
        },
        {
          href: "/copy-trade/become",
          label: t(lang, "nav.copyBeLead"),
          desc: t(lang, "nav.copyBeLeadDesc"),
          icon: UserCog,
        },
      ],
    },
    {
      type: "link",
      href: "/wallet",
      label: t(lang, "nav.wallet"),
    },
    {
      type: "mega",
      id: "company",
      label: t(lang, "nav.company"),
      panel: "company",
      children: [
        {
          href: "/about",
          label: t(lang, "nav.about"),
          desc: t(lang, "nav.aboutDesc"),
          icon: Landmark,
        },
        {
          href: "/developers",
          label: t(lang, "nav.api"),
          desc: t(lang, "nav.apiDesc"),
          icon: Coins,
        },
        {
          href: "/partners",
          label: t(lang, "nav.becomeBroker"),
          desc: t(lang, "nav.partnersDesc"),
          icon: Users,
        },
        {
          href: "/blog",
          label: t(lang, "nav.blog"),
          desc: t(lang, "nav.blogDesc"),
          icon: History,
        },
      ],
    },
  ];

  const authLinks = [
    { href: "/login", label: t(lang, "nav.signin") },
    { href: "/register", label: t(lang, "nav.getstarted") },
  ];

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      openSymbolSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSymbolSearch]);

  const navLinks = (
    <ul className="flex items-center gap-0.5">
      {items.map((item) => {
        if (item.type === "link") {
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`relative rounded-xl px-2.5 py-2 text-[13px] font-medium tracking-wide transition-colors duration-150 xl:px-3.5 ${
                  isActive(item.href)
                    ? "bg-white/[0.08] text-foreground"
                    : "text-muted hover:bg-white/[0.05] hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        }
        const groupActive = item.children.some((c) =>
          pathMatches(c.href, pathname),
        );
        return (
          <DesktopMega
            key={item.id}
            label={item.label}
            items={item.children}
            panel={item.panel}
            active={groupActive}
          />
        );
      })}
    </ul>
  );

  return (
    <header
      data-site-navbar="1"
      className="relative z-[200] shrink-0 border-b border-border-subtle bg-background backdrop-blur-2xl"
    >
      <nav className="flex h-14 w-full min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
          <Logo size={32} showWordmark wordmarkClassName="hidden sm:flex" />
        </Link>

        <div className="hidden min-w-0 shrink-0 items-center md:flex">
          {navLinks}
        </div>

        <div className="ms-auto hidden min-w-0 shrink-0 items-center gap-1.5 md:flex sm:gap-2">
          <button
            type="button"
            onClick={openSymbolSearch}
            className="group flex h-9 w-[180px] shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-start transition hover:border-white/16 hover:bg-white/[0.05] lg:w-[200px]"
            aria-label={t(lang, "symbolSearch.title")}
          >
            <Search
              size={14}
              className="shrink-0 text-zinc-500 transition group-hover:text-zinc-300"
            />
            <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-500 group-hover:text-zinc-400">
              {t(lang, "nav.symbolSearch")}
            </span>
            <kbd className="shrink-0 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
              /
            </kbd>
          </button>
          <WalletBalanceBadge loggedIn={Boolean(user)} />
          <NavOrdersMenu />
          <NavNotifications />
          <LanguageSelector />
          {user ? (
            <UserMenu
              name={user.name}
              email={user.email}
              id={user.id}
              kycStatus={user.kycStatus}
            />
          ) : (
            authLinks.map((link, i) => (
              <Link
                key={link.href}
                href={link.href}
                className={
                  i === 0
                    ? "rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:text-foreground"
                    : "rounded-lg bg-brand-500 px-3.5 py-2 text-[13px] font-semibold text-[#09090b] shadow-[0_0_20px_-6px_rgb(4_172_121_/_0.45)] transition hover:bg-brand-400"
                }
              >
                {link.label}
              </Link>
            ))
          )}
        </div>

        <div className="ms-auto flex shrink-0 items-center gap-0.5 md:hidden">
          <button
            type="button"
            onClick={openSymbolSearch}
            aria-label={t(lang, "symbolSearch.title")}
            className="grid h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-surface-sunken/60 hover:text-foreground"
          >
            <Search size={18} />
          </button>
          <WalletBalanceBadge loggedIn={Boolean(user)} compact />
          <NavOrdersMenu />
          <NavNotifications />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="site-mobile-nav"
            aria-label={t(lang, "nav.menu")}
            className="grid h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-surface-sunken/60 hover:text-foreground"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <>
          <button
            type="button"
            aria-label={t(lang, "nav.menu")}
            className="fixed inset-0 z-40 bg-[#09090b]/55 backdrop-blur-[2px] md:hidden"
            onClick={() => setMobileOpen(false)}
          />
          <div
            id="site-mobile-nav"
            className="absolute inset-x-0 top-full z-50 max-h-[min(80vh,640px)] overflow-y-auto border-b border-border-subtle bg-background/95 px-3 pb-4 pt-2 shadow-floating backdrop-blur-2xl md:hidden"
          >
            <ul className="flex flex-col gap-0.5">
              {items.map((item) => {
                if (item.type === "link") {
                  const Icon =
                    item.href === "/wallet"
                      ? Wallet
                      : item.href === "/copy-trade"
                        ? Users
                        : item.href === "/funding"
                          ? Landmark
                          : item.href === "/staking"
                            ? Layers
                            : item.href === "/portfolios"
                              ? Briefcase
                              : item.href === "/bonuses"
                                ? Trophy
                                : Coins;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                          isActive(item.href)
                            ? "bg-surface-sunken text-foreground"
                            : "text-muted hover:bg-surface-sunken/60 hover:text-foreground"
                        }`}
                      >
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.04] text-brand-400 ring-1 ring-white/[0.06]">
                          <Icon size={16} strokeWidth={1.75} />
                        </span>
                        {item.label}
                      </Link>
                    </li>
                  );
                }
                return (
                  <MobileMegaGroup
                    key={item.id}
                    label={item.label}
                    items={item.children}
                    defaultOpen={item.children.some((c) =>
                      pathMatches(c.href, pathname),
                    )}
                    onNavigate={() => setMobileOpen(false)}
                  />
                );
              })}
            </ul>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
              <LanguageSelector />
              {user ? (
                <UserMenu
                  name={user.name}
                  email={user.email}
                  id={user.id}
                  kycStatus={user.kycStatus}
                />
              ) : (
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  {authLinks.map((link, i) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      className={
                        i === 0
                          ? "rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:text-foreground"
                          : "rounded-lg bg-brand-500 px-3.5 py-2 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                      }
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <SymbolSearch
        open={symbolSearchOpen}
        onOpenChange={setSymbolSearchOpen}
        onSelect={onSymbolSelect}
      />
    </header>
  );
}
