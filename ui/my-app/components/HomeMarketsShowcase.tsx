"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Flame } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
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
  fadeUpViewport,
  listItem,
  listStagger,
  motionEase,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { fetchBitpinFxBoard, formatToman } from "@/lib/wallet-toman";

type OverviewRow = {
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
  displayName?: string | null;
  last: number | null;
  change24hPct: number | null;
  volumeQuote: number | null;
  sparkline?: number[];
};

type MainTab = "hot" | "forex" | "crypto" | "stocks" | "metals" | "oil";

const GOLD = new Set(["XAU", "XAUT", "PAXG"]);
const OIL = new Set(["XTI", "XBR", "NG", "WTI", "BRENT", "USOIL", "UKOIL"]);

const MAIN_PAGE = 8;
const SIDE_PAGE = 4;

function isUsdtQuoted(row: OverviewRow) {
  const qm = (row.quoteMarket ?? "").toUpperCase();
  if (qm === "USDC") return false;
  if (qm === "USDT" || qm === "USD") return true;
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDC") return false;
  if (q === "USDT" || q === "USD") return true;
  return (
    /-SWAP-USDT$/i.test(row.symbol) ||
    (/-SWAP-USD$/i.test(row.symbol) && !/-SWAP-USDC$/i.test(row.symbol))
  );
}

function classify(row: OverviewRow): MainTab | "other" {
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

function rowForexTier(row: OverviewRow): ForexTier | null {
  return (
    row.forexTier ??
    classifyForexTier(row.underlying, row.quoteAsset)
  );
}

function rowCryptoSector(row: OverviewRow): CryptoSectorId {
  return row.cryptoSector ?? classifyCryptoSector(row.categories);
}

function rowStockKind(row: OverviewRow): StockKind | null {
  return classifyStockKind(row.assetClass);
}

function subLabel(row: OverviewRow): string {
  const ac = (row.assetClass || "").toLowerCase();
  if (ac === "forex") {
    const tier = rowForexTier(row);
    return tier ? `FOREX · ${tier.toUpperCase()}` : "FOREX";
  }
  if (ac === "crypto") {
    return `CRYPTO · ${rowCryptoSector(row).toUpperCase()}`;
  }
  if (ac === "stock") return "STOCK";
  if (ac === "index") return "INDEX";
  return (row.assetClass || "perp").toUpperCase();
}

function tickerLabel(row: OverviewRow) {
  const base =
    row.underlying || row.symbol.replace(/-SWAP-(USDT|USDC|USD)$/i, "");
  const quote = (row.quoteAsset || "USDT").toUpperCase();
  if ((row.assetClass || "").toLowerCase() === "forex") {
    const q = quote === "USDT" || quote === "USDC" ? "USD" : quote;
    return `${base}${q}`;
  }
  return `${base}${quote}`;
}

function tomanPrice(last: number | null, usdtToman: number) {
  if (last == null || !(last > 0) || !(usdtToman > 0)) return null;
  return Math.round(last * usdtToman);
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  if (!points.length || points.every((p) => !(p > 0))) {
    return <span className="inline-block h-7 w-[72px] rounded bg-white/[0.03]" />;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 72;
  const h = 28;
  const d = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * w;
      const y = h - ((p - min) / span) * (h - 2) - 1;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path
        d={d}
        fill="none"
        stroke={up ? "#04ac79" : "#f43f5e"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AssetIcon({ url, label }: { url: string | null; label: string }) {
  const [broken, setBroken] = useState(false);
  const initials =
    label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={32}
        height={32}
        className="h-8 w-8 rounded-full bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-300">
      {initials}
    </span>
  );
}

function PageDots({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (p: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-1.5 py-3">
      {Array.from({ length: pages }).map((_, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Page ${i + 1}`}
          onClick={() => onChange(i)}
          className={cn(
            "h-1.5 rounded-full transition",
            i === page ? "w-4 bg-white/70" : "w-1.5 bg-white/20 hover:bg-white/35",
          )}
        />
      ))}
    </div>
  );
}

export default function HomeMarketsShowcase() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotion = useReducedMotion();

  const [rows, setRows] = useState<OverviewRow[]>([]);
  const [usdtToman, setUsdtToman] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [mainTab, setMainTab] = useState<MainTab>("hot");
  const [fxSub, setFxSub] = useState<ForexTier | "all">("major");
  const [cryptoSub, setCryptoSub] = useState<CryptoSectorId | "all">("all");
  const [stockSub, setStockSub] = useState<StockKind | "all">("all");
  const [mainPage, setMainPage] = useState(0);
  const [gainPage, setGainPage] = useState(0);
  const [volPage, setVolPage] = useState(0);

  const load = useCallback(async () => {
    setError(false);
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
      const [fx, ...payloads] = await Promise.all([
        fetchBitpinFxBoard().catch(() => null),
        ...specs.map((s) =>
          api.get<{ rows?: OverviewRow[] }>("/toobit/market/overview", {
            params: { status: "TRADING", ...s },
          }),
        ),
      ]);
      if (fx?.usdt?.toman) setUsdtToman(fx.usdt.toman);

      const bySymbol = new Map<string, OverviewRow>();
      for (const res of payloads) {
        for (const r of res.data?.rows ?? []) {
          if (!isUsdtQuoted(r)) continue;
          if (!bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
        }
      }
      setRows(
        [...bySymbol.values()].sort(
          (a, b) => (b.volumeQuote ?? 0) - (a.volumeQuote ?? 0),
        ),
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 25_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    setMainPage(0);
    if (mainTab === "forex") setFxSub("major");
    if (mainTab === "crypto") setCryptoSub("all");
    if (mainTab === "stocks") setStockSub("all");
  }, [mainTab]);

  useEffect(() => {
    setMainPage(0);
  }, [fxSub, cryptoSub, stockSub]);

  const mainTabs: { id: MainTab; key: string }[] = [
    { id: "hot", key: "home.showcase.hot" },
    { id: "forex", key: "home.catForex" },
    { id: "crypto", key: "home.catCrypto" },
    { id: "stocks", key: "home.catStocks" },
    { id: "metals", key: "home.catMetals" },
    { id: "oil", key: "home.catOilGold" },
  ];

  const classRows = useMemo(() => {
    if (mainTab === "hot") return rows;
    return rows.filter((r) => classify(r) === mainTab);
  }, [rows, mainTab]);

  const cryptoSectorCounts = useMemo(() => {
    const map = new Map<CryptoSectorId, number>();
    for (const r of rows) {
      if (classify(r) !== "crypto") continue;
      const s = rowCryptoSector(r);
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const forexTierCounts = useMemo(() => {
    const map = new Map<ForexTier, number>();
    for (const r of rows) {
      if (classify(r) !== "forex") continue;
      const tier = rowForexTier(r);
      if (!tier) continue;
      map.set(tier, (map.get(tier) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const stockKindCounts = useMemo(() => {
    const map = new Map<StockKind, number>();
    for (const r of rows) {
      if (classify(r) !== "stocks") continue;
      const kind = rowStockKind(r);
      if (!kind) continue;
      map.set(kind, (map.get(kind) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const mainList = useMemo(() => {
    if (mainTab === "hot") return classRows;
    if (mainTab === "forex") {
      if (fxSub === "all") return classRows;
      return classRows.filter((r) => rowForexTier(r) === fxSub);
    }
    if (mainTab === "crypto") {
      if (cryptoSub === "all") return classRows;
      return classRows.filter((r) => rowCryptoSector(r) === cryptoSub);
    }
    if (mainTab === "stocks") {
      if (stockSub === "all") return classRows;
      return classRows.filter((r) => rowStockKind(r) === stockSub);
    }
    return classRows;
  }, [classRows, mainTab, fxSub, cryptoSub, stockSub]);

  const mainPages = Math.max(1, Math.ceil(mainList.length / MAIN_PAGE));
  const mainSlice = mainList.slice(
    mainPage * MAIN_PAGE,
    mainPage * MAIN_PAGE + MAIN_PAGE,
  );

  const gainers = useMemo(
    () =>
      [...rows]
        .filter((r) => r.change24hPct != null && r.change24hPct > 0)
        .sort((a, b) => (b.change24hPct ?? 0) - (a.change24hPct ?? 0)),
    [rows],
  );
  const gainPages = Math.max(1, Math.ceil(Math.min(gainers.length, 12) / SIDE_PAGE));
  const gainSlice = gainers.slice(
    gainPage * SIDE_PAGE,
    gainPage * SIDE_PAGE + SIDE_PAGE,
  );

  const volumeLeaders = useMemo(() => rows.slice(0, 12), [rows]);
  const volPages = Math.max(1, Math.ceil(volumeLeaders.length / SIDE_PAGE));
  const volSlice = volumeLeaders.slice(
    volPage * SIDE_PAGE,
    volPage * SIDE_PAGE + SIDE_PAGE,
  );

  return (
    <motion.section
      className="bg-background text-zinc-200"
      dir={dir}
      initial={reduceMotion ? false : fadeUpViewport.initial}
      whileInView={reduceMotion ? undefined : fadeUpViewport.whileInView}
      viewport={fadeUpViewport.viewport}
      transition={fadeUpViewport.transition}
    >
      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
        {error && rows.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.06] bg-[#111114] px-5 py-14 text-center">
            <p className="text-[14px] text-zinc-400">
              {t(lang, "home.marketsError")}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              className="mt-4 inline-flex h-10 items-center rounded-full bg-[#2f6fed] px-5 text-[13px] font-semibold text-white"
            >
              {t(lang, "home.retry")}
            </button>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)] lg:gap-4">
            {/* ── Main: Hot / categories ── */}
            <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#111114]">
              <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.05] px-3 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-4">
                {mainTabs.map((tab) => {
                  const active = mainTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMainTab(tab.id)}
                      className={cn(
                        "relative shrink-0 px-2.5 pb-3 text-[13px] font-semibold transition sm:px-3",
                        active
                          ? "text-white"
                          : "text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {t(lang, tab.key)}
                      {active ? (
                        <motion.span
                          layoutId={reduceMotion ? undefined : "showcase-tab"}
                          className="absolute inset-x-2.5 bottom-0 h-0.5 rounded-full bg-white sm:inset-x-3"
                          transition={{ duration: 0.28, ease: motionEase }}
                        />
                      ) : null}
                    </button>
                  );
                })}
                <Link
                  href="/market"
                  className="ms-auto shrink-0 px-2 pb-3 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-300"
                >
                  {t(lang, "home.showcase.more")}
                </Link>
              </div>

              {/* Sub-category chips (admin taxonomy) */}
              {mainTab === "forex" ||
              mainTab === "crypto" ||
              mainTab === "stocks" ? (
                <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.05] px-3 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-4">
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
                            className={cn(
                              "shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition",
                              active
                                ? "bg-white text-[#111114]"
                                : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200",
                            )}
                          >
                            {t(lang, o.key)}
                            <span className="ms-1 font-mono text-[10px] opacity-60">
                              {count}
                            </span>
                          </button>
                        );
                      })
                    : null}
                  {mainTab === "crypto"
                    ? CRYPTO_SECTOR_OPTIONS.filter(
                        (o) =>
                          o.id === "all" ||
                          (cryptoSectorCounts.get(o.id as CryptoSectorId) ??
                            0) > 0,
                      ).map((o) => {
                        const active = cryptoSub === o.id;
                        const count =
                          o.id === "all"
                            ? classRows.length
                            : (cryptoSectorCounts.get(
                                o.id as CryptoSectorId,
                              ) ?? 0);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => setCryptoSub(o.id)}
                            className={cn(
                              "shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition",
                              active
                                ? "bg-white text-[#111114]"
                                : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200",
                            )}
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
                            ? classRows.length
                            : (stockKindCounts.get(o.id as StockKind) ?? 0);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => setStockSub(o.id)}
                            className={cn(
                              "shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition",
                              active
                                ? "bg-white text-[#111114]"
                                : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:text-zinc-200",
                            )}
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

              <div className="min-h-[420px] flex-1">
                {loading && rows.length === 0 ? (
                  <div className="space-y-0 px-2 py-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 px-3 py-3"
                      >
                        <span className="h-8 w-8 animate-pulse rounded-full bg-white/[0.05]" />
                        <span className="h-4 flex-1 animate-pulse rounded bg-white/[0.04]" />
                        <span className="h-4 w-16 animate-pulse rounded bg-white/[0.04]" />
                      </div>
                    ))}
                  </div>
                ) : mainSlice.length === 0 ? (
                  <p className="px-5 py-16 text-center text-[13px] text-zinc-500">
                    {t(lang, "home.marketsEmpty")}
                  </p>
                ) : (
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.ul
                      key={`${mainTab}-${fxSub}-${cryptoSub}-${stockSub}-${mainPage}`}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      variants={reduceMotion ? undefined : listStagger}
                    >
                      {mainSlice.map((r, i) => {
                        const up = (r.change24hPct ?? 0) >= 0;
                        const label = tickerLabel(r);
                        const hot = i < 3 && mainTab === "hot";
                        const toman = tomanPrice(r.last, usdtToman);
                        return (
                          <motion.li
                            key={r.symbol}
                            variants={reduceMotion ? undefined : listItem}
                            className="border-b border-white/[0.04] last:border-b-0"
                          >
                            <div className="flex items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4">
                              <AssetIcon url={r.iconUrl} label={label} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-[13px] font-semibold text-white sm:text-[14px]">
                                    {label}
                                  </span>
                                  {hot ? (
                                    <Flame
                                      size={12}
                                      className="shrink-0 text-[#2f6fed]"
                                      fill="currentColor"
                                    />
                                  ) : null}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] font-medium text-[#2f6fed]">
                                    {subLabel(r)}
                                  </span>
                                  {toman != null ? (
                                    <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                                      ≈ {formatToman(toman)}{" "}
                                      {t(lang, "home.toman")}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                              <div className="hidden shrink-0 sm:block">
                                <Sparkline
                                  points={r.sparkline ?? []}
                                  up={up}
                                />
                              </div>
                              <div className="w-[5.5rem] shrink-0 text-end sm:w-[6.5rem]">
                                <p className="font-mono text-[13px] tabular-nums text-white sm:text-[14px]">
                                  {fmtMarketPrice(r.last)}
                                </p>
                                <p
                                  className={cn(
                                    "mt-0.5 font-mono text-[12px] font-semibold tabular-nums",
                                    r.change24hPct == null
                                      ? "text-zinc-500"
                                      : up
                                        ? "text-brand-400"
                                        : "text-loss-500",
                                  )}
                                >
                                  {fmtMarketPct(r.change24hPct)}
                                </p>
                              </div>
                              <Link
                                href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                                className="inline-flex h-8 shrink-0 items-center rounded-full bg-white/[0.08] px-3.5 text-[12px] font-semibold text-white transition hover:bg-[#2f6fed]"
                              >
                                {t(lang, "market.trade")}
                              </Link>
                            </div>
                          </motion.li>
                        );
                      })}
                    </motion.ul>
                  </AnimatePresence>
                )}
              </div>
              <PageDots
                page={mainPage}
                pages={mainPages}
                onChange={(p) => setMainPage(Math.min(p, mainPages - 1))}
              />
            </div>

            {/* ── Right column ── */}
            <div className="flex flex-col gap-3 lg:gap-4">
              {/* Gainers */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#111114]">
                <div className="flex items-center gap-3 border-b border-white/[0.05] px-4 pt-3">
                  <span className="pb-3 text-[13px] font-semibold text-white">
                    {t(lang, "home.showcase.gainers")}
                    <ChevronDown
                      size={14}
                      className="ms-0.5 inline text-zinc-500"
                    />
                  </span>
                  <Link
                    href="/market"
                    className="ms-auto pb-3 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-300"
                  >
                    {t(lang, "home.showcase.more")}
                  </Link>
                </div>
                <ul className="min-h-[200px] flex-1">
                  {gainSlice.map((r) => {
                    const label = tickerLabel(r);
                    const up = (r.change24hPct ?? 0) >= 0;
                    return (
                      <li
                        key={r.symbol}
                        className="border-b border-white/[0.04] last:border-b-0"
                      >
                        <Link
                          href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                          className="flex items-center gap-2.5 px-4 py-2.5 transition hover:bg-white/[0.03]"
                        >
                          <AssetIcon url={r.iconUrl} label={label} />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">
                            {label}
                          </span>
                          <span className="shrink-0 text-end">
                            <span className="block font-mono text-[13px] tabular-nums text-white">
                              {fmtMarketPrice(r.last)}
                            </span>
                            <span
                              className={cn(
                                "block font-mono text-[12px] font-semibold tabular-nums",
                                up ? "text-brand-400" : "text-loss-500",
                              )}
                            >
                              {fmtMarketPct(r.change24hPct)}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                  {!loading && gainSlice.length === 0 ? (
                    <li className="px-4 py-10 text-center text-[12px] text-zinc-500">
                      {t(lang, "home.marketsEmpty")}
                    </li>
                  ) : null}
                </ul>
                <PageDots
                  page={gainPage}
                  pages={gainPages}
                  onChange={(p) => setGainPage(Math.min(p, gainPages - 1))}
                />
              </div>

              {/* Volume / Hot */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#111114]">
                <div className="flex items-center gap-3 border-b border-white/[0.05] px-4 pt-3">
                  <span className="pb-3 text-[13px] font-semibold text-white">
                    {t(lang, "home.showcase.volume")}
                    <ChevronDown
                      size={14}
                      className="ms-0.5 inline text-zinc-500"
                    />
                  </span>
                  <Link
                    href="/market"
                    className="ms-auto pb-3 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-300"
                  >
                    {t(lang, "home.showcase.more")}
                  </Link>
                </div>
                <ul className="min-h-[200px] flex-1">
                  {volSlice.map((r) => {
                    const label = tickerLabel(r);
                    const up = (r.change24hPct ?? 0) >= 0;
                    return (
                      <li
                        key={r.symbol}
                        className="border-b border-white/[0.04] last:border-b-0"
                      >
                        <Link
                          href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                          className="flex items-center gap-2.5 px-4 py-2.5 transition hover:bg-white/[0.03]"
                        >
                          <AssetIcon url={r.iconUrl} label={label} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-white">
                              {label}
                            </span>
                            <span className="block text-[11px] text-zinc-500">
                              {t(lang, "symbolSearch.perp")}
                            </span>
                          </span>
                          <span className="shrink-0 text-end">
                            <span className="block font-mono text-[13px] tabular-nums text-white">
                              {fmtMarketPrice(r.last)}
                            </span>
                            <span
                              className={cn(
                                "block font-mono text-[12px] font-semibold tabular-nums",
                                up ? "text-brand-400" : "text-loss-500",
                              )}
                            >
                              {fmtMarketPct(r.change24hPct)}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <PageDots
                  page={volPage}
                  pages={volPages}
                  onChange={(p) => setVolPage(Math.min(p, volPages - 1))}
                />
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-center">
          <motion.div
            whileHover={reduceMotion ? undefined : { scale: 1.03, y: -1 }}
            whileTap={reduceMotion ? undefined : { scale: 0.98 }}
          >
            <Link
              href="/wallet"
              className="inline-flex h-12 min-w-[220px] items-center justify-center rounded-full bg-[#2f6fed] px-8 text-[15px] font-semibold text-white shadow-[0_8px_28px_-8px_rgba(47,111,237,0.65)] transition hover:bg-[#3b7af5]"
            >
              {t(lang, "home.showcase.cta")}
            </Link>
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
