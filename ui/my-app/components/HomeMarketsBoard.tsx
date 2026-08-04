"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AssetListSkeleton } from "@/components/ui/skeletons";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import { headingFontClass } from "@/lib/typography";
import { cn } from "@/lib/utils";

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

type HomeCat = "forex" | "stocks" | "metals" | "oilGold" | "crypto";

/** G7 / liquid majors — keep in sync with backend tradfi-normalize. */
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
  if (q === "USDC") return false;
  if (q === "USDT" || q === "USD") return true;
  return (
    /-SWAP-USDT$/i.test(row.symbol) ||
    (/-SWAP-USD$/i.test(row.symbol) && !/-SWAP-USDC$/i.test(row.symbol))
  );
}

/**
 * Classic FX major: USD + another major (EURUSD, USDJPY, …).
 * Backend overview does not return forexTier — classify on the client.
 */
function isForexMajor(row: OverviewRow): boolean {
  const raw = (row.underlying || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const quote = (row.quoteAsset || "USDT")
    .toUpperCase()
    .replace(/^USDT$/, "USD")
    .replace(/^USDC$/, "USD");

  let pair = raw;
  if (raw.length !== 6) {
    if (FX_MAJOR_CURRENCIES.has(raw) && raw !== "USD" && quote === "USD") {
      pair = `${raw}USD`;
    } else {
      return false;
    }
  }

  const a = pair.slice(0, 3);
  const b = pair.slice(3);
  if (!FX_MAJOR_CURRENCIES.has(a) || !FX_MAJOR_CURRENCIES.has(b)) return false;
  return a === "USD" || b === "USD";
}

function homeCategory(row: OverviewRow): HomeCat | null {
  const u = (row.underlying || "").toUpperCase();
  const ac = (row.assetClass || "").toLowerCase();
  const isGold = GOLD_UNDERLYING.has(u) || u.includes("GOLD");
  const isOil = OIL_UNDERLYING.has(u) || ac === "commodity";

  if (ac === "forex") return isForexMajor(row) ? "forex" : null;
  if (isGold || isOil) return "oilGold";
  if (ac === "metal") return "metals";
  if (ac === "stock" || ac === "index") return "stocks";
  return "crypto";
}

function displayLabel(row: OverviewRow) {
  const base =
    row.underlying || row.symbol.replace(/-SWAP-(USDT|USDC|USD)$/i, "");
  const quote = (row.quoteAsset || "USDT").toUpperCase();
  if ((row.assetClass || "").toLowerCase() === "forex") {
    const q = quote === "USDT" || quote === "USDC" ? "USD" : quote;
    return `${base}/${q}`;
  }
  return `${base}/${quote}`;
}

function fmtVol(n: number | null) {
  if (n == null || !(n > 0)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  if (!points.length || points.every((p) => !(p > 0))) {
    return (
      <span className="inline-block h-7 w-[88px] rounded bg-white/[0.03]" />
    );
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 88;
  const h = 28;
  const d = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * w;
      const y = h - ((p - min) / span) * (h - 2) - 1;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const fill = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * w;
      const y = h - ((p - min) / span) * (h - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const stroke = up ? "#04ac79" : "#f43f5e";
  const fillColor = up ? "rgba(4,172,121,0.12)" : "rgba(244,63,94,0.12)";

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="overflow-visible"
      aria-hidden
    >
      <polygon
        points={`0,${h} ${fill} ${w},${h}`}
        fill={fillColor}
      />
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
    <span className="grid h-8 w-8 place-items-center rounded-full bg-surface-raised text-[11px] font-bold text-zinc-300">
      {initials}
    </span>
  );
}

export default function HomeMarketsBoard() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  const [rows, setRows] = useState<OverviewRow[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketsError, setMarketsError] = useState(false);
  const [cat, setCat] = useState<HomeCat>("forex");

  const loadMarkets = useCallback(async () => {
    setMarketsError(false);
    try {
      // Symbols come from public Toobit market overview (DB + live tickers).
      const specs: { assetClass?: string; limit: number }[] = [
        { assetClass: "forex", limit: 40 },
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
    void loadMarkets();
    const mId = setInterval(() => void loadMarkets(), 20_000);
    return () => clearInterval(mId);
  }, [loadMarkets]);

  const tabs: { id: HomeCat; key: string }[] = [
    { id: "forex", key: "home.catForex" },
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
    <section className="relative bg-background text-zinc-200" dir={dir}>
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-400">
              {t(lang, "home.marketsTag")}
            </p>
            <h2
              className={cn(
                "mt-2 text-[clamp(1.55rem,3.4vw,2.05rem)] font-semibold tracking-tight text-white",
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
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-brand-500/25 bg-brand-500/10 px-3.5 text-[13px] font-semibold text-brand-400 transition hover:border-brand-500/40 hover:bg-brand-500/15"
          >
            {t(lang, "home.marketsAll")}
            <ArrowUpRight size={14} />
          </Link>
        </div>

        <div
          className="mt-8 flex gap-0 overflow-x-auto border-b border-white/[0.06] scroll-thin"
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
                className={`relative shrink-0 px-4 py-2.5 text-[13px] font-semibold transition ${
                  active
                    ? "text-white"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {t(lang, tab.key)}
                {active ? (
                  <span className="absolute inset-x-3 -bottom-px h-0.5 bg-brand-500" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="overflow-hidden border border-t-0 border-white/[0.06] bg-[#0c0c0e]">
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
                className="mt-4 inline-flex h-10 items-center rounded-md bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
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
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[720px] border-collapse text-start">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                    <th className="px-4 py-3 font-medium sm:px-5">
                      {t(lang, "market.colName")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-4">
                      {t(lang, "market.colPrice")}
                    </th>
                    <th className="px-3 py-3 text-end font-medium sm:px-4">
                      {t(lang, "market.colChange")}
                    </th>
                    <th className="hidden px-3 py-3 text-end font-medium sm:table-cell sm:px-4">
                      {t(lang, "market.colVolume")}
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
                  {filtered.map((r) => {
                    const up = (r.change24hPct ?? 0) >= 0;
                    const label = displayLabel(r);
                    return (
                      <tr
                        key={r.symbol}
                        className="border-t border-white/[0.04] transition hover:bg-white/[0.025]"
                      >
                        <td className="px-4 py-3.5 sm:px-5">
                          <Link
                            href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                            className="flex items-center gap-3"
                          >
                            <AssetIcon url={r.iconUrl} label={label} />
                            <span className="min-w-0">
                              <span className="block truncate text-[14px] font-semibold text-white">
                                {label}
                              </span>
                              <span className="block truncate font-mono text-[11px] text-zinc-500">
                                {r.underlying || r.symbol}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3.5 text-end font-mono text-[14px] tabular-nums text-white sm:px-4">
                          {fmtMarketPrice(r.last)}
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-4">
                          <span
                            className={`inline-flex rounded-sm px-1.5 py-0.5 font-mono text-[12px] font-semibold tabular-nums ${
                              r.change24hPct == null
                                ? "text-zinc-500"
                                : up
                                  ? "bg-brand-500/15 text-brand-400"
                                  : "bg-loss-500/15 text-loss-500"
                            }`}
                          >
                            {fmtMarketPct(r.change24hPct)}
                          </span>
                        </td>
                        <td className="hidden px-3 py-3.5 text-end font-mono text-[13px] tabular-nums text-zinc-400 sm:table-cell sm:px-4">
                          {fmtVol(r.volumeQuote)}
                        </td>
                        <td className="hidden px-3 py-3.5 md:table-cell sm:px-4">
                          <Sparkline points={r.sparkline ?? []} up={up} />
                        </td>
                        <td className="px-3 py-3.5 text-end sm:px-5">
                          <Link
                            href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-white/[0.06] px-3 text-[12px] font-semibold text-white transition hover:bg-brand-500 hover:text-[#09090b]"
                          >
                            {t(lang, "market.trade")}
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
      </div>
    </section>
  );
}
