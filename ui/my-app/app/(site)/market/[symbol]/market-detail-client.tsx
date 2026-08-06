"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Globe,
  Radar,
  Send,
  Newspaper,
} from "lucide-react";
import { api } from "@/lib/api-client";
import type { ScannerHit } from "@/components/desk-market/DeskMarketMovers";
import { useLanguage } from "@/lib/i18n/context";
import { t, type Lang } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";

type CoinFundamentals = {
  marketCapRank: number | null;
  circulatingMarketCap: number | null;
  fullyDilutedMarketCap: number | null;
  marketDominance: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  totalSupply: number | null;
  ath: number | null;
  atl: number | null;
  genesisDate: string | null;
  fundamentalsSyncedAt?: string | null;
};

type TradingRules = {
  contract: string;
  contractType: string;
  settlementCurrency: string;
  sourceOfIndexPrice: string;
  pricePrecision: number | null;
  minTickSize: number | null;
  minTradeAmount: number | null;
  minTradeValue: number | null;
  qtyPrecision?: number | null;
  fundingIntervalHours: number;
  maxLeverage: number;
  contractMultiplier?: number;
  inverse?: boolean;
  unrealizedPnlFormula?: { long: string; short: string };
  closedPnlFormula?: { long: string; short: string };
};

type MarketDetail = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  marginToken: string;
  inverse: boolean;
  index: string;
  contractMultiplier: number;
  categories: string[];
  isRwa: boolean;
  rwaType: string | null;
  assetClass: string;
  displayName: string | null;
  iconUrl: string | null;
  description: string | null;
  descriptionFa?: string | null;
  descriptionEn?: string | null;
  shortTagline?: string | null;
  website: string | null;
  whitepaperUrl?: string | null;
  twitterUrl?: string | null;
  telegramUrl?: string | null;
  explorerUrl?: string | null;
  coinFundamentals?: CoinFundamentals | null;
  tradingRules?: TradingRules | null;
  last: number | null;
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  volumeQuote: number | null;
  sparkline: number[];
  updatedAt: string | null;
};

type ScannerExplanation = {
  headline: string;
  bullets: string[];
  bias: string;
  confidence: number;
  risk: string;
  source: string;
};

type NewsArticle = {
  id: number;
  title: string;
  summary: string | null;
  url: string;
  source: string;
  publishedAt: string;
  category: string;
  symbols: string[];
  sentiment: string;
  importance: string;
};

function fmtVol(n: number | null | undefined) {
  if (n == null || !(n > 0)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}

function fmtUsd(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function fmtWhen(iso: string, lang: Lang) {
  try {
    return new Date(iso).toLocaleString(lang === "fa" || lang === "ar" ? "fa-IR" : undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function biasClass(bias: string) {
  if (bias === "bullish") return "text-brand-400";
  if (bias === "bearish") return "text-loss-500";
  return "text-zinc-300";
}

function sentimentClass(s: string) {
  if (s === "bullish") return "text-brand-400";
  if (s === "bearish") return "text-loss-500";
  return "text-zinc-500";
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
        width={64}
        height={64}
        className="h-16 w-16 rounded-full bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-16 w-16 place-items-center rounded-full bg-white/[0.06] text-lg font-bold text-zinc-300">
      {initials}
    </span>
  );
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  const path = useMemo(() => {
    if (!points?.length) return null;
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1;
    const w = 160;
    const h = 40;
    return points
      .map((p, i) => {
        const x = (i / Math.max(points.length - 1, 1)) * w;
        const y = h - ((p - min) / span) * h;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [points]);

  if (!path) return null;
  return (
    <svg viewBox="0 0 160 40" className="h-10 w-40" aria-hidden>
      <path
        d={path}
        fill="none"
        stroke={up ? "rgb(4 172 121)" : "rgb(244 63 94)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function InfoRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-white/[0.04] py-2.5 text-[13px]">
      <span className="shrink-0 text-zinc-500">{k}</span>
      <span className="min-w-0 text-end font-mono text-zinc-200" dir="ltr">
        {v ?? "—"}
      </span>
    </div>
  );
}

export default function MarketDetailClient({ symbol }: { symbol: string }) {
  const { lang } = useLanguage();
  const isFa = lang === "fa" || lang === "ar";
  const [detail, setDetail] = useState<MarketDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [infoTab, setInfoTab] = useState<"coin" | "rules">("coin");

  const [scannerHit, setScannerHit] = useState<ScannerHit | null>(null);
  const [explain, setExplain] = useState<ScannerExplanation | null>(null);
  const [scannerLoading, setScannerLoading] = useState(true);
  const [scannerErr, setScannerErr] = useState(false);

  const [news, setNews] = useState<NewsArticle[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      setErr(null);
      try {
        const id = encodeURIComponent(symbol.trim().toUpperCase());
        const res = await api.get<MarketDetail>(`/toobit/market/futures/${id}`);
        if (!alive) return;
        setDetail(res.data);
      } catch {
        if (!alive) return;
        setDetail(null);
        setErr(t(lang, "market.detail.notFound"));
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [symbol, lang]);

  const loadScanner = useCallback(async () => {
    if (!detail?.symbol) return;
    setScannerLoading(true);
    setScannerErr(false);
    try {
      const q = detail.underlying || detail.symbol;
      const [marketsRes, explainRes] = await Promise.allSettled([
        api.get<{ rows?: ScannerHit[] }>("/scanner/markets", {
          params: { q, limit: 20, category: "all" },
        }),
        api.get<{
          hit?: ScannerHit;
          explanation?: ScannerExplanation;
        }>("/scanner/explain", {
          params: {
            symbol: detail.symbol,
            lang: isFa ? "fa" : "en",
          },
        }),
      ]);

      let hit: ScannerHit | null = null;
      if (marketsRes.status === "fulfilled") {
        const rows = marketsRes.value.data?.rows ?? [];
        hit =
          rows.find(
            (r) =>
              r.symbol === detail.symbol ||
              r.underlying?.toUpperCase() === detail.underlying?.toUpperCase(),
          ) ??
          rows[0] ??
          null;
      }
      if (explainRes.status === "fulfilled") {
        const data = explainRes.value.data;
        if (data?.hit) hit = data.hit;
        setExplain(data?.explanation ?? null);
      } else {
        setExplain(null);
      }
      setScannerHit(hit);
      if (marketsRes.status === "rejected" && explainRes.status === "rejected") {
        setScannerErr(true);
      }
    } catch {
      setScannerHit(null);
      setExplain(null);
      setScannerErr(true);
    } finally {
      setScannerLoading(false);
    }
  }, [detail, isFa]);

  useEffect(() => {
    void loadScanner();
  }, [loadScanner]);

  useEffect(() => {
    if (!detail?.underlying) return;
    let alive = true;
    const loadNews = async () => {
      setNewsLoading(true);
      try {
        const res = await api.get<{ items?: NewsArticle[] }>("/news", {
          params: {
            symbol: detail.underlying.toUpperCase(),
            limit: 12,
            page: 1,
          },
        });
        if (!alive) return;
        setNews(res.data?.items ?? []);
      } catch {
        if (!alive) return;
        setNews([]);
      } finally {
        if (alive) setNewsLoading(false);
      }
    };
    void loadNews();
    return () => {
      alive = false;
    };
  }, [detail?.underlying]);

  const title =
    detail?.displayName?.trim() ||
    (detail
      ? `${detail.underlying}/${detail.quoteAsset || "USDT"}`
      : symbol);
  const up = (detail?.change24hPct ?? 0) >= 0;
  const tradeHref = `/futures?symbol=${encodeURIComponent(symbol)}`;
  const scannerHref = `/market-scanner`;
  const fund = detail?.coinFundamentals;
  const rules = detail?.tradingRules;
  const intro =
    (isFa
      ? detail?.descriptionFa || detail?.description
      : detail?.descriptionEn || detail?.description) || "";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/market"
        className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-zinc-200"
      >
        <ArrowLeft size={14} />
        {t(lang, "market.detail.back")}
      </Link>

      {loading ? (
        <p className="mt-10 text-sm text-zinc-500">
          {t(lang, "market.detail.loading")}
        </p>
      ) : err || !detail ? (
        <div className="mt-10 border border-rose-500/25 bg-rose-500/10 px-4 py-6 text-sm text-rose-300">
          {err ?? t(lang, "market.detail.notFound")}
        </div>
      ) : (
        <div className="mt-5 space-y-8">
          {/* Hero */}
          <header className="flex flex-wrap items-start gap-4 border-b border-white/[0.06] pb-6">
            <AssetIcon url={detail.iconUrl} label={detail.underlying} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {title}
                </h1>
                <span className="rounded-sm bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                  {detail.assetClass || "futures"}
                </span>
                <span
                  className={`rounded-sm px-2 py-0.5 text-[11px] font-semibold ${
                    detail.status === "TRADING"
                      ? "bg-brand-500/15 text-brand-400"
                      : "bg-white/[0.06] text-zinc-400"
                  }`}
                >
                  {detail.status}
                </span>
              </div>
              <p className="mt-1 break-all font-mono text-[12px] text-zinc-500">
                {detail.symbol}
              </p>
              {detail.shortTagline ? (
                <p className="mt-2 max-w-xl text-sm text-zinc-400">
                  {detail.shortTagline}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-end gap-4">
                <div>
                  <p className="font-mono text-2xl font-semibold tabular-nums text-white">
                    {detail.last != null ? fmtMarketPrice(detail.last) : "—"}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                      detail.change24hPct == null
                        ? "text-zinc-500"
                        : up
                          ? "text-brand-400"
                          : "text-loss-500"
                    }`}
                  >
                    {detail.change24hPct != null
                      ? fmtMarketPct(detail.change24hPct)
                      : "—"}
                  </p>
                </div>
                <Sparkline points={detail.sparkline ?? []} up={up} />
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link
                href={tradeHref}
                className="inline-flex h-11 items-center rounded-xl bg-brand-500 px-5 text-sm font-semibold text-[#09090b] transition hover:bg-brand-400"
              >
                {t(lang, "market.trade")}
              </Link>
              <Link
                href={scannerHref}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-4 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.06]"
              >
                <Radar size={15} className="text-brand-400" />
                {t(lang, "scanner.nav")}
              </Link>
            </div>
          </header>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-white/[0.06] sm:grid-cols-4">
            {(
              [
                {
                  k: t(lang, "market.detail.high24h"),
                  v: detail.high24h != null ? fmtMarketPrice(detail.high24h) : "—",
                },
                {
                  k: t(lang, "market.detail.low24h"),
                  v: detail.low24h != null ? fmtMarketPrice(detail.low24h) : "—",
                },
                {
                  k: t(lang, "market.detail.volume"),
                  v: fmtVol(detail.volumeQuote),
                },
                {
                  k: t(lang, "market.detail.margin"),
                  v: detail.marginToken || detail.quoteAsset || "—",
                },
              ] as const
            ).map((s) => (
              <div key={s.k} className="bg-[#09090b] px-4 py-3">
                <p className="text-[11px] text-zinc-500">{s.k}</p>
                <p className="mt-1 font-mono text-[15px] tabular-nums text-white">
                  {s.v}
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            {/* Coin info */}
            <section>
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-white">
                    {t(lang, "market.detail.coinInfo")}
                  </h2>
                  <p className="mt-0.5 text-[12px] text-zinc-500">
                    {t(lang, "market.detail.coinInfoSub")}
                  </p>
                </div>
                <div className="flex gap-0.5 rounded-lg bg-white/[0.04] p-0.5">
                  {(
                    [
                      { id: "coin" as const, label: t(lang, "market.detail.tabCoin") },
                      { id: "rules" as const, label: t(lang, "market.detail.tabRules") },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInfoTab(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-[12px] font-semibold transition ${
                        infoTab === tab.id
                          ? "bg-white/[0.1] text-white"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {infoTab === "coin" ? (
                <div className="space-y-4">
                  <div>
                    <InfoRow
                      k={t(lang, "market.detail.rank")}
                      v={
                        fund?.marketCapRank != null
                          ? `#${fund.marketCapRank}`
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.mcap")}
                      v={`${fmtUsd(fund?.circulatingMarketCap)} USDT`}
                    />
                    <InfoRow
                      k={t(lang, "market.detail.fdv")}
                      v={`${fmtUsd(fund?.fullyDilutedMarketCap)} USDT`}
                    />
                    <InfoRow
                      k={t(lang, "market.detail.dominance")}
                      v={
                        fund?.marketDominance != null
                          ? `${fund.marketDominance.toFixed(2)}%`
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.circSupply")}
                      v={
                        fund?.circulatingSupply != null
                          ? fund.circulatingSupply.toLocaleString()
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.maxSupply")}
                      v={
                        fund?.maxSupply != null
                          ? fund.maxSupply.toLocaleString()
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.totalSupply")}
                      v={
                        fund?.totalSupply != null
                          ? fund.totalSupply.toLocaleString()
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.ath")}
                      v={`${fmtUsd(fund?.ath)} USDT`}
                    />
                    <InfoRow
                      k={t(lang, "market.detail.atl")}
                      v={`${fmtUsd(fund?.atl)} USDT`}
                    />
                    <InfoRow
                      k={t(lang, "market.detail.genesis")}
                      v={
                        fund?.genesisDate
                          ? new Date(fund.genesisDate).toLocaleDateString(
                              isFa ? "fa-IR" : undefined,
                            )
                          : "—"
                      }
                    />
                    <InfoRow
                      k={t(lang, "market.detail.categories")}
                      v={
                        detail.categories?.length
                          ? detail.categories.join(", ")
                          : "—"
                      }
                    />
                  </div>

                  {intro ? (
                    <div>
                      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-zinc-500">
                        {t(lang, "market.detail.description")}
                      </h3>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-400">
                        {intro}
                      </p>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {detail.website ? (
                      <a
                        href={detail.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[12px] text-brand-400 transition hover:bg-white/[0.04]"
                      >
                        <Globe size={13} />
                        {t(lang, "market.detail.website")}
                      </a>
                    ) : null}
                    {detail.whitepaperUrl ? (
                      <a
                        href={detail.whitepaperUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[12px] text-zinc-300 transition hover:bg-white/[0.04]"
                      >
                        <FileText size={13} />
                        {t(lang, "market.detail.whitepaper")}
                      </a>
                    ) : null}
                    {detail.twitterUrl ? (
                      <a
                        href={detail.twitterUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[12px] text-zinc-300 transition hover:bg-white/[0.04]"
                      >
                        <ExternalLink size={13} />
                        X / Twitter
                      </a>
                    ) : null}
                    {detail.telegramUrl ? (
                      <a
                        href={detail.telegramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[12px] text-zinc-300 transition hover:bg-white/[0.04]"
                      >
                        <Send size={13} />
                        Telegram
                      </a>
                    ) : null}
                    {detail.explorerUrl ? (
                      <a
                        href={detail.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[12px] text-zinc-300 transition hover:bg-white/[0.04]"
                      >
                        <ExternalLink size={13} />
                        {t(lang, "market.detail.explorer")}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div>
                  <InfoRow
                    k={t(lang, "market.detail.contract")}
                    v={rules?.contract || detail.symbol}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.contractType")}
                    v={rules?.contractType || "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.settlement")}
                    v={rules?.settlementCurrency || detail.marginToken || "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.indexSource")}
                    v={rules?.sourceOfIndexPrice || detail.index || "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.pricePrecision")}
                    v={rules?.pricePrecision ?? "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.tickSize")}
                    v={rules?.minTickSize ?? "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.minAmount")}
                    v={rules?.minTradeAmount ?? "—"}
                  />
                  <InfoRow
                    k={t(lang, "market.detail.minValue")}
                    v={
                      rules?.minTradeValue != null
                        ? `${rules.minTradeValue} USDT`
                        : "—"
                    }
                  />
                  <InfoRow
                    k={t(lang, "market.detail.fundingInterval")}
                    v={
                      rules?.fundingIntervalHours != null
                        ? `${rules.fundingIntervalHours}H`
                        : "—"
                    }
                  />
                  <InfoRow
                    k={t(lang, "market.detail.maxLeverage")}
                    v={
                      rules?.maxLeverage != null
                        ? `${rules.maxLeverage}×`
                        : "—"
                    }
                  />
                  <InfoRow
                    k={t(lang, "market.detail.multiplier")}
                    v={
                      rules?.contractMultiplier ??
                      detail.contractMultiplier ??
                      "—"
                    }
                  />
                  {rules?.unrealizedPnlFormula ? (
                    <div className="mt-3 space-y-1 text-[12px] leading-relaxed text-zinc-500" dir="ltr">
                      <p className="font-semibold text-zinc-400">
                        {t(lang, "market.detail.unrealizedPnl")}
                      </p>
                      <p>Long: {rules.unrealizedPnlFormula.long}</p>
                      <p>Short: {rules.unrealizedPnlFormula.short}</p>
                    </div>
                  ) : null}
                </div>
              )}
            </section>

            {/* Scanner status */}
            <section>
              <div className="mb-3">
                <h2 className="text-lg font-semibold tracking-tight text-white">
                  {t(lang, "market.detail.scanner")}
                </h2>
                <p className="mt-0.5 text-[12px] text-zinc-500">
                  {t(lang, "market.detail.scannerSub")}
                </p>
              </div>

              {scannerLoading ? (
                <p className="text-sm text-zinc-500">
                  {t(lang, "market.detail.scannerLoading")}
                </p>
              ) : scannerErr && !scannerHit && !explain ? (
                <p className="text-sm text-zinc-500">
                  {t(lang, "market.detail.scannerEmpty")}
                </p>
              ) : !scannerHit && !explain ? (
                <div className="border border-dashed border-white/[0.1] px-4 py-6 text-sm text-zinc-500">
                  {t(lang, "market.detail.scannerEmpty")}
                  <Link
                    href={scannerHref}
                    className="mt-3 block text-brand-400 hover:text-brand-300"
                  >
                    {t(lang, "scanner.openDesk")} →
                  </Link>
                </div>
              ) : (
                <div className="space-y-4 border border-white/[0.08] bg-white/[0.02] p-4">
                  {scannerHit ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                            {t(lang, "market.detail.scannerScore")}
                          </p>
                          <p className="mt-0.5 font-mono text-2xl font-semibold text-white">
                            {Math.round(scannerHit.score)}
                            {scannerHit.aiScore != null ? (
                              <span className="ms-2 text-sm font-normal text-zinc-500">
                                AI {Math.round(scannerHit.aiScore)}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="text-end">
                          <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                            {t(lang, "market.detail.scannerBias")}
                          </p>
                          <p
                            className={`mt-0.5 text-sm font-semibold capitalize ${biasClass(
                              explain?.bias || scannerHit.aiBias || "neutral",
                            )}`}
                          >
                            {explain?.bias || scannerHit.aiBias || "neutral"}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                          {t(lang, "market.detail.scannerSignals")}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(scannerHit.signals?.length
                            ? scannerHit.signals
                            : [scannerHit.primarySignal]
                          )
                            .filter(Boolean)
                            .map((sig) => (
                              <span
                                key={sig}
                                className="rounded-sm bg-brand-500/10 px-2 py-1 text-[11px] font-medium text-brand-400"
                              >
                                {sig.replace(/_/g, " ")}
                              </span>
                            ))}
                        </div>
                      </div>

                      {scannerHit.reasons?.length ? (
                        <ul className="space-y-1.5 text-[12px] leading-relaxed text-zinc-400">
                          {scannerHit.reasons.slice(0, 5).map((r) => (
                            <li key={r} className="flex gap-2">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : null}

                  {explain ? (
                    <div className="border-t border-white/[0.06] pt-3">
                      <p className="text-sm font-semibold text-white">
                        {explain.headline}
                      </p>
                      {explain.bullets?.length ? (
                        <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-zinc-400">
                          {explain.bullets.map((b) => (
                            <li key={b}>• {b}</li>
                          ))}
                        </ul>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-zinc-500">
                        <span>
                          {t(lang, "market.detail.confidence")}:{" "}
                          <span className="font-mono text-zinc-300">
                            {Math.round(explain.confidence ?? 0)}%
                          </span>
                        </span>
                        <span>
                          {t(lang, "market.detail.risk")}:{" "}
                          <span className="text-zinc-300">{explain.risk}</span>
                        </span>
                        <span className="uppercase tracking-wide">
                          {explain.source}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <Link
                    href={scannerHref}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-400 hover:text-brand-300"
                  >
                    <Radar size={13} />
                    {t(lang, "market.detail.openScanner")}
                  </Link>
                </div>
              )}
            </section>
          </div>

          {/* News */}
          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-white">
                  {t(lang, "market.detail.news")}
                </h2>
                <p className="mt-0.5 text-[12px] text-zinc-500">
                  {t(lang, "market.detail.newsSub", {
                    symbol: detail.underlying,
                  })}
                </p>
              </div>
              <Link
                href={`/news?q=${encodeURIComponent(detail.underlying)}`}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-400 hover:text-brand-300"
              >
                <Newspaper size={13} />
                {t(lang, "nav.news")}
              </Link>
            </div>

            {newsLoading ? (
              <p className="text-sm text-zinc-500">
                {t(lang, "news.loading")}
              </p>
            ) : news.length === 0 ? (
              <p className="border border-dashed border-white/[0.1] px-4 py-6 text-sm text-zinc-500">
                {t(lang, "market.detail.newsEmpty")}
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
                {news.map((article) => (
                  <li key={article.id}>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col gap-1 px-1 py-3.5 transition hover:bg-white/[0.02] sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-100 group-hover:text-white">
                          {article.title}
                        </p>
                        {article.summary ? (
                          <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-zinc-500">
                            {article.summary}
                          </p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                          <span>{article.source}</span>
                          <span>·</span>
                          <span>{fmtWhen(article.publishedAt, lang)}</span>
                          {article.category ? (
                            <>
                              <span>·</span>
                              <span className="uppercase tracking-wide">
                                {article.category}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-semibold capitalize ${sentimentClass(
                          article.sentiment,
                        )}`}
                      >
                        {article.sentiment || "—"}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
