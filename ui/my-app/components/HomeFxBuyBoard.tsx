"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { FxBoardSkeleton } from "@/components/ui/skeletons";
import { api } from "@/lib/api-client";
import { fadeUp } from "@/lib/motion";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import { headingFontClass } from "@/lib/typography";
import { cn } from "@/lib/utils";
import {
  fetchBitpinFxBoard,
  formatToman,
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
  sparkline?: number[];
};

type MajorRow = {
  id: string;
  symbol: string | null;
  pair: string;
  ccy: string;
  iconUrl: string | null;
  usd: number | null;
  toman: number | null;
  change24hPct: number | null;
  sparkline: number[];
  sparkToman: number[];
  href: string;
};

/** G7 majors — keep in sync with backend tradfi-normalize. */
const FX_MAJOR_CURRENCIES = new Set([
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "NZD",
]);

const MAJOR_ORDER = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD"];

const CCY_META: Record<string, { mark: string; chip: string; nameKey?: string }> = {
  USD: { mark: "$", chip: "bg-brand-600", nameKey: "home.fxUsd" },
  EUR: { mark: "€", chip: "bg-[#1565C0]", nameKey: "home.fxEur" },
  GBP: { mark: "£", chip: "bg-[#AD1457]", nameKey: "home.fxGbp" },
  JPY: { mark: "¥", chip: "bg-[#C62828]" },
  AUD: { mark: "A$", chip: "bg-[#00897B]" },
  CAD: { mark: "C$", chip: "bg-[#D84315]" },
  CHF: { mark: "Fr", chip: "bg-[#3949AB]" },
  NZD: { mark: "N$", chip: "bg-[#5E35B1]" },
};

function isUsdtQuoted(row: OverviewRow) {
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDC") return false;
  if (q === "USDT" || q === "USD") return true;
  return (
    /-SWAP-USDT$/i.test(row.symbol) ||
    (/-SWAP-USD$/i.test(row.symbol) && !/-SWAP-USDC$/i.test(row.symbol))
  );
}

function expandPair(row: OverviewRow): string | null {
  const raw = (row.underlying || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const quote = (row.quoteAsset || "USDT")
    .toUpperCase()
    .replace(/^USDT$/, "USD")
    .replace(/^USDC$/, "USD");

  if (raw.length === 6) {
    const a = raw.slice(0, 3);
    const b = raw.slice(3);
    if (FX_MAJOR_CURRENCIES.has(a) && FX_MAJOR_CURRENCIES.has(b)) return raw;
  }
  if (FX_MAJOR_CURRENCIES.has(raw) && raw !== "USD" && quote === "USD") {
    return `${raw}USD`;
  }
  return null;
}

function isForexMajor(row: OverviewRow): boolean {
  const pair = expandPair(row);
  if (!pair) return false;
  const a = pair.slice(0, 3);
  const b = pair.slice(3);
  return a === "USD" || b === "USD";
}

/** Toman price of 1 unit of the non-USD major (or 1 USD). */
function tomanFromUsdRate(
  pair: string,
  last: number,
  usdtToman: number,
): { ccy: string; toman: number; usdPerUnit: number } | null {
  if (!(last > 0) || !(usdtToman > 0)) return null;
  const a = pair.slice(0, 3);
  const b = pair.slice(3);
  if (b === "USD") {
    // EURUSD: 1 EUR = last USD
    return { ccy: a, toman: Math.round(last * usdtToman), usdPerUnit: last };
  }
  if (a === "USD") {
    // USDJPY: 1 USD = last JPY → 1 JPY = 1/last USD
    const usdPerUnit = 1 / last;
    return {
      ccy: b,
      toman: Math.max(1, Math.round(usdPerUnit * usdtToman)),
      usdPerUnit,
    };
  }
  return null;
}

function sparkToToman(
  points: number[],
  pair: string,
  usdtToman: number,
): number[] {
  return points
    .map((p) => {
      if (!(p > 0)) return 0;
      const conv = tomanFromUsdRate(pair, p, usdtToman);
      return conv?.toman ?? 0;
    })
    .filter((n) => n > 0);
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  if (!points.length || points.every((p) => !(p > 0))) {
    return (
      <span className="inline-block h-8 w-[96px] rounded bg-white/[0.03]" />
    );
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 96;
  const h = 32;
  const coords = points.map((p, i) => {
    const x = (i / Math.max(1, points.length - 1)) * w;
    const y = h - ((p - min) / span) * (h - 2) - 1;
    return { x, y };
  });
  const d = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const fill = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const stroke = up ? "#04ac79" : "#f43f5e";
  const fillColor = up ? "rgba(4,172,121,0.14)" : "rgba(244,63,94,0.14)";

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <polygon points={`0,${h} ${fill} ${w},${h}`} fill={fillColor} />
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CcyIcon({
  ccy,
  url,
}: {
  ccy: string;
  url: string | null;
}) {
  const [broken, setBroken] = useState(false);
  const meta = CCY_META[ccy] ?? { mark: ccy.slice(0, 2), chip: "bg-zinc-700" };
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={36}
        height={36}
        className="h-9 w-9 rounded-md bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      className={`grid h-9 w-9 place-items-center rounded-md text-[12px] font-bold text-white ${meta.chip}`}
    >
      {meta.mark}
    </span>
  );
}

export default function HomeFxBuyBoard() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotion = useReducedMotion();

  const [board, setBoard] = useState<FxBoard | null>(null);
  const [markets, setMarkets] = useState<OverviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (opts?: { soft?: boolean }) => {
    if (!opts?.soft) setLoading(true);
    else setRefreshing(true);
    setError(false);
    try {
      const [fx, mkt] = await Promise.all([
        fetchBitpinFxBoard(),
        api.get<{ rows?: OverviewRow[] }>("/toobit/market/overview", {
          params: { status: "TRADING", assetClass: "forex", limit: 80 },
        }),
      ]);
      setBoard(fx);
      setMarkets(
        (mkt.data?.rows ?? []).filter(
          (r) => isUsdtQuoted(r) && isForexMajor(r),
        ),
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load({ soft: true }), 30_000);
    return () => clearInterval(id);
  }, [load]);

  const rows: MajorRow[] = useMemo(() => {
    const usdtToman = board?.usdt?.toman ?? 0;
    const byCcy = new Map<string, MajorRow>();

    // USD / USDT always first from Bitpin
    if (board?.usdt) {
      byCcy.set("USD", {
        id: "USD",
        symbol: null,
        pair: "USD/IRT",
        ccy: "USD",
        iconUrl: null,
        usd: 1,
        toman: board.usdt.toman,
        change24hPct: null,
        sparkline: [],
        sparkToman: [],
        href: "/wallet",
      });
    }

    for (const m of [...markets].sort(
      (a, b) => (b.volumeQuote ?? 0) - (a.volumeQuote ?? 0),
    )) {
      const pair = expandPair(m);
      if (!pair || m.last == null || !(m.last > 0) || !(usdtToman > 0)) continue;
      const conv = tomanFromUsdRate(pair, m.last, usdtToman);
      if (!conv || conv.ccy === "USD") continue;
      if (byCcy.has(conv.ccy)) continue;
      const a = pair.slice(0, 3);
      const b = pair.slice(3);
      const spark = Array.isArray(m.sparkline) ? m.sparkline : [];
      byCcy.set(conv.ccy, {
        id: conv.ccy,
        symbol: m.symbol,
        pair: `${a}/${b}`,
        ccy: conv.ccy,
        iconUrl: m.iconUrl,
        usd: conv.usdPerUnit,
        toman: conv.toman,
        change24hPct: m.change24hPct,
        sparkline: spark,
        sparkToman: sparkToToman(spark, pair, usdtToman),
        href: `/futures?symbol=${encodeURIComponent(m.symbol)}`,
      });
    }

    // Prefer Bitpin EUR/GBP toman when market missing
    if (board?.eur && !byCcy.has("EUR")) {
      byCcy.set("EUR", {
        id: "EUR",
        symbol: null,
        pair: "EUR/USD",
        ccy: "EUR",
        iconUrl: null,
        usd: board.eur.usd,
        toman: board.eur.toman,
        change24hPct: null,
        sparkline: [],
        sparkToman: [],
        href: "/wallet",
      });
    }
    if (board?.gbp && !byCcy.has("GBP")) {
      byCcy.set("GBP", {
        id: "GBP",
        symbol: null,
        pair: "GBP/USD",
        ccy: "GBP",
        iconUrl: null,
        usd: board.gbp.usd,
        toman: board.gbp.toman,
        change24hPct: null,
        sparkline: [],
        sparkToman: [],
        href: "/wallet",
      });
    }

    return MAJOR_ORDER.map((c) => byCcy.get(c)).filter(
      (r): r is MajorRow => Boolean(r),
    );
  }, [board, markets]);

  return (
    <section className="relative bg-surface-sunken" dir={dir}>
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <motion.div
          className="flex flex-wrap items-end justify-between gap-4"
          initial={reduceMotion ? false : fadeUp.initial}
          whileInView={reduceMotion ? undefined : fadeUp.animate}
          viewport={{ once: true, margin: "-80px" }}
          transition={fadeUp.transition}
        >
          <div className="max-w-lg">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-400">
              {t(lang, "home.fxTag")}
            </p>
            <h2
              className={cn(
                "mt-2 text-[clamp(1.55rem,3.4vw,2.05rem)] font-semibold tracking-tight text-white",
                headingFontClass(dir),
              )}
            >
              {t(lang, "home.fxMajorsTitle")}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-zinc-500">
              {t(lang, "home.fxMajorsBody")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load({ soft: true })}
            disabled={refreshing || loading}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.03] px-3.5 text-[12px] font-medium text-zinc-300 transition hover:border-white/16 hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              size={14}
              className={refreshing ? "animate-spin" : ""}
            />
            {t(lang, "home.refresh")}
          </button>
        </motion.div>

        <div className="mt-8 overflow-hidden rounded-lg border border-white/[0.06] bg-[#0c0c0e]">
          {loading && rows.length === 0 ? (
            <div className="p-4">
              <FxBoardSkeleton />
            </div>
          ) : error && rows.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[14px] text-zinc-300">
                {t(lang, "home.fxError")}
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-4 inline-flex h-10 items-center rounded-md bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
              >
                {t(lang, "home.retry")}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[640px] border-collapse text-start">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                    <th className="px-4 py-3 font-medium sm:px-5">
                      {t(lang, "market.colName")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-4">
                      {t(lang, "market.colPrice")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-4">
                      {t(lang, "home.toman")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-4">
                      {t(lang, "market.colChange")}
                    </th>
                    <th className="hidden px-3 py-3 font-medium md:table-cell sm:px-4">
                      {t(lang, "market.colChart")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-5">
                      {t(lang, "market.colAction")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const up = (r.change24hPct ?? 0) >= 0;
                    const meta = CCY_META[r.ccy];
                    const title =
                      meta?.nameKey != null
                        ? t(lang, meta.nameKey)
                        : r.ccy;
                    const sparkPts =
                      r.sparkToman.length > 1 ? r.sparkToman : r.sparkline;
                    return (
                      <tr
                        key={r.id}
                        className="border-t border-white/[0.04] transition hover:bg-white/[0.025]"
                      >
                        <td className="px-4 py-3.5 sm:px-5">
                          <Link
                            href={r.href}
                            className="flex items-center gap-3"
                          >
                            <CcyIcon ccy={r.ccy} url={r.iconUrl} />
                            <span className="min-w-0">
                              <span className="block truncate text-[14px] font-semibold text-white">
                                {r.pair}
                              </span>
                              <span className="block truncate text-[11px] text-zinc-500">
                                {title}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3.5 text-end font-mono text-[13px] tabular-nums text-zinc-300 sm:px-4">
                          {r.usd != null ? fmtMarketPrice(r.usd) : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-4">
                          <span className="font-mono text-[15px] font-semibold tabular-nums text-brand-300">
                            {r.toman != null ? formatToman(r.toman) : "—"}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-4">
                          <span
                            className={cn(
                              "inline-flex rounded-sm px-1.5 py-0.5 font-mono text-[12px] font-semibold tabular-nums",
                              r.change24hPct == null
                                ? "text-zinc-500"
                                : up
                                  ? "bg-brand-500/15 text-brand-400"
                                  : "bg-loss-500/15 text-loss-500",
                            )}
                          >
                            {fmtMarketPct(r.change24hPct)}
                          </span>
                        </td>
                        <td className="hidden px-3 py-3.5 md:table-cell sm:px-4">
                          <Sparkline points={sparkPts} up={up} />
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-5">
                          <Link
                            href={r.href}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-white/[0.06] px-3 text-[12px] font-semibold text-white transition hover:bg-brand-500 hover:text-[#09090b]"
                          >
                            {r.ccy === "USD"
                              ? t(lang, "home.fxBuy")
                              : t(lang, "market.trade")}
                            <ArrowUpRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {board?.stale ? (
          <p className="mt-3 text-center text-[12px] text-zinc-600">
            {t(lang, "home.fxStale")}
          </p>
        ) : null}
      </div>
    </section>
  );
}
