"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import {
  Search,
  Star,
  ArrowUpRight,
  Activity,
  Sparkles,
} from "lucide-react";
import type { ScannerHit } from "@/components/desk-market/DeskMarketMovers";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";

type ScannerCategoryId =
  | "all"
  | "hot"
  | "breakout"
  | "pullback"
  | "volume"
  | "liquidation"
  | "whale"
  | "smart_money"
  | "funding_oi"
  | "volatility"
  | "ai"
  | "favorites";

type ExplainPayload = {
  headline: string;
  bullets: string[];
  bias: string;
  confidence: number;
  risk: string;
  source: string;
};

const FAV_KEY = "celorax.scanner.favorites";
const PAGE_SIZE = 24;

const CATEGORIES: { id: ScannerCategoryId; key: string }[] = [
  { id: "all", key: "scanner.all" },
  { id: "hot", key: "scanner.hot" },
  { id: "breakout", key: "scanner.breakout" },
  { id: "pullback", key: "scanner.pullback" },
  { id: "volume", key: "scanner.volume" },
  { id: "liquidation", key: "scanner.liquidation" },
  { id: "whale", key: "scanner.whale" },
  { id: "smart_money", key: "scanner.smartMoney" },
  { id: "funding_oi", key: "scanner.fundingOi" },
  { id: "volatility", key: "scanner.volatility" },
  { id: "ai", key: "scanner.ai" },
  { id: "favorites", key: "scanner.favorites" },
];

const ease = [0.22, 1, 0.36, 1] as const;

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function saveFavorites(next: string[]) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function signalLabel(sig: string) {
  return sig.replace(/_/g, " ");
}

function biasTone(bias: string) {
  if (bias === "bullish") return "text-brand-400";
  if (bias === "bearish") return "text-loss-500";
  return "text-zinc-400";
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
    <span className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06] text-[11px] font-bold text-zinc-300">
      {initials}
    </span>
  );
}

function fmtVol(n: number) {
  if (!(n > 0)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}

function fmtClock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export default function MarketScannerClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const isFa = lang === "fa";
  const reduceMotion = useReducedMotion();

  const [category, setCategory] = useState<ScannerCategoryId>("hot");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ScannerHit[]>([]);
  const [hot, setHot] = useState<ScannerHit[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [selected, setSelected] = useState<ScannerHit | null>(null);
  const [explain, setExplain] = useState<ExplainPayload | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [clockReady, setClockReady] = useState(false);

  useEffect(() => {
    setClockReady(true);
    setFavorites(loadFavorites());
  }, []);

  useEffect(() => {
    setPage(1);
  }, [category, q]);

  const load = useCallback(async () => {
    try {
      if (category === "favorites") {
        const res = await api.get<{
          rows?: ScannerHit[];
          updatedAt?: number;
        }>("/scanner/markets", {
          params: { category: "all", page: 1, pageSize: 200, enrichAi: "1" },
        });
        const set = new Set(favorites);
        let favRows = (res.data?.rows ?? [])
          .filter((r) => set.has(r.symbol))
          .sort((a, b) => b.score - a.score);
        const needle = q.trim().toUpperCase();
        if (needle) {
          favRows = favRows.filter(
            (r) =>
              r.symbol.includes(needle) ||
              r.underlying.toUpperCase().includes(needle) ||
              (r.displayName ?? "").toUpperCase().includes(needle),
          );
        }
        const tp = Math.max(1, Math.ceil(favRows.length / PAGE_SIZE));
        const safe = Math.min(page, tp);
        const start = (safe - 1) * PAGE_SIZE;
        setTotal(favRows.length);
        setTotalPages(tp);
        setRows(favRows.slice(start, start + PAGE_SIZE));
        setUpdatedAt(res.data?.updatedAt ?? Date.now());
        if (safe !== page) setPage(safe);
      } else {
        const res = await api.get<{
          rows?: ScannerHit[];
          total?: number;
          count?: number;
          page?: number;
          totalPages?: number;
          updatedAt?: number;
        }>("/scanner/markets", {
          params: {
            category,
            page,
            pageSize: PAGE_SIZE,
            q: q.trim() || undefined,
            enrichAi: "1",
          },
        });
        setRows(res.data?.rows ?? []);
        const tot =
          res.data?.total ?? res.data?.count ?? res.data?.rows?.length ?? 0;
        setTotal(tot);
        setTotalPages(
          res.data?.totalPages ?? Math.max(1, Math.ceil(tot / PAGE_SIZE)),
        );
        setUpdatedAt(res.data?.updatedAt ?? Date.now());
      }
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, [category, page, q, favorites]);

  const loadHot = useCallback(async () => {
    try {
      const res = await api.get<{ rows?: ScannerHit[]; updatedAt?: number }>(
        "/scanner/markets",
        { params: { category: "hot", limit: 10, enrichAi: "1" } },
      );
      setHot(res.data?.rows ?? []);
      if (res.data?.updatedAt) setUpdatedAt(res.data.updatedAt);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load();
    const id = window.setInterval(() => void load(), 18_000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    void loadHot();
    const id = window.setInterval(() => void loadHot(), 30_000);
    return () => window.clearInterval(id);
  }, [loadHot]);

  const loadExplain = useCallback(
    async (symbol: string) => {
      setExplain(null);
      setExplainLoading(true);
      try {
        const res = await api.get<{ explanation?: ExplainPayload }>(
          "/scanner/explain",
          { params: { symbol, lang: isFa ? "fa" : "en" } },
        );
        setExplain(res.data?.explanation ?? null);
      } catch {
        setExplain(null);
      } finally {
        setExplainLoading(false);
      }
    },
    [isFa],
  );

  const selectHit = (hit: ScannerHit) => {
    setSelected(hit);
    void loadExplain(hit.symbol);
  };

  const chartHref = (symbol: string) => {
    const s = normalizeFuturesSymbol(symbol);
    return `/futures?symbol=${encodeURIComponent(s)}`;
  };

  const toggleFav = (symbol: string, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(symbol)
        ? prev.filter((s) => s !== symbol)
        : [...prev, symbol];
      saveFavorites(next);
      return next;
    });
  };

  const selectedOrFirst = selected ?? rows[0] ?? null;

  useEffect(() => {
    if (!selected && rows[0]) {
      setSelected(rows[0]);
      void loadExplain(rows[0].symbol);
    }
  }, [rows, selected, loadExplain]);

  const liveLabel = useMemo(() => {
    if (!clockReady || updatedAt == null) return "--:--:--";
    return fmtClock(updatedAt);
  }, [clockReady, updatedAt]);

  return (
    <div
      className="relative min-h-full w-full text-zinc-200"
      dir={dir}
      style={
        {
          "--scan-bg": "#09090b",
          "--scan-ink": "#f4f4f5",
          "--scan-muted": "#71717a",
          "--scan-line": "rgba(255,255,255,0.07)",
          "--scan-panel": "#0c0c0f",
          "--scan-accent": "var(--brand-500)",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(ellipse 70% 42% at 12% 0%, rgba(4,172,121,0.14), transparent 55%), radial-gradient(ellipse 45% 30% at 100% 0%, rgba(255,255,255,0.03), transparent 50%)",
          backgroundRepeat: "no-repeat",
        } as CSSProperties
      }
    >
      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Composition: brand + one job */}
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease }}
          >
            <p className="font-[family-name:var(--font-display)] text-[11px] font-semibold uppercase tracking-[0.28em] text-[var(--scan-accent)]">
              CELORAX
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.75rem,4vw,2.6rem)] font-semibold tracking-tight text-[var(--scan-ink)]">
              {t(lang, "scanner.title")}
            </h1>
            <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-[var(--scan-muted)]">
              {t(lang, "scanner.subtitle")}
            </p>
          </motion.div>

          <motion.div
            className="flex flex-wrap items-center gap-2"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--scan-line)] bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-40" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-400" />
              </span>
              {t(lang, "scanner.liveHint")} · {liveLabel}
            </span>
            <Link
              href="/market"
              className="rounded-full border border-[var(--scan-line)] px-3.5 py-2 text-[12px] font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              {t(lang, "nav.catAll")} Markets
            </Link>
            <Link
              href="/futures"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--scan-accent)] px-3.5 py-2 text-[12px] font-semibold text-zinc-950 transition hover:brightness-110"
            >
              {t(lang, "scanner.openDesk")}
              <ArrowUpRight size={14} />
            </Link>
          </motion.div>
        </header>

        {/* Hot strip */}
        <motion.section
          className="mt-8"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.12 }}
        >
          <div className="mb-3 flex items-center gap-2">
            <Activity size={14} className="text-brand-400" />
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {t(lang, "scanner.hotStrip")}
            </h2>
            <span className="font-mono text-[11px] text-zinc-600">
              {total} {t(lang, "scanner.statHits").toLowerCase()}
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(hot.length ? hot : rows.slice(0, 8)).map((h, i) => {
              const up = h.change24hPct >= 0;
              const active = selectedOrFirst?.symbol === h.symbol;
              return (
                <motion.div
                  key={h.symbol}
                  initial={reduceMotion ? false : { opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: Math.min(i * 0.04, 0.28), ease }}
                  className="shrink-0"
                >
                  <Link
                    href={chartHref(h.symbol)}
                    onMouseEnter={() => selectHit(h)}
                    className={`block min-w-[152px] border-b-2 px-3 py-3 text-start transition ${
                      active
                        ? "border-brand-400 bg-white/[0.04]"
                        : "border-transparent bg-white/[0.02] hover:bg-white/[0.045]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <AssetIcon url={h.iconUrl} label={h.underlying} />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-white">
                          {h.underlying}
                        </p>
                        <p
                          className={`font-mono text-[12px] tabular-nums ${
                            up ? "text-brand-400" : "text-loss-500"
                          }`}
                        >
                          {fmtMarketPct(h.change24hPct)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 truncate text-[10px] uppercase tracking-wide text-zinc-500">
                      {signalLabel(h.primarySignal)}
                    </p>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </motion.section>

        {/* Filters + search */}
        <div className="mt-6 flex flex-col gap-3 border-y border-[var(--scan-line)] py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? "bg-white text-[#111114]"
                      : "text-zinc-500 ring-1 ring-white/[0.06] hover:text-zinc-200"
                  }`}
                >
                  {t(lang, c.key)}
                </button>
              );
            })}
          </div>
          <label className="relative block w-full sm:max-w-[240px]">
            <Search
              size={14}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t(lang, "nav.megaSearch")}
              className="w-full rounded-full border border-[var(--scan-line)] bg-black/20 py-2 pe-3 ps-9 text-[13px] text-white outline-none placeholder:text-zinc-600 focus:border-white/20"
            />
          </label>
        </div>

        {/* Desk: list + AI panel */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.85fr)]">
          <section className="min-w-0">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-white">
                {t(lang, "scanner.panelTitle")}
              </h2>
              <p className="font-mono text-[11px] text-zinc-600">
                {total} · p{page}/{totalPages}
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-[var(--scan-line)] bg-[var(--scan-panel)]">
              <div className="max-h-[min(62vh,720px)] overflow-y-auto [scrollbar-width:thin]">
                {loading && rows.length === 0 ? (
                  <p className="px-4 py-16 text-center text-sm text-zinc-500">
                    …
                  </p>
                ) : rows.length === 0 ? (
                  <p className="px-4 py-16 text-center text-sm text-zinc-500">
                    {t(lang, "scanner.empty")}
                  </p>
                ) : (
                  <ul>
                    <AnimatePresence mode="popLayout" initial={false}>
                      {rows.map((h, i) => {
                        const up = h.change24hPct >= 0;
                        const active = selectedOrFirst?.symbol === h.symbol;
                        const fav = favorites.includes(h.symbol);
                        return (
                          <motion.li
                            key={h.symbol}
                            layout={!reduceMotion}
                            initial={reduceMotion ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: Math.min(i * 0.015, 0.2) }}
                            className={`border-b border-white/[0.04] last:border-0 ${
                              active ? "bg-white/[0.04]" : "hover:bg-white/[0.025]"
                            }`}
                          >
                            <div className="flex w-full items-center gap-3 px-3 py-3 sm:px-4">
                              <button
                                type="button"
                                onClick={(e) => toggleFav(h.symbol, e)}
                                className="shrink-0 text-zinc-600 transition hover:text-amber-400"
                                aria-label="favorite"
                              >
                                <Star
                                  size={14}
                                  className={
                                    fav
                                      ? "fill-amber-400 text-amber-400"
                                      : ""
                                  }
                                />
                              </button>
                              <Link
                                href={chartHref(h.symbol)}
                                onMouseEnter={() => selectHit(h)}
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-start"
                              >
                                <AssetIcon
                                  url={h.iconUrl}
                                  label={h.underlying}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline gap-2">
                                    <span className="truncate text-[13px] font-semibold text-white">
                                      {h.displayName || h.underlying}
                                    </span>
                                    <span className="shrink-0 font-mono text-[10px] text-zinc-600">
                                      {Math.round(h.score)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                                    {signalLabel(h.primarySignal)}
                                    {h.signals.slice(1, 3).map((s) => (
                                      <span key={s}> · {signalLabel(s)}</span>
                                    ))}
                                  </p>
                                </div>
                                <div className="shrink-0 text-end">
                                  <p className="font-mono text-[13px] tabular-nums text-white">
                                    {fmtMarketPrice(h.last)}
                                  </p>
                                  <p
                                    className={`font-mono text-[12px] tabular-nums ${
                                      up ? "text-brand-400" : "text-loss-500"
                                    }`}
                                  >
                                    {fmtMarketPct(h.change24hPct)}
                                  </p>
                                </div>
                                <div className="hidden w-16 shrink-0 text-end sm:block">
                                  <p className="font-mono text-[11px] text-zinc-500">
                                    {fmtVol(h.volumeQuote)}
                                  </p>
                                </div>
                              </Link>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                )}
              </div>

              {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--scan-line)] px-3 py-2.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg px-3 py-1.5 text-[12px] text-zinc-400 transition hover:text-white disabled:opacity-30"
                  >
                    ←
                  </button>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="rounded-lg px-3 py-1.5 text-[12px] text-zinc-400 transition hover:text-white disabled:opacity-30"
                  >
                    →
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          {/* AI / detail panel — interaction surface */}
          <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">
            <AnimatePresence mode="wait">
              {selectedOrFirst ? (
                <motion.div
                  key={selectedOrFirst.symbol}
                  initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.32, ease }}
                  className="rounded-xl border border-[var(--scan-line)] bg-[var(--scan-panel)] p-5"
                >
                  <div className="flex items-start gap-3">
                    <AssetIcon
                      url={selectedOrFirst.iconUrl}
                      label={selectedOrFirst.underlying}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-[family-name:var(--font-display)] text-lg font-semibold text-white">
                        {selectedOrFirst.displayName ||
                          selectedOrFirst.underlying}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {selectedOrFirst.symbol}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[var(--scan-line)] py-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-zinc-600">
                        {t(lang, "market.colPrice")}
                      </p>
                      <p className="mt-1 font-mono text-[14px] text-white">
                        {fmtMarketPrice(selectedOrFirst.last)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-zinc-600">
                        {t(lang, "market.colChange")}
                      </p>
                      <p
                        className={`mt-1 font-mono text-[14px] ${
                          selectedOrFirst.change24hPct >= 0
                            ? "text-brand-400"
                            : "text-loss-500"
                        }`}
                      >
                        {fmtMarketPct(selectedOrFirst.change24hPct)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-zinc-600">
                        Score
                      </p>
                      <p className="mt-1 font-mono text-[14px] text-white">
                        {Math.round(selectedOrFirst.score)}
                        {selectedOrFirst.aiScore != null ? (
                          <span className="ms-1 text-[11px] text-zinc-500">
                            AI {Math.round(selectedOrFirst.aiScore)}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                      <Sparkles size={12} className="text-brand-400" />
                      AI
                    </p>
                    {explainLoading ? (
                      <p className="text-[13px] text-zinc-500">…</p>
                    ) : explain ? (
                      <>
                        <p className="text-[14px] font-medium leading-snug text-white">
                          {explain.headline}
                        </p>
                        <ul className="mt-3 space-y-1.5">
                          {explain.bullets.map((b) => (
                            <li
                              key={b}
                              className="text-[12px] leading-relaxed text-zinc-400"
                            >
                              <span className="me-1.5 text-brand-400/80">·</span>
                              {b}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 flex flex-wrap gap-2 text-[11px]">
                          <span className={biasTone(explain.bias)}>
                            {explain.bias} · {explain.confidence}%
                          </span>
                          {explain.risk ? (
                            <span className="text-zinc-600">{explain.risk}</span>
                          ) : null}
                        </p>
                      </>
                    ) : (
                      <p className="text-[13px] text-zinc-500">
                        {isFa
                          ? "توضیح AI در دسترس نیست — دلایل قانون‌محور:"
                          : "No AI brief — rule reasons:"}
                      </p>
                    )}
                    {!explain && selectedOrFirst.reasons?.length ? (
                      <ul className="mt-2 space-y-1">
                        {selectedOrFirst.reasons.slice(0, 4).map((r) => (
                          <li
                            key={r}
                            className="text-[12px] text-zinc-400"
                          >
                            · {r}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  <div className="mt-6 flex flex-wrap gap-2">
                    <Link
                      href={chartHref(selectedOrFirst.symbol)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--scan-accent)] px-4 py-2.5 text-[13px] font-semibold text-zinc-950 transition hover:brightness-110"
                    >
                      {t(lang, "scanner.trading")}
                      <ArrowUpRight size={15} />
                    </Link>
                    <Link
                      href={`/market/${encodeURIComponent(selectedOrFirst.symbol)}`}
                      className="inline-flex items-center justify-center rounded-full border border-[var(--scan-line)] px-4 py-2.5 text-[13px] font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white"
                    >
                      {t(lang, "market.details")}
                    </Link>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="rounded-xl border border-dashed border-[var(--scan-line)] px-5 py-16 text-center text-sm text-zinc-600"
                >
                  {t(lang, "scanner.empty")}
                </motion.div>
              )}
            </AnimatePresence>
          </aside>
        </div>
      </div>
    </div>
  );
}
