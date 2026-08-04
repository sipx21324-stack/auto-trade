"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import FuturesSymbolSearch from "@/components/FuturesSymbolSearch";
import { displayTicker } from "@/components/SymbolSearch";
import { api } from "@/lib/api-client";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import {
  getToobitMarketSocket,
  retainToobitMarketSocket,
  type LiveTicker,
} from "@/lib/toobit-market-socket";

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
  assetClass: string;
  displayName: string | null;
};

/** Compact desk ticker: BTCUSDT / USDJPYUSDT (never …-USDTUSDT). */
function deskTickerLabel(symbol: string, meta: MetaSnap | null) {
  const underlying = meta?.underlying?.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (underlying) {
    const settlement =
      meta?.quoteAsset &&
      /^(USDT|USDC)$/i.test(meta.quoteAsset) &&
      meta.quoteAsset.toUpperCase() !== "USD"
        ? meta.quoteAsset.toUpperCase()
        : "USDT";
    return `${underlying}${settlement}`;
  }
  return displayTicker(normalizeFuturesSymbol(symbol));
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
    const contract = normalizeFuturesSymbol(symbol);

    const loadMeta = async () => {
      try {
        const searchQ = contract
          .replace(/-SWAP-(USDT|USDC|USD)$/i, "")
          .replace(/-(USDT|USDC|USD)$/i, "");
        const res = await api.get<{
          rows?: Array<{
            symbol: string;
            underlying: string;
            quoteAsset: string;
            iconUrl: string | null;
            assetClass?: string;
            displayName?: string | null;
          }>;
        }>("/toobit/market/overview", {
          params: { status: "TRADING", q: searchQ, limit: 24 },
        });
        if (!alive) return;
        const rows = res.data?.rows ?? [];
        const hit =
          rows.find(
            (r) => normalizeFuturesSymbol(r.symbol) === contract,
          ) ??
          rows.find((r) =>
            r.underlying?.toUpperCase() === searchQ.toUpperCase(),
          ) ??
          rows[0];
        if (hit) {
          setMeta({
            iconUrl: hit.iconUrl,
            underlying: hit.underlying || searchQ,
            quoteAsset: hit.quoteAsset || "USDT",
            assetClass: (hit.assetClass || "").toLowerCase(),
            displayName: hit.displayName ?? null,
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
        }>("/toobit/market/ticker", { params: { symbol: contract } });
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
        const res = await api.get<{
          rate?: number;
          fundingRate?: string | number;
          period?: string;
          nextFundingTime?: number | null;
        }>("/toobit/market/funding-rate", {
          params: { symbol: contract },
        });
        if (!alive || !res.data) return;
        const rateRaw = res.data.rate ?? res.data.fundingRate;
        setFunding({
          rate: Number(rateRaw) || 0,
          period: res.data.period || "8H",
          nextFundingTime: res.data.nextFundingTime ?? null,
        });
      } catch {
        if (alive) setFunding(null);
      }
    };

    void loadMeta();
    void loadTicker();
    void loadFunding();

    const release = retainToobitMarketSocket();
    const sock = getToobitMarketSocket();
    const onTicker = (payload: LiveTicker) => {
      if (!alive) return;
      if (normalizeFuturesSymbol(payload.symbol) !== contract) return;
      setTicker({
        last: payload.last || 0,
        change24hPct: payload.change24hPct || 0,
        change:
          payload.open > 0 ? payload.last - payload.open : 0,
        high: payload.high || 0,
        low: payload.low || 0,
        volumeBase: payload.volumeBase || 0,
        volumeQuote: payload.volumeQuote || 0,
      });
    };
    const onTrade = (payload: {
      symbol?: string;
      price?: number;
      side?: string;
    }) => {
      if (!alive) return;
      if (
        payload.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      const px = Number(payload.price);
      if (!(px > 0)) return;
      setTicker((prev) =>
        prev
          ? { ...prev, last: px }
          : {
              last: px,
              change24hPct: 0,
              change: 0,
              high: px,
              low: px,
              volumeBase: 0,
              volumeQuote: 0,
            },
      );
    };
    const onConnect = () => {
      sock.emit("subscribe", { symbol: contract });
    };
    sock.on("connect", onConnect);
    sock.on("ticker", onTicker);
    sock.on("trade", onTrade);
    if (sock.connected) onConnect();

    const id = setInterval(() => {
      void loadTicker();
      void loadFunding();
    }, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
      sock.emit("unsubscribe", { symbol: contract });
      sock.off("connect", onConnect);
      sock.off("ticker", onTicker);
      sock.off("trade", onTrade);
      release();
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
  const base = meta?.underlying || symbol.replace(/-SWAP-.*$/i, "").replace(/-(USDT|USDC|USD)$/i, "") || "—";
  const settlementAsset = (meta && meta.quoteAsset) || "USDT";
  const label = deskTickerLabel(symbol, meta);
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
              initialCategory={
                meta?.assetClass === "forex"
                  ? "forex"
                  : meta?.assetClass === "stock"
                    ? "stock"
                    : meta?.assetClass === "metal"
                      ? "metal"
                      : meta?.assetClass === "commodity"
                        ? "commodity"
                        : meta?.assetClass === "index"
                          ? "index"
                          : "crypto"
              }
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
        <Stat label={"24h Vol (" + settlementAsset + ")"} className="hidden xl:block">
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
