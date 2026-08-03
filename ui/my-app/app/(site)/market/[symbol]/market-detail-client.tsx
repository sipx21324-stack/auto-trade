"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";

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
  website: string | null;
  last: number | null;
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  volumeQuote: number | null;
  sparkline: number[];
  updatedAt: string | null;
};

function fmtVol(n: number | null) {
  if (n == null || !(n > 0)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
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
        width={72}
        height={72}
        className="h-[72px] w-[72px] rounded-full bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-[72px] w-[72px] place-items-center rounded-full bg-white/[0.06] text-lg font-bold text-zinc-300">
      {initials}
    </span>
  );
}

export default function MarketDetailClient({ symbol }: { symbol: string }) {
  const { lang } = useLanguage();
  const [detail, setDetail] = useState<MarketDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      setErr(null);
      try {
        const id = encodeURIComponent(symbol.trim().toUpperCase());
        const res = await api.get<MarketDetail>(
          `/toobit/market/futures/${id}`,
        );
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

  const title =
    detail?.displayName?.trim() ||
    (detail
      ? `${detail.underlying}/${detail.quoteAsset || "USDT"}`
      : symbol);
  const up = (detail?.change24hPct ?? 0) >= 0;
  const tradeHref = `/futures?symbol=${encodeURIComponent(symbol)}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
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
        <div className="mt-10 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-6 text-sm text-rose-300">
          {err ?? t(lang, "market.detail.notFound")}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-start gap-4">
            <AssetIcon url={detail.iconUrl} label={detail.underlying} />
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {title}
              </h1>
              <p className="mt-1 break-all font-mono text-[12px] text-zinc-500">
                {detail.symbol}
              </p>
              <p className="mt-2 text-sm text-zinc-400">
                {t(lang, "market.detail.underlying")}:{" "}
                <span className="text-zinc-200">{detail.underlying}</span>
                {detail.assetClass ? (
                  <span className="ms-2 text-zinc-500">
                    · {detail.assetClass}
                  </span>
                ) : null}
              </p>
            </div>
            <Link
              href={tradeHref}
              className="inline-flex h-11 shrink-0 items-center rounded-xl bg-brand-500 px-5 text-sm font-semibold text-black transition hover:bg-brand-400"
            >
              {t(lang, "market.trade")}
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-3">
              <p className="text-[11px] text-zinc-500">
                {t(lang, "market.colPrice")}
              </p>
              <p className="mt-1 font-mono text-[15px] tabular-nums text-white">
                {detail.last != null ? fmtMarketPrice(detail.last) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-3">
              <p className="text-[11px] text-zinc-500">
                {t(lang, "market.colChange")}
              </p>
              <p
                className={`mt-1 font-mono text-[15px] font-semibold tabular-nums ${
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
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-3">
              <p className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.high24h")}
              </p>
              <p className="mt-1 font-mono text-[15px] tabular-nums text-white">
                {detail.high24h != null
                  ? fmtMarketPrice(detail.high24h)
                  : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-3">
              <p className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.volume")}
              </p>
              <p className="mt-1 font-mono text-[15px] tabular-nums text-white">
                {fmtVol(detail.volumeQuote)}
              </p>
            </div>
          </div>

          {detail.description ? (
            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
              <h2 className="text-[13px] font-semibold text-zinc-300">
                {t(lang, "market.detail.description")}
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-400">
                {detail.description}
              </p>
            </section>
          ) : null}

          {detail.website ? (
            <a
              href={detail.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.03] px-4 py-3 text-sm text-brand-400 transition hover:bg-white/[0.06]"
            >
              <ExternalLink size={14} />
              {t(lang, "market.detail.website")}
              <span className="truncate text-zinc-500">{detail.website}</span>
            </a>
          ) : null}

          <dl className="grid gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.quote")}
              </dt>
              <dd className="mt-1 text-zinc-200">{detail.quoteAsset || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.multiplier")}
              </dt>
              <dd className="mt-1 font-mono text-zinc-200">
                {detail.contractMultiplier || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.status")}
              </dt>
              <dd className="mt-1 text-zinc-200">{detail.status}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.categories")}
              </dt>
              <dd className="mt-1 text-zinc-200">
                {detail.categories?.length
                  ? detail.categories.join(", ")
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.margin")}
              </dt>
              <dd className="mt-1 text-zinc-200">
                {detail.marginToken || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">
                {t(lang, "market.detail.low24h")}
              </dt>
              <dd className="mt-1 font-mono text-zinc-200">
                {detail.low24h != null
                  ? fmtMarketPrice(detail.low24h)
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
