"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type TickerSnap = {
  last: number;
  change24hPct: number;
  high: number;
  low: number;
  volumeQuote: number;
};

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

type SpotPair = {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  iconUrl?: string | null;
  displayName?: string;
};

export default function SpotDeskHeader({
  symbol,
  baseAsset,
  quoteAsset,
  last,
  accountBadge,
  trailing,
  onSymbolChange,
}: {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  last: number;
  accountBadge: ReactNode;
  trailing?: ReactNode;
  onSymbolChange: (symbol: string) => void;
}) {
  const { lang } = useLanguage();
  const [ticker, setTicker] = useState<TickerSnap | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [q, setQ] = useState("");
  const [pairs, setPairs] = useState<SpotPair[]>([]);
  const [iconUrl, setIconUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await api.get<{
          symbols?: SpotPair[];
        }>("/toobit/market/spot");
        if (!alive) return;
        const rows = (res.data?.symbols ?? []).filter(
          (s) =>
            s.symbol &&
            !s.symbol.includes("-SWAP-") &&
            (s.quoteAsset || "").toUpperCase() === "USDT",
        );
        setPairs(rows);
        const hit = rows.find(
          (r) => r.symbol.toUpperCase() === symbol.toUpperCase(),
        );
        setIconUrl(hit?.iconUrl ?? null);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, [symbol]);

  useEffect(() => {
    let alive = true;
    setTicker(null);
    const load = async () => {
      try {
        const res = await api.get<{
          last?: number;
          change24hPct?: number;
          high?: number;
          low?: number;
          volumeQuote?: number;
        }>("/toobit/market/ticker", { params: { symbol } });
        if (!alive || !res.data) return;
        setTicker({
          last: Number(res.data.last) || 0,
          change24hPct: Number(res.data.change24hPct) || 0,
          high: Number(res.data.high) || 0,
          low: Number(res.data.low) || 0,
          volumeQuote: Number(res.data.volumeQuote) || 0,
        });
      } catch {
        /* keep */
      }
    };
    void load();
    const id = setInterval(() => void load(), 5_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [symbol]);

  const price = ticker?.last && ticker.last > 0 ? ticker.last : last;
  const changePct = ticker?.change24hPct ?? 0;
  const up = changePct >= 0;
  const priceColor = up ? "text-brand-400" : "text-loss-500";

  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const list = pairs.slice();
    list.sort((a, b) => a.baseAsset.localeCompare(b.baseAsset));
    if (!needle) return list.slice(0, 40);
    return list
      .filter((p) =>
        `${p.symbol} ${p.baseAsset} ${p.displayName ?? ""}`
          .toUpperCase()
          .includes(needle),
      )
      .slice(0, 40);
  }, [pairs, q]);

  return (
    <header className="relative flex h-[56px] shrink-0 items-center gap-3 overflow-x-auto border-b border-white/[0.06] bg-[#0b0b0d] px-3 scrollbar-none sm:gap-5 sm:px-4">
      <Link
        href="/spot"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-200"
        aria-label={t(lang, "spot.backMarkets")}
      >
        <ArrowLeft size={16} />
      </Link>

      <div className="flex shrink-0 items-center gap-2.5">
        {iconUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={iconUrl}
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 rounded-full bg-white/[0.04] object-cover ring-1 ring-white/10"
          />
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-300 ring-1 ring-white/10">
            {baseAsset.slice(0, 2)}
          </span>
        )}
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex items-center gap-1.5 text-start"
          >
            <span className="text-[15px] font-semibold tracking-tight text-white">
              {baseAsset}
              <span className="font-normal text-zinc-500">/{quoteAsset}</span>
            </span>
            <Search size={13} className="text-zinc-500" />
          </button>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-500">
              {t(lang, "spot.deskBadge")}
            </span>
            {accountBadge}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-s border-white/[0.06] ps-3 sm:ps-4">
        <p
          className={`font-mono text-[20px] font-semibold tabular-nums leading-none tracking-tight ${priceColor}`}
        >
          {fmtHeaderPrice(price)}
        </p>
        <p
          className={`mt-1 font-mono text-[11px] tabular-nums leading-none ${priceColor}`}
        >
          {changePct >= 0 ? "+" : ""}
          {changePct.toFixed(2)}%
        </p>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5 lg:gap-6">
        <Stat label={t(lang, "spot.colChange")} className="hidden sm:block">
          <span className={priceColor}>
            {changePct >= 0 ? "+" : ""}
            {changePct.toFixed(2)}%
          </span>
        </Stat>
        <Stat label="24h High" className="hidden md:block">
          {fmtHeaderPrice(ticker?.high ?? 0)}
        </Stat>
        <Stat label="24h Low" className="hidden md:block">
          {fmtHeaderPrice(ticker?.low ?? 0)}
        </Stat>
        <Stat label={t(lang, "spot.colVolume")} className="hidden lg:block">
          {fmtCompact(ticker?.volumeQuote ?? 0)}
        </Stat>
      </div>

      {trailing}

      {pickerOpen ? (
        <div className="absolute start-3 top-[calc(100%+6px)] z-40 w-[min(100vw-1.5rem,20rem)] overflow-hidden rounded-xl border border-white/[0.1] bg-[#0c0c0e] shadow-floating">
          <div className="border-b border-white/[0.06] p-2">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t(lang, "spot.search")}
              className="w-full rounded-lg border border-white/10 bg-[#121216] px-3 py-2 text-[13px] text-foreground outline-none placeholder:text-zinc-600 focus:border-brand-500/40"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {filtered.map((p) => (
              <li key={p.symbol}>
                <button
                  type="button"
                  onClick={() => {
                    onSymbolChange(p.symbol.toUpperCase());
                    setPickerOpen(false);
                    setQ("");
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-start text-[13px] transition hover:bg-white/[0.04]"
                >
                  <span className="font-semibold text-zinc-100">
                    {p.baseAsset}
                  </span>
                  <span className="text-zinc-500">/{p.quoteAsset}</span>
                </button>
              </li>
            ))}
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-[12px] text-zinc-500">
                {t(lang, "spot.empty")}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </header>
  );
}
