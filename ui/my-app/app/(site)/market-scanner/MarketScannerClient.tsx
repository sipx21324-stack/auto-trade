"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import DeskMarketMovers, {
  type ScannerHit,
} from "@/components/desk-market/DeskMarketMovers";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";

export default function MarketScannerClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const isFa = lang === "fa";
  const router = useRouter();
  const [active, setActive] = useState("BTC-SWAP-USDT");
  const [stats, setStats] = useState<{
    count: number;
    updatedAt: number;
    top: ScannerHit[];
  } | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await api.get<{
        count?: number;
        updatedAt?: number;
        rows?: ScannerHit[];
      }>("/scanner/markets", {
        params: { category: "hot", limit: 8 },
      });
      setStats({
        count: res.data?.count ?? 0,
        updatedAt: res.data?.updatedAt ?? Date.now(),
        top: res.data?.rows ?? [],
      });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadStats();
    const id = window.setInterval(() => void loadStats(), 30_000);
    return () => window.clearInterval(id);
  }, [loadStats]);

  const labels = useMemo(
    () => ({
      empty: t(lang, "scanner.empty"),
      trading: t(lang, "scanner.trading"),
      filters: {
        all: t(lang, "scanner.all"),
        hot: t(lang, "scanner.hot"),
        breakout: t(lang, "scanner.breakout"),
        pullback: t(lang, "scanner.pullback"),
        volume: t(lang, "scanner.volume"),
        liquidation: t(lang, "scanner.liquidation"),
        whale: t(lang, "scanner.whale"),
        smart_money: t(lang, "scanner.smartMoney"),
        funding_oi: t(lang, "scanner.fundingOi"),
        volatility: t(lang, "scanner.volatility"),
        ai: t(lang, "scanner.ai"),
        favorites: t(lang, "scanner.favorites"),
      },
    }),
    [lang],
  );

  const onSelect = (symbol: string) => {
    const s = normalizeFuturesSymbol(symbol);
    setActive(s);
    router.push(`/futures?symbol=${encodeURIComponent(s)}`);
  };

  return (
    <div className="relative min-h-0 flex-1 bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_65%_70%_at_30%_-10%,rgba(4,172,121,0.16),transparent_65%),radial-gradient(ellipse_50%_60%_at_90%_0%,rgba(124,58,237,0.12),transparent_55%)]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
              CELORAX · Market Scanner AI
            </p>
            <h1 className="mt-1.5 font-[family-name:var(--font-display)] text-[clamp(1.55rem,3.2vw,2.15rem)] font-semibold tracking-tight text-white">
              {t(lang, "scanner.title")}
            </h1>
            <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-zinc-500">
              {t(lang, "scanner.subtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/futures"
              className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 text-[12px] font-semibold text-zinc-200 transition hover:bg-white/[0.08]"
            >
              {t(lang, "scanner.openDesk")}
            </Link>
            <Link
              href="/intelligence/quant"
              className="rounded-lg bg-brand-500/90 px-3.5 py-2 text-[12px] font-semibold text-zinc-950 transition hover:bg-brand-400"
            >
              {t(lang, "scanner.strategyLab")}
            </Link>
          </div>
        </header>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t(lang, "scanner.statHits")}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-white">
              {stats?.count ?? "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t(lang, "scanner.statEngine")}
            </p>
            <p className="mt-1 text-[15px] font-medium text-white">
              Rules → AI
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t(lang, "scanner.statHint")}
            </p>
            <p className="mt-1 text-[13px] text-zinc-400">
              {isFa
                ? "روی AI بزنید تا دلیل دسته‌بندی را ببینید"
                : "Tap AI on a row for why it’s listed"}
            </p>
          </div>
        </div>

        {!compactTopEmpty(stats?.top) ? (
          <section className="mt-6">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              🔥 {t(lang, "scanner.hotStrip")}
            </h2>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scroll-thin">
              {(stats?.top ?? []).map((h) => (
                <button
                  key={h.symbol}
                  type="button"
                  onClick={() => onSelect(h.symbol)}
                  className="min-w-[140px] shrink-0 rounded-xl border border-white/[0.07] bg-[#0c0c10] px-3 py-2.5 text-start transition hover:border-brand-500/40"
                >
                  <p className="text-[12px] font-semibold text-white">
                    {h.underlying}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-[12px] tabular-nums ${
                      h.change24hPct >= 0 ? "text-brand-400" : "text-loss-500"
                    }`}
                  >
                    {h.change24hPct >= 0 ? "+" : ""}
                    {h.change24hPct.toFixed(2)}%
                  </p>
                  <p className="mt-1 text-[10px] text-zinc-500">
                    AI {h.aiScore ?? "—"} · {h.primarySignal.replace(/_/g, " ")}
                  </p>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-8 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0b0b0d]">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <p className="text-[13px] font-semibold text-white">
              {t(lang, "scanner.panelTitle")}
            </p>
            <p className="text-[11px] text-zinc-500">
              {t(lang, "scanner.liveHint")}
            </p>
          </div>
          <div className="h-[min(70dvh,720px)]">
            <DeskMarketMovers
              activeSymbol={active}
              onSelectSymbol={onSelect}
              lang={lang}
              compact={false}
              paginated
              labels={labels}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function compactTopEmpty(top?: ScannerHit[]) {
  return !top || top.length === 0;
}
