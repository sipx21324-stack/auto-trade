"use client";

import {
  useCallback,
  useEffect,
  useState,
  type MouseEvent,
} from "react";
import { Search, Sparkles, Star, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import { fmtBookPrice } from "./types";

export type ScannerCategoryId =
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

export type ScannerHit = {
  symbol: string;
  underlying: string;
  displayName: string | null;
  iconUrl: string | null;
  last: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volumeQuote: number;
  signals: string[];
  primarySignal: string;
  score: number;
  reasons: string[];
  tags: string[];
  aiScore?: number | null;
  aiBias?: "bullish" | "bearish" | "neutral" | null;
  updatedAt: number;
};

const FAV_KEY = "celorax.scanner.favorites";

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

function signalLabel(sig: string) {
  return sig.replace(/_/g, " ");
}

function signalTone(sig: string) {
  if (
    [
      "breakout",
      "rally",
      "new_high",
      "price_up",
      "high_vol_up",
      "smart_money",
    ].includes(sig)
  ) {
    return "text-brand-400";
  }
  if (
    [
      "pullback",
      "new_low",
      "price_down",
      "high_vol_down",
      "liquidation_zone",
    ].includes(sig)
  ) {
    return "text-loss-500";
  }
  if (
    ["whale_flow", "funding_stress", "volume_spike", "volatility"].includes(sig)
  ) {
    return "text-amber-400";
  }
  return "text-sky-400";
}

function fmtClock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function saveFavorites(symbols: string[]) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(symbols));
  } catch {
    /* ignore */
  }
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
        width={28}
        height={28}
        className="h-7 w-7 shrink-0 rounded-full bg-white/[0.04] object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[9px] font-bold text-zinc-400">
      {initials}
    </span>
  );
}

const PAGE_SIZE_COMPACT = 40;
const PAGE_SIZE_FULL = 25;

export default function DeskMarketMovers({
  activeSymbol,
  onSelectSymbol,
  labels,
  compact = true,
  lang = "en",
  paginated,
}: {
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  labels: {
    empty: string;
    trading: string;
    filters?: Partial<Record<string, string>>;
  };
  compact?: boolean;
  /** Show page controls. Defaults to true on the full page (`compact=false`). */
  paginated?: boolean;
  lang?: "fa" | "en" | "ar" | "ru" | string;
}) {
  const isFa = lang === "fa";
  const showPager = paginated ?? !compact;
  const pageSize = compact ? PAGE_SIZE_COMPACT : PAGE_SIZE_FULL;
  const [filter, setFilter] = useState<ScannerCategoryId>("hot");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ScannerHit[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [explainSym, setExplainSym] = useState<string | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explain, setExplain] = useState<{
    headline: string;
    bullets: string[];
    bias: string;
    confidence: number;
    risk: string;
    source: string;
  } | null>(null);

  useEffect(() => {
    setFavorites(loadFavorites());
  }, []);

  useEffect(() => {
    setPage(1);
  }, [filter, q]);

  const load = useCallback(async () => {
    try {
      if (filter === "favorites") {
        const res = await api.get<{
          rows?: ScannerHit[];
          total?: number;
        }>("/scanner/markets", {
          params: {
            category: "all",
            page: 1,
            pageSize: 200,
            enrichAi: "1",
          },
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
        const tp = Math.max(1, Math.ceil(favRows.length / pageSize));
        const safe = Math.min(page, tp);
        const start = (safe - 1) * pageSize;
        setTotal(favRows.length);
        setTotalPages(tp);
        setRows(favRows.slice(start, start + pageSize));
        if (safe !== page) setPage(safe);
      } else {
        const res = await api.get<{
          rows?: ScannerHit[];
          total?: number;
          count?: number;
          page?: number;
          totalPages?: number;
        }>("/scanner/markets", {
          params: {
            category: filter,
            page: showPager ? page : 1,
            pageSize: showPager ? pageSize : compact ? 100 : 160,
            enrichAi: "1",
            ...(q.trim() ? { q: q.trim() } : {}),
          },
        });
        let next = res.data?.rows ?? [];
        const needle = q.trim().toUpperCase();
        if (needle && !showPager) {
          next = next.filter(
            (r) =>
              r.symbol.includes(needle) ||
              r.underlying.toUpperCase().includes(needle) ||
              (r.displayName ?? "").toUpperCase().includes(needle),
          );
        }
        setRows(next);
        const tot = res.data?.total ?? res.data?.count ?? next.length;
        setTotal(tot);
        setTotalPages(
          res.data?.totalPages ?? Math.max(1, Math.ceil(tot / pageSize)),
        );
        if (res.data?.page && res.data.page !== page) {
          setPage(res.data.page);
        }
      }
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, [filter, compact, page, pageSize, showPager, favorites, q]);

  useEffect(() => {
    setLoading(true);
    void load();
    const timer = window.setInterval(() => void load(), 18_000);
    return () => window.clearInterval(timer);
  }, [load]);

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

  const openExplain = async (symbol: string, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setExplainSym(symbol);
    setExplain(null);
    setExplainLoading(true);
    try {
      const res = await api.get<{
        explanation?: {
          headline: string;
          bullets: string[];
          bias: string;
          confidence: number;
          risk: string;
          source: string;
        };
      }>("/scanner/explain", {
        params: { symbol, lang: isFa ? "fa" : "en" },
      });
      setExplain(res.data?.explanation ?? null);
    } catch {
      setExplain(null);
    } finally {
      setExplainLoading(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0b0d]">
      {/* Category chips — match /market-scanner language */}
      <div className="shrink-0 border-b border-white/[0.06] px-2 py-2">
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CATEGORIES.map((f) => {
            const label = labels.filters?.[f.id] ?? t(lang, f.key);
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setPage(1);
                }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition whitespace-nowrap ${
                  active
                    ? "bg-white text-[#111114]"
                    : "text-zinc-500 ring-1 ring-white/[0.06] hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <label className="relative mt-2 block">
          <Search
            size={12}
            className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-zinc-600"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t(lang, "nav.megaSearch")}
            className="w-full rounded-full border border-white/[0.06] bg-black/25 py-1.5 pe-2.5 ps-7 text-[11px] text-white outline-none placeholder:text-zinc-600 focus:border-white/15"
          />
        </label>
      </div>

      {explainSym ? (
        <div className="shrink-0 border-b border-white/[0.06] bg-[#0c0c10] px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-400">
                <Sparkles size={10} />
                AI · {explainSym.replace(/-SWAP-.*$/, "")}
              </p>
              {explainLoading ? (
                <p className="mt-1 text-[11px] text-zinc-500">…</p>
              ) : explain ? (
                <>
                  <p className="mt-1 text-[12px] font-medium text-white">
                    {explain.headline}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {explain.bullets.map((b) => (
                      <li
                        key={b}
                        className="text-[11px] leading-snug text-zinc-400"
                      >
                        · {b}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 flex flex-wrap gap-2 text-[10px] text-zinc-500">
                    <span
                      className={
                        explain.bias === "bullish"
                          ? "text-brand-400"
                          : explain.bias === "bearish"
                            ? "text-loss-500"
                            : "text-zinc-400"
                      }
                    >
                      {explain.bias} · {explain.confidence}%
                    </span>
                    <span>{explain.source}</span>
                  </p>
                </>
              ) : (
                <p className="mt-1 text-[11px] text-zinc-500">
                  {isFa ? "توضیحی در دسترس نیست" : "No explanation"}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setExplainSym(null);
                setExplain(null);
              }}
              className="shrink-0 rounded p-0.5 text-zinc-500 transition hover:text-white"
              aria-label="close"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        {loading && rows.length === 0 ? (
          <p className="px-3 py-8 text-center text-[11px] text-zinc-600">…</p>
        ) : rows.length === 0 ? (
          <p className="px-3 py-8 text-center text-[11px] text-zinc-600">
            {labels.empty || t(lang, "scanner.empty")}
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.04]">
            {rows.map((m) => {
              const up = m.change24hPct >= 0;
              const active = m.symbol === activeSymbol;
              const fav = favorites.includes(m.symbol);
              return (
                <li key={`${m.primarySignal}-${m.symbol}`}>
                  <div
                    className={`flex w-full items-start gap-2 px-2.5 py-2.5 transition ${
                      active ? "bg-white/[0.05]" : "hover:bg-white/[0.035]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => toggleFav(m.symbol, e)}
                      className="mt-1 shrink-0 text-zinc-600 transition hover:text-amber-400"
                      aria-label="favorite"
                    >
                      <Star
                        size={12}
                        className={
                          fav ? "fill-amber-400 text-amber-400" : ""
                        }
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectSymbol(m.symbol)}
                      className="flex min-w-0 flex-1 items-start gap-2 text-start"
                    >
                      <AssetIcon url={m.iconUrl} label={m.underlying} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-semibold text-white">
                              {m.displayName || m.underlying}
                              <span className="ms-1 font-normal text-zinc-500">
                                USDT
                              </span>
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-zinc-500">
                              <span className="font-mono tabular-nums">
                                {fmtClock(m.updatedAt)}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-600">
                                {Math.round(m.score)}
                              </span>
                              {m.aiScore != null ? (
                                <span className="text-brand-400/90">
                                  AI {m.aiScore}
                                </span>
                              ) : null}
                            </p>
                            <p
                              className={`mt-0.5 truncate text-[10px] font-medium uppercase tracking-wide ${signalTone(m.primarySignal)}`}
                            >
                              {signalLabel(m.primarySignal)}
                            </p>
                            {!compact && m.reasons[0] ? (
                              <p className="mt-1 line-clamp-1 text-[10px] text-zinc-600">
                                {m.reasons[0]}
                              </p>
                            ) : null}
                          </div>
                          <div className="shrink-0 text-end">
                            <p className="font-mono text-[12px] font-semibold tabular-nums text-white">
                              {fmtMarketPrice(m.last) || fmtBookPrice(m.last)}
                            </p>
                            <p
                              className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                                up ? "text-brand-400" : "text-loss-500"
                              }`}
                            >
                              {fmtMarketPct(m.change24hPct)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => void openExplain(m.symbol, e)}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold text-zinc-500 transition hover:bg-white/[0.06] hover:text-brand-400"
                    >
                      <Sparkles size={9} />
                      AI
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showPager && total > 0 ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] px-3 py-2">
          <p className="text-[10px] tabular-nums text-zinc-500">
            {isFa
              ? `${total} مورد · صفحه ${page} از ${totalPages}`
              : `${total} hits · page ${page} / ${totalPages}`}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded px-2 py-1 text-[10px] font-semibold text-zinc-300 transition enabled:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {isFa ? "قبلی" : "Prev"}
            </button>
            {pageButtons(page, totalPages).map((p, idx) =>
              p === "…" ? (
                <span
                  key={`e-${idx}`}
                  className="px-1 text-[10px] text-zinc-600"
                >
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  className={`min-w-[1.6rem] rounded px-1.5 py-1 font-mono text-[10px] font-semibold tabular-nums transition ${
                    p === page
                      ? "bg-white/[0.12] text-white"
                      : "text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200"
                  }`}
                >
                  {p}
                </button>
              ),
            )}
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded px-2 py-1 text-[10px] font-semibold text-zinc-300 transition enabled:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {isFa ? "بعدی" : "Next"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.06] px-3 py-1.5">
          <p className="text-[10px] tabular-nums text-zinc-600">
            {total} {t(lang, "scanner.statHits").toLowerCase()}
          </p>
          <p className="text-[10px] text-zinc-600">
            {t(lang, "scanner.liveHint")}
          </p>
        </div>
      )}
    </div>
  );
}

/** Compact page number strip: 1 … 4 5 6 … 20 */
function pageButtons(current: number, total: number): Array<number | "…"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const set = new Set<number>([1, total, current, current - 1, current + 1]);
  if (current <= 3) {
    set.add(2);
    set.add(3);
    set.add(4);
  }
  if (current >= total - 2) {
    set.add(total - 1);
    set.add(total - 2);
    set.add(total - 3);
  }
  const sorted = [...set]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  let prev = 0;
  for (const n of sorted) {
    if (prev && n - prev > 1) out.push("…");
    out.push(n);
    prev = n;
  }
  return out;
}
