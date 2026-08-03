"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import FuturesSymbolSearch from "@/components/FuturesSymbolSearch";
import { api } from "@/lib/api-client";

type TickerSnap = {
  last: number;
  change24hPct: number;
  change: number;
  high: number;
  low: number;
  volumeBase: number;
  volumeQuote: number;
};

type FundingSnap = {
  rate: number;
  period: string;
  nextFundingTime: number | null;
};

type MetaSnap = {
  iconUrl: string | null;
  underlying: string;
  quoteAsset: string;
};

function pairLabel(symbol: string, meta: MetaSnap | null) {
  const base =
    meta?.underlying ||
    symbol.replace(/-SWAP-USDT$/i, "").replace(/-SWAP-USDC$/i, "") ||
    "—";
  const quote = (meta?.quoteAsset || "USDT").toUpperCase();
  return `${base}${quote}`;
}

function fmtHeaderPrice(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1000) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
  }
  if (n >= 1) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

function fmtCompact(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function fmtCountdown(ms: number) {
  if (!(ms > 0)) return "—";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function Stat({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 shrink-0 ${className}`}>
      <p className="truncate text-[10px] leading-none text-zinc-500">{label}</p>
      <div className="mt-1 font-mono text-[12px] font-medium tabular-nums leading-none text-zinc-100">
        {children}
      </div>
    </div>
  );
}

type Props = {
  symbol: string;
  onSymbolChange: (symbol: string) => void;
  mark: number | null;
  mid: number;
  leverage: number;
  accountBadge: ReactNode;
  trailing?: ReactNode;
};

export default function FuturesDeskHeader({
  symbol,
  onSymbolChange,
  mark,
  mid,
  leverage,
  accountBadge,
  trailing,
}: Props) {
  const [ticker, setTicker] = useState<TickerSnap | null>(null);
  const [funding, setFunding] = useState<FundingSnap | null>(null);
  const [meta, setMeta] = useState<MetaSnap | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [fav, setFav] = useState(false);

  useEffect(() => {
    let alive = true;
    setTicker(null);
    setFunding(null);
    setMeta(null);

    const loadMeta = async () => {
      try {
        const base = symbol.replace(/-SWAP-.*$/i, "");
        const res = await api.get<{
          rows?: Array<{
            symbol: string;
            underlying: string;
            quoteAsset: string;
            iconUrl: string | null;
          }>;
        }>("/toobit/market/overview", {
          params: { status: "TRADING", q: base, limit: 12 },
        });
        if (!alive) return;
        const hit =
          (res.data?.rows ?? []).find(
            (r) => r.symbol.toUpperCase() === symbol.toUpperCase(),
          ) ?? res.data?.rows?.[0];
        if (hit) {
          setMeta({
            iconUrl: hit.iconUrl,
            underlying: hit.underlying || base,
            quoteAsset: hit.quoteAsset || "USDT",
          });
        }
      } catch {
        /* ignore */
      }
    };

    const loadTicker = async () => {
      try {
        const res = await api.get<{
          last?: number;
          change24hPct?: number;
          change?: number;
          high?: number;
          low?: number;
          volumeBase?: number;
          volumeQuote?: number;
        }>("/toobit/market/ticker", { params: { symbol } });
        if (!alive || !res.data) return;
        setTicker({
          last: Number(res.data.last) || 0,
          change24hPct: Number(res.data.change24hPct) || 0,
          change: Number(res.data.change) || 0,
          high: Number(res.data.high) || 0,
          low: Number(res.data.low) || 0,
          volumeBase: Number(res.data.volumeBase) || 0,
          volumeQuote: Number(res.data.volumeQuote) || 0,
        });
      } catch {
        /* keep last */
      }
    };

    const loadFunding = async () => {
      try {
        const res = await api.get<FundingSnap>("/toobit/market/funding-rate", {
          params: { symbol },
        });
        if (!alive || !res.data) return;
        setFunding({
          rate: Number(res.data.rate) || 0,
          period: res.data.period || "8H",
          nextFundingTime: res.data.nextFundingTime,
        });
      } catch {
        if (alive) setFunding(null);
      }
    };

    void loadMeta();
    void loadTicker();
    void loadFunding();
    const id = setInterval(() => {
      void loadTicker();
      void loadFunding();
    }, 5_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [symbol]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const last = ticker?.last && ticker.last > 0 ? ticker.last : mid;
  const changePct = ticker?.change24hPct ?? 0;
  const changeAbs =
    ticker?.change && ticker.change !== 0
      ? ticker.change
      : last > 0 && changePct
        ? (last * changePct) / (100 + changePct)
        : 0;
  const up = changePct >= 0;
  const priceColor = up ? "text-brand-400" : "text-loss-500";
  const base = meta?.underlying || symbol.replace(/-SWAP-.*$/i, "") || "—";
  const quote = (meta?.quoteAsset || "USDT").toUpperCase();
  const label = pairLabel(symbol, meta);
  const markPx = mark && mark > 0 ? mark : last;
  const fundingMs =
    funding?.nextFundingTime != null
      ? Math.max(0, funding.nextFundingTime - now)
      : 0;
  const fundingPct = (funding?.rate ?? 0) * 100;

  const tone = useMemo(() => {
    const ac = base.toUpperCase();
    if (ac.includes("XAU") || ac.includes("GOLD")) return "#D4AF37";
    if (ac.includes("XAG")) return "#C0C0C0";
    return "#F7931A";
  }, [base]);

  return (
    <header className="flex h-[56px] shrink-0 items-center gap-3 overflow-x-auto border-b border-white/[0.06] bg-[#0b0b0d] px-3 scrollbar-none sm:gap-5 sm:px-4">
      {/* Symbol */}
      <div className="flex shrink-0 items-center gap-2.5">
        {meta?.iconUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={meta.iconUrl}
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 rounded-full bg-white/[0.04] object-cover ring-1 ring-white/10"
          />
        ) : (
          <span
            className="grid h-8 w-8 place-items-center rounded-full text-[10px] font-bold ring-1 ring-white/10"
            style={{ backgroundColor: `${tone}22`, color: tone }}
          >
            {base.slice(0, 2)}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <FuturesSymbolSearch
              value={symbol}
              onChange={onSymbolChange}
              variant="desk"
              deskLabel={label}
            />
            <button
              type="button"
              onClick={() => setFav((v) => !v)}
              className={`grid h-7 w-7 place-items-center rounded-md transition ${
                fav
                  ? "text-amber-400"
                  : "text-zinc-600 hover:bg-white/[0.04] hover:text-zinc-300"
              }`}
              aria-label="Favorite"
            >
              <Star size={14} fill={fav ? "currentColor" : "none"} />
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 ps-0.5">
            <span className="text-[10px] text-zinc-500">
              Perp · {leverage}x
            </span>
            {accountBadge}
          </div>
        </div>
      </div>

      {/* Last + change */}
      <div className="shrink-0 border-s border-white/[0.06] ps-3 sm:ps-4">
        <p
          className={`font-mono text-[20px] font-semibold tabular-nums leading-none tracking-tight ${priceColor}`}
        >
          {fmtHeaderPrice(last)}
        </p>
        <p
          className={`mt-1 font-mono text-[11px] tabular-nums leading-none ${priceColor}`}
        >
          {changeAbs >= 0 ? "+" : ""}
          {fmtHeaderPrice(Math.abs(changeAbs))} ({changePct >= 0 ? "+" : ""}
          {changePct.toFixed(2)}%)
        </p>
      </div>

      {/* Stats strip */}
      <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5 lg:gap-6">
        <Stat label="Mark Price">{fmtHeaderPrice(markPx)}</Stat>
        <Stat
          label={`Funding (${funding?.period || "8h"})`}
          className="hidden sm:block"
        >
          <span className="text-amber-400">
            {funding
              ? `${fundingPct >= 0 ? "" : "-"}${Math.abs(fundingPct).toFixed(4)}%`
              : "—"}
          </span>
          <span className="text-zinc-500"> / </span>
          <span className="text-zinc-200">{fmtCountdown(fundingMs)}</span>
        </Stat>
        <Stat label="24h High" className="hidden md:block">
          {fmtHeaderPrice(ticker?.high ?? 0)}
        </Stat>
        <Stat label="24h Low" className="hidden md:block">
          {fmtHeaderPrice(ticker?.low ?? 0)}
        </Stat>
        <Stat label={`24h Vol (${base})`} className="hidden lg:block">
          {fmtCompact(ticker?.volumeBase ?? 0)}
        </Stat>
        <Stat label={`24h Vol (${quote})`} className="hidden xl:block">
          {fmtCompact(ticker?.volumeQuote ?? 0)}
        </Stat>
      </div>

      {trailing ? (
        <div className="ms-auto flex shrink-0 items-center gap-2 border-s border-white/[0.06] ps-3">
          {trailing}
        </div>
      ) : null}
    </header>
  );
}
