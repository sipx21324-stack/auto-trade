"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";

type TradingRules = {
  contract: string;
  contractType: string;
  settlementCurrency: string;
  sourceOfIndexPrice: string;
  pricePrecision: number | null;
  minTickSize: number | null;
  minTradeAmount: number | null;
  minTradeValue: number | null;
  fundingIntervalHours: number;
  maxLeverage: number;
  unrealizedPnlFormula?: { long: string; short: string };
  closedPnlFormula?: { long: string; short: string };
};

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
};

type Detail = {
  symbol: string;
  underlying: string;
  displayName?: string | null;
  description?: string | null;
  descriptionFa?: string | null;
  descriptionEn?: string | null;
  website?: string | null;
  whitepaperUrl?: string | null;
  twitterUrl?: string | null;
  telegramUrl?: string | null;
  explorerUrl?: string | null;
  coinFundamentals?: CoinFundamentals | null;
  tradingRules?: TradingRules | null;
};

function fmtUsd(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/[0.04] py-1.5 text-[11px]">
      <span className="shrink-0 text-zinc-500">{k}</span>
      <span className="min-w-0 text-end font-mono text-zinc-200" dir="ltr">
        {v ?? "—"}
      </span>
    </div>
  );
}

export default function DeskMarketCoinInfo({
  symbol,
  lang = "en",
}: {
  symbol: string;
  lang?: string;
}) {
  const isFa = lang === "fa";
  const [sub, setSub] = useState<"coin" | "rules">("coin");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<Detail>(
        `/toobit/market/futures/${encodeURIComponent(symbol)}`,
      );
      setDetail(res.data);
    } catch {
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    void load();
  }, [load]);

  const fund = detail?.coinFundamentals;
  const rules = detail?.tradingRules;
  const intro =
    (isFa
      ? detail?.descriptionFa || detail?.description
      : detail?.descriptionEn || detail?.description) || "";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 gap-0.5 border-b border-white/[0.05] px-1.5 py-1.5">
        {(
          [
            { id: "coin" as const, en: "Coin Info", fa: "کوین" },
            { id: "rules" as const, en: "Trading Rules", fa: "قوانین" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSub(t.id)}
            className={`rounded px-2 py-1 text-[10px] font-semibold ${
              sub === t.id
                ? "bg-white/[0.1] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {isFa ? t.fa : t.en}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin p-2.5">
        {loading ? (
          <p className="py-8 text-center text-[11px] text-zinc-600">…</p>
        ) : !detail ? (
          <p className="py-8 text-center text-[11px] text-zinc-600">
            {isFa ? "اطلاعاتی نیست" : "No info"}
          </p>
        ) : sub === "coin" ? (
          <div className="space-y-3">
            <p className="text-[12px] font-semibold text-white">
              {detail.displayName || detail.underlying}
            </p>
            <div>
              <Row k="Market Cap Ranking" v={fund?.marketCapRank != null ? `#${fund.marketCapRank}` : "—"} />
              <Row k="Circulating Market Cap" v={`${fmtUsd(fund?.circulatingMarketCap)} USDT`} />
              <Row k="Fully Diluted Market Cap" v={`${fmtUsd(fund?.fullyDilutedMarketCap)} USDT`} />
              <Row
                k="Market Dominance"
                v={
                  fund?.marketDominance != null
                    ? `${fund.marketDominance.toFixed(2)}%`
                    : "—"
                }
              />
              <Row
                k="Circulating Supply"
                v={
                  fund?.circulatingSupply != null
                    ? fund.circulatingSupply.toLocaleString()
                    : "—"
                }
              />
              <Row
                k="Maximum Supply"
                v={
                  fund?.maxSupply != null
                    ? fund.maxSupply.toLocaleString()
                    : "—"
                }
              />
              <Row
                k="Total Supply"
                v={
                  fund?.totalSupply != null
                    ? fund.totalSupply.toLocaleString()
                    : "—"
                }
              />
              <Row k="All Time High" v={`${fmtUsd(fund?.ath)} USDT`} />
              <Row k="All Time Low" v={`${fmtUsd(fund?.atl)} USDT`} />
              <Row
                k="Issuance Date"
                v={
                  fund?.genesisDate
                    ? new Date(fund.genesisDate).toLocaleString()
                    : "—"
                }
              />
            </div>
            {intro ? (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                  Intro
                </p>
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  {intro.slice(0, 600)}
                  {intro.length > 600 ? "…" : ""}
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {detail.website ? (
                <a
                  href={detail.website}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-sky-400"
                >
                  Website
                </a>
              ) : null}
              {detail.whitepaperUrl ? (
                <a
                  href={detail.whitepaperUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-sky-400"
                >
                  White Paper
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <Row k="Contract" v={rules?.contract} />
            <Row k="Contract Type" v={rules?.contractType} />
            <Row k="Settlement Currency" v={rules?.settlementCurrency} />
            <Row k="Source of Index Price" v={rules?.sourceOfIndexPrice} />
            <Row k="Price Precision" v={rules?.pricePrecision} />
            <Row k="Min. Tick Size" v={rules?.minTickSize} />
            <Row k="Min. Trade Amount" v={rules?.minTradeAmount} />
            <Row k="Min. Trade Value" v={rules?.minTradeValue != null ? `${rules.minTradeValue} USDT` : "—"} />
            <Row k="Funding Interval" v={rules?.fundingIntervalHours != null ? `${rules.fundingIntervalHours}H` : "—"} />
            <Row k="Max Leverage" v={rules?.maxLeverage != null ? `${rules.maxLeverage}X` : "—"} />
            {rules?.unrealizedPnlFormula ? (
              <div className="pt-2 text-[10px] leading-relaxed text-zinc-500" dir="ltr">
                <p className="text-zinc-400">Unrealized PnL</p>
                <p>Long: {rules.unrealizedPnlFormula.long}</p>
                <p>Short: {rules.unrealizedPnlFormula.short}</p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
