"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import HomeHeroSlider from "@/components/HomeHeroSlider";
import {
  AssetListSkeleton,
  FxBoardSkeleton,
} from "@/components/ui/skeletons";
import { api } from "@/lib/api-client";
import { fadeUp, staggerContainer, staggerItem } from "@/lib/motion";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import { headingFontClass } from "@/lib/typography";
import { cn } from "@/lib/utils";
import {
  fetchBitpinFxBoard,
  formatToman,
  type ChargeAssetId,
  type FxAssetQuote,
  type FxBoard,
} from "@/lib/wallet-toman";

type OverviewRow = {
  symbol: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  iconUrl: string | null;
  last: number | null;
  change24hPct: number | null;
  volumeQuote: number | null;
};

type HomeCat = "stocks" | "metals" | "oilGold" | "crypto";

const FX_META: Record<
  ChargeAssetId,
  { mark: string; chip: string; accent: string; titleKey: string }
> = {
  USDT: {
    mark: "$",
    chip: "bg-brand-600",
    accent: "text-brand-300",
    titleKey: "home.fxUsd",
  },
  EUR: {
    mark: "€",
    chip: "bg-[#1565C0]",
    accent: "text-sky-300",
    titleKey: "home.fxEur",
  },
  GBP: {
    mark: "£",
    chip: "bg-[#AD1457]",
    accent: "text-rose-300",
    titleKey: "home.fxGbp",
  },
};

const GOLD_UNDERLYING = new Set(["XAU", "XAUT", "PAXG"]);
const OIL_UNDERLYING = new Set([
  "XTI",
  "XBR",
  "NG",
  "WTI",
  "BRENT",
  "USOIL",
  "UKOIL",
]);

function isUsdtQuoted(row: OverviewRow) {
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDC" || q === "USD") return false;
  if (q === "USDT") return true;
  return /-SWAP-USDT$/i.test(row.symbol) && !/-SWAP-USDC$/i.test(row.symbol);
}

function homeCategory(row: OverviewRow): HomeCat | null {
  const u = (row.underlying || "").toUpperCase();
  const ac = (row.assetClass || "").toLowerCase();
  const isGold = GOLD_UNDERLYING.has(u) || u.includes("GOLD");
  const isOil = OIL_UNDERLYING.has(u) || ac === "commodity";

  if (isGold || isOil) return "oilGold";
  if (ac === "metal") return "metals";
  if (ac === "stock" || ac === "index") return "stocks";
  if (ac === "forex") return null;
  return "crypto";
}

function displayLabel(row: OverviewRow) {
  const base =
    row.underlying || row.symbol.replace(/-SWAP-(USDT|USDC)$/i, "");
  const quote = (row.quoteAsset || "USDT").toUpperCase();
  return `${base}/${quote}`;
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
        width={36}
        height={36}
        className="h-9 w-9 rounded-full bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-9 w-9 place-items-center rounded-full bg-surface-raised text-[11px] font-bold text-zinc-300">
      {initials}
    </span>
  );
}

export default function HomeMarketsBoard() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotion = useReducedMotion();

  const [board, setBoard] = useState<FxBoard | null>(null);
  const [fxLoading, setFxLoading] = useState(true);
  const [fxRefreshing, setFxRefreshing] = useState(false);
  const [fxError, setFxError] = useState(false);

  const [rows, setRows] = useState<OverviewRow[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketsError, setMarketsError] = useState(false);
  const [cat, setCat] = useState<HomeCat>("stocks");

  const loadFx = useCallback(async (opts?: { soft?: boolean }) => {
    if (!opts?.soft) setFxLoading(true);
    else setFxRefreshing(true);
    setFxError(false);
    try {
      const data = await fetchBitpinFxBoard();
      setBoard(data);
    } catch {
      setFxError(true);
    } finally {
      setFxLoading(false);
      setFxRefreshing(false);
    }
  }, []);

  const loadMarkets = useCallback(async () => {
    setMarketsError(false);
    try {
      const specs: { assetClass?: string; limit: number }[] = [
        { assetClass: "crypto", limit: 40 },
        { assetClass: "metal", limit: 20 },
        { assetClass: "commodity", limit: 12 },
        { assetClass: "stock", limit: 40 },
        { assetClass: "index", limit: 16 },
      ];
      const payloads = await Promise.all(
        specs.map((s) =>
          api.get<{ rows?: OverviewRow[] }>("/toobit/market/overview", {
            params: { status: "TRADING", ...s },
          }),
        ),
      );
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
      setMarketsError(true);
    } finally {
      setMarketsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFx();
    void loadMarkets();
    const fxId = setInterval(() => void loadFx({ soft: true }), 45_000);
    const mId = setInterval(() => void loadMarkets(), 20_000);
    return () => {
      clearInterval(fxId);
      clearInterval(mId);
    };
  }, [loadFx, loadMarkets]);

  const assets: FxAssetQuote[] = useMemo(() => {
    if (!board) return [];
    return [board.usdt, board.eur, board.gbp];
  }, [board]);

  const tabs: { id: HomeCat; key: string }[] = [
    { id: "stocks", key: "home.catStocks" },
    { id: "metals", key: "home.catMetals" },
    { id: "oilGold", key: "home.catOilGold" },
    { id: "crypto", key: "home.catCrypto" },
  ];

  const filtered = useMemo(
    () => rows.filter((r) => homeCategory(r) === cat).slice(0, 24),
    [rows, cat],
  );

  return (
    <div className="bg-background text-zinc-200" dir={dir}>
      {/* ── Hero: brand + product slideshow with animated SVG art ─ */}
      <section className="relative isolate min-h-[min(100dvh,920px)] overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden
          style={{
            backgroundImage: `
              radial-gradient(ellipse 90% 70% at 50% -10%, rgb(4 172 121 / 0.22), transparent 55%),
              radial-gradient(ellipse 50% 45% at 100% 30%, rgb(56 189 248 / 0.08), transparent 50%),
              radial-gradient(ellipse 40% 35% at 0% 80%, rgb(4 172 121 / 0.08), transparent 45%),
              linear-gradient(180deg, #09090b 0%, #0c0c0e 55%, #09090b 100%)
            `,
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          aria-hidden
          style={{
            backgroundImage:
              "linear-gradient(rgb(255 255 255 / 0.03) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.03) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage:
              "linear-gradient(180deg, black 0%, black 45%, transparent 85%)",
          }}
        />
        <div
          className="ambient-glow pointer-events-none absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-brand-500/10 blur-3xl"
          aria-hidden
        />

        <div className="relative">
          <HomeHeroSlider />
        </div>
      </section>

      {/* ── FX buy board (Material surface container) ─────────── */}
      <section className="relative border-t border-white/[0.06] bg-surface-sunken">
        <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
          <motion.div
            className="flex flex-wrap items-end justify-between gap-4"
            initial={reduceMotion ? false : fadeUp.initial}
            whileInView={reduceMotion ? undefined : fadeUp.animate}
            viewport={{ once: true, margin: "-80px" }}
            transition={fadeUp.transition}
          >
            <div className="max-w-lg">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
                {t(lang, "home.fxTag")}
              </p>
              <h2
                className={cn(
                  "mt-3 text-[clamp(1.5rem,3.4vw,2rem)] font-semibold tracking-tight text-white",
                  headingFontClass(dir),
                )}
              >
                {t(lang, "home.fxTitle")}
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-zinc-500">
                {t(lang, "home.fxBody")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadFx({ soft: true })}
              disabled={fxRefreshing || fxLoading}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-surface-raised px-3.5 text-[12px] font-medium text-zinc-400 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={fxRefreshing ? "animate-spin" : ""}
              />
              {t(lang, "home.refresh")}
            </button>
          </motion.div>

          <div className="mt-8">
            {fxLoading && !board ? (
              <FxBoardSkeleton />
            ) : fxError && !board ? (
              <div className="rounded-2xl bg-loss-500/10 px-5 py-10 text-center">
                <p className="text-[14px] text-zinc-300">
                  {t(lang, "home.fxError")}
                </p>
                <button
                  type="button"
                  onClick={() => void loadFx()}
                  className="mt-4 inline-flex h-10 items-center rounded-xl bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                >
                  {t(lang, "home.retry")}
                </button>
              </div>
            ) : (
              <motion.div
                className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                variants={reduceMotion ? undefined : staggerContainer}
                initial={reduceMotion ? false : "initial"}
                whileInView={reduceMotion ? undefined : "animate"}
                viewport={{ once: true, margin: "-40px" }}
              >
                {assets.map((a) => {
                  const meta = FX_META[a.id];
                  return (
                    <motion.div
                      key={a.id}
                      variants={reduceMotion ? undefined : staggerItem}
                    >
                      <Link
                        href="/wallet"
                        className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-surface px-5 py-5 shadow-elevated transition hover:bg-surface-raised"
                      >
                        <span
                          className="absolute inset-x-0 top-0 h-0.5 origin-start scale-x-0 bg-brand-500 transition duration-300 group-hover:scale-x-100"
                          aria-hidden
                        />
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`grid h-11 w-11 place-items-center rounded-2xl text-[16px] font-bold text-white ${meta.chip}`}
                            >
                              {meta.mark}
                            </span>
                            <div>
                              <p className="text-[15px] font-semibold text-white">
                                {t(lang, meta.titleKey)}
                              </p>
                              <p className="mt-0.5 text-[12px] text-zinc-500">
                                {a.label}
                              </p>
                            </div>
                          </div>
                          <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.04] text-zinc-500 transition group-hover:bg-brand-500/15 group-hover:text-brand-400">
                            <ArrowUpRight size={16} />
                          </span>
                        </div>
                        <div className="mt-6 flex items-baseline justify-between gap-2">
                          <span
                            className={`font-mono text-[1.6rem] font-semibold tabular-nums tracking-tight ${meta.accent}`}
                          >
                            {formatToman(a.toman)}
                          </span>
                          <span className="text-[12px] text-zinc-500">
                            {t(lang, "home.toman")}
                          </span>
                        </div>
                        <p className="mt-3 text-[12px] font-semibold text-brand-400">
                          {t(lang, "home.fxBuy")}
                        </p>
                      </Link>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}
          </div>
          {board?.stale ? (
            <p className="mt-3 text-center text-[12px] text-zinc-600">
              {t(lang, "home.fxStale")}
            </p>
          ) : null}
        </div>
      </section>

      {/* ── Live markets ──────────────────────────────────────── */}
      <section className="relative border-t border-white/[0.06]">
        <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
                {t(lang, "home.marketsTag")}
              </p>
              <h2
                className={cn(
                  "mt-3 text-[clamp(1.5rem,3.4vw,2rem)] font-semibold tracking-tight text-white",
                  headingFontClass(dir),
                )}
              >
                {t(lang, "home.marketsTitle")}
              </h2>
              <p className="mt-2 max-w-md text-[14px] text-zinc-500">
                {t(lang, "home.marketsBody")}
              </p>
            </div>
            <Link
              href="/market"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-surface-raised px-4 text-[13px] font-semibold text-brand-400 transition hover:bg-brand-500/15"
            >
              {t(lang, "home.marketsAll")}
              <ArrowUpRight size={14} />
            </Link>
          </div>

          {/* M3-style segmented control */}
          <div className="sticky top-0 z-10 -mx-5 mt-8 border-b border-white/[0.06] bg-background/85 px-5 py-3 backdrop-blur-xl sm:-mx-0 sm:rounded-2xl sm:border sm:border-white/[0.06] sm:bg-surface/80 sm:px-2 sm:py-2">
            <div
              className="flex gap-1 overflow-x-auto scroll-thin"
              role="tablist"
              aria-label={t(lang, "home.marketsTag")}
            >
              {tabs.map((tab) => {
                const active = cat === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCat(tab.id)}
                    className={`relative shrink-0 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition ${
                      active
                        ? "bg-brand-500 text-[#09090b]"
                        : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {t(lang, tab.key)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-2 overflow-hidden rounded-2xl bg-surface sm:mt-4 sm:shadow-elevated">
            {marketsLoading && rows.length === 0 ? (
              <div className="px-2 py-1">
                <AssetListSkeleton rows={10} />
              </div>
            ) : marketsError && rows.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <p className="text-[14px] text-zinc-400">
                  {t(lang, "home.marketsError")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMarketsLoading(true);
                    void loadMarkets();
                  }}
                  className="mt-4 inline-flex h-10 items-center rounded-xl bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                >
                  {t(lang, "home.retry")}
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <p className="text-[14px] text-zinc-500">
                  {t(lang, "home.marketsEmpty")}
                </p>
                <Link
                  href="/market"
                  className="mt-4 inline-flex text-[13px] font-semibold text-brand-400 hover:text-brand-300"
                >
                  {t(lang, "home.marketsAll")}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {filtered.map((r) => {
                  const up = (r.change24hPct ?? 0) >= 0;
                  const label = displayLabel(r);
                  return (
                    <li key={r.symbol}>
                      <Link
                        href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                        className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.035] sm:px-5"
                      >
                        <AssetIcon url={r.iconUrl} label={label} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold text-white">
                            {label}
                          </span>
                          <span className="block truncate text-[12px] text-zinc-500">
                            {r.underlying || r.symbol}
                          </span>
                        </span>
                        <span className="shrink-0 text-end">
                          <span className="block font-mono text-[15px] tabular-nums text-white">
                            {fmtMarketPrice(r.last)}
                          </span>
                          <span
                            className={`mt-0.5 inline-flex rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                              up
                                ? "bg-brand-500/15 text-brand-400"
                                : "bg-loss-500/15 text-loss-500"
                            }`}
                          >
                            {fmtMarketPct(r.change24hPct)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
