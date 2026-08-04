"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ExternalLink,
  Newspaper,
  Search,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type Category = "all" | "crypto" | "forex" | "stocks" | "economy" | "trending";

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

type FearGreed = {
  value: number | null;
  classification: string | null;
  btcDominance: number | null;
  ethDominance: number | null;
  totalMarketcap: number | null;
  totalVolume24h: number | null;
  trending: Array<{ symbol: string; name: string }> | null;
  createdAt: string | null;
};

const TABS: Category[] = [
  "all",
  "crypto",
  "forex",
  "stocks",
  "economy",
  "trending",
];

function tabLabel(lang: Parameters<typeof t>[0], cat: Category) {
  switch (cat) {
    case "crypto":
      return t(lang, "news.catCrypto");
    case "forex":
      return t(lang, "news.catForex");
    case "stocks":
      return t(lang, "news.catStocks");
    case "economy":
      return t(lang, "news.catEconomy");
    case "trending":
      return t(lang, "news.catTrending");
    default:
      return t(lang, "news.catAll");
  }
}

function sentimentClass(s: string) {
  if (s === "bullish") return "text-emerald-400";
  if (s === "bearish") return "text-rose-400";
  return "text-zinc-500";
}

function fgTone(v: number | null) {
  if (v == null) return "text-zinc-400";
  if (v <= 25) return "text-rose-400";
  if (v <= 45) return "text-orange-300";
  if (v <= 55) return "text-zinc-200";
  if (v <= 75) return "text-lime-300";
  return "text-emerald-400";
}

function fmtUsd(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${n.toLocaleString()}`;
}

function fmtWhen(iso: string, lang: string) {
  try {
    return new Date(iso).toLocaleString(lang === "fa" ? "fa-IR" : undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function parseCat(raw: string | null): Category {
  if (
    raw === "crypto" ||
    raw === "forex" ||
    raw === "stocks" ||
    raw === "economy" ||
    raw === "trending"
  ) {
    return raw;
  }
  return "all";
}

export default function NewsClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const category = parseCat(searchParams.get("cat"));
  const [items, setItems] = useState<NewsArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [fg, setFg] = useState<FearGreed | null>(null);
  const [qDraft, setQDraft] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const setCategory = useCallback(
    (cat: Category) => {
      setPage(1);
      const params = new URLSearchParams(searchParams.toString());
      if (cat === "all") params.delete("cat");
      else params.set("cat", cat);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (category === "trending") {
        const res = await api.get<NewsArticle[]>("/news/trending", {
          params: { limit: 40 },
        });
        const list = Array.isArray(res.data) ? res.data : [];
        setItems(list);
        setTotal(list.length);
        setPages(1);
      } else {
        const res = await api.get<{
          items: NewsArticle[];
          total: number;
          pages: number;
        }>("/news", {
          params: {
            page,
            limit: 20,
            ...(category !== "all" ? { category } : {}),
            ...(q.trim() ? { q: q.trim() } : {}),
          },
        });
        setItems(res.data?.items ?? []);
        setTotal(res.data?.total ?? 0);
        setPages(res.data?.pages ?? 1);
      }
    } catch {
      setError(t(lang, "news.error"));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [category, page, q, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api
      .get<FearGreed>("/fear-greed")
      .then((res) => setFg(res.data ?? null))
      .catch(() => setFg(null));
  }, []);

  // Reset page when category/query changes via URL
  useEffect(() => {
    setPage(1);
  }, [category]);

  const countsHint = useMemo(() => {
    if (loading) return t(lang, "news.loading");
    return t(lang, "news.count", { n: total });
  }, [loading, total, lang]);

  return (
    <div className="relative bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_70%_80%_at_50%_-20%,rgba(4,172,121,0.12),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
              <Newspaper size={13} strokeWidth={2.2} />
              CELORAX · {t(lang, "nav.news")}
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.6rem,3.5vw,2.35rem)] font-semibold leading-tight tracking-tight text-white">
              {t(lang, "news.headline")}
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">
              {t(lang, "news.sub")}
            </p>
          </div>

          {/* Fear & Greed compact */}
          <div className="flex shrink-0 items-stretch gap-3 rounded-none border border-white/[0.08] bg-[#0c0c0e] px-4 py-3 sm:min-w-[260px]">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                {t(lang, "news.fearGreed")}
              </p>
              <p
                className={`mt-1 font-mono text-3xl font-semibold tabular-nums leading-none ${fgTone(fg?.value ?? null)}`}
              >
                {fg?.value ?? "—"}
              </p>
              <p className="mt-1 text-[12px] text-zinc-400">
                {fg?.classification ?? "—"}
              </p>
            </div>
            <div className="ms-auto border-s border-white/[0.06] ps-3 text-[12px] text-zinc-500">
              <p>
                BTC.D{" "}
                <span className="font-mono text-zinc-300">
                  {fg?.btcDominance != null
                    ? `${fg.btcDominance.toFixed(1)}%`
                    : "—"}
                </span>
              </p>
              <p className="mt-1">
                {t(lang, "news.marketCap")}{" "}
                <span className="font-mono text-zinc-300">
                  {fmtUsd(fg?.totalMarketcap ?? null)}
                </span>
              </p>
            </div>
          </div>
        </header>

        {/* Category tabs */}
        <div className="mt-8 flex flex-wrap items-center gap-2 border-b border-white/[0.07] pb-3">
          {TABS.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium transition ${
                  active
                    ? "bg-white/[0.1] text-white"
                    : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"
                }`}
              >
                {cat === "trending" ? (
                  <TrendingUp size={14} strokeWidth={2} />
                ) : null}
                {tabLabel(lang, cat)}
              </button>
            );
          })}

          <form
            className="relative ms-auto w-full max-w-xs"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setQ(qDraft);
            }}
          >
            <Search
              size={14}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder={t(lang, "news.search")}
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-black/30 pe-3 ps-9 text-[13px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-brand-500/40"
            />
          </form>
        </div>

        <p className="mt-3 text-[12px] text-zinc-600">{countsHint}</p>

        {error ? (
          <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-300">
            {error}
          </p>
        ) : null}

        {/* Trending coins from CoinGecko */}
        {fg?.trending?.length ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-zinc-600">
              {t(lang, "news.hot")}
            </span>
            {fg.trending.slice(0, 8).map((coin) => (
              <Link
                key={coin.symbol}
                href={`/futures?symbol=${encodeURIComponent(`${coin.symbol}-USDT`)}`}
                className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-brand-500/30 hover:text-white"
              >
                {coin.symbol}
              </Link>
            ))}
          </div>
        ) : null}

        {/* Feed */}
        <ul className="mt-6 divide-y divide-white/[0.06] border border-white/[0.07]">
          {loading ? (
            <li className="px-5 py-14 text-center text-[13px] text-zinc-500">
              {t(lang, "news.loading")}
            </li>
          ) : items.length === 0 ? (
            <li className="px-5 py-14 text-center text-[13px] text-zinc-500">
              {t(lang, "news.empty")}
            </li>
          ) : (
            items.map((a) => (
              <li key={a.id}>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex gap-4 px-4 py-4 transition hover:bg-white/[0.02] sm:px-5 sm:py-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] uppercase tracking-wider text-zinc-500">
                      <span className="text-brand-400">
                        {tabLabel(
                          lang,
                          (["crypto", "forex", "stocks", "economy"].includes(
                            a.category,
                          )
                            ? a.category
                            : "all") as Category,
                        )}
                      </span>
                      <span aria-hidden>·</span>
                      <span>{a.source}</span>
                      <span aria-hidden>·</span>
                      <time dateTime={a.publishedAt}>
                        {fmtWhen(a.publishedAt, lang)}
                      </time>
                      <span
                        className={`ms-1 font-semibold normal-case tracking-normal ${sentimentClass(a.sentiment)}`}
                      >
                        {a.sentiment !== "unknown" && a.sentiment !== "neutral"
                          ? a.sentiment
                          : ""}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-[15px] font-semibold leading-snug text-white transition group-hover:text-brand-300 sm:text-[16px]">
                      {a.title}
                    </h2>
                    {a.summary ? (
                      <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-zinc-500">
                        {a.summary}
                      </p>
                    ) : null}
                    {(a.symbols?.length ?? 0) > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {a.symbols.slice(0, 5).map((sym) => (
                          <span
                            key={sym}
                            className="rounded-sm bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400"
                          >
                            {sym}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <ExternalLink
                    size={15}
                    className="mt-1 shrink-0 text-zinc-600 transition group-hover:text-zinc-300"
                  />
                </a>
              </li>
            ))
          )}
        </ul>

        {category !== "trending" && pages > 1 ? (
          <div className="mt-5 flex items-center justify-between text-[12px] text-zinc-500">
            <span>
              {t(lang, "news.page", { page, pages })}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-md border border-white/10 px-3 disabled:opacity-40"
              >
                {t(lang, "news.prev")}
              </button>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 rounded-md border border-white/10 px-3 disabled:opacity-40"
              >
                {t(lang, "news.next")}
              </button>
            </div>
          </div>
        ) : null}

        <p className="mt-8 text-center text-[12px] text-zinc-600">
          <Link href="/blog" className="text-zinc-400 underline-offset-2 hover:text-white hover:underline">
            {t(lang, "news.alsoBlog")}
          </Link>
        </p>
      </div>
    </div>
  );
}
