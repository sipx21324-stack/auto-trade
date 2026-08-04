"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
} from "lucide-react";
import { api } from "@/lib/api-client";

type NewsArticle = {
  id: number;
  title: string;
  summary: string | null;
  url: string;
  image: string | null;
  source: string;
  sourceCode: string | null;
  publishedAt: string;
  category: string;
  symbols: string[];
  sentiment: string;
  importance: string;
  aiEnriched: boolean;
};

type NewsListResponse = {
  items: NewsArticle[];
  total: number;
  page: number;
  limit: number;
  pages: number;
};

type NewsSource = {
  id: number;
  code: string;
  name: string;
  type: string;
  category: string;
  enabled: boolean;
  lastFetchedAt: string | null;
  lastError: string | null;
};

type FearGreed = {
  value: number | null;
  classification: string | null;
  btcDominance: number | null;
  ethDominance: number | null;
  totalMarketcap: number | null;
  totalVolume24h: number | null;
  trending: Array<{ id: string; name: string; symbol: string; rank?: number }> | null;
  createdAt: string | null;
};

const CATEGORIES = ["ALL", "crypto", "forex", "stocks", "economy"] as const;

function sentimentClass(s: string) {
  if (s === "bullish") return "bg-emerald-500/15 text-emerald-300";
  if (s === "bearish") return "bg-rose-500/15 text-rose-300";
  return "bg-zinc-500/15 text-zinc-400";
}

function fgColor(v: number | null) {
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

function fmtWhen(iso: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function AdminNewsPage() {
  const [items, setItems] = useState<NewsArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [category, setCategory] =
    useState<(typeof CATEGORIES)[number]>("ALL");
  const [q, setQ] = useState("");
  const [qDraft, setQDraft] = useState("");
  const [sources, setSources] = useState<NewsSource[]>([]);
  const [fg, setFg] = useState<FearGreed | null>(null);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState("");
  const [ingestMsg, setIngestMsg] = useState("");

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get<NewsListResponse>("/news", {
        params: {
          page,
          limit: 25,
          ...(category !== "ALL" ? { category } : {}),
          ...(q.trim() ? { q: q.trim() } : {}),
        },
      });
      setItems(res.data?.items ?? []);
      setTotal(res.data?.total ?? 0);
      setPages(res.data?.pages ?? 1);
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(typeof msg === "string" ? msg : "Failed to load news");
    } finally {
      setLoading(false);
    }
  }, [page, category, q]);

  const loadMeta = useCallback(async () => {
    try {
      const [srcRes, fgRes] = await Promise.all([
        api.get<NewsSource[]>("/news/sources"),
        api.get<FearGreed>("/fear-greed"),
      ]);
      setSources(Array.isArray(srcRes.data) ? srcRes.data : []);
      setFg(fgRes.data ?? null);
    } catch {
      /* ignore meta errors */
    }
  }, []);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  async function runIngest() {
    setIngesting(true);
    setIngestMsg("");
    setError("");
    try {
      const res = await api.post<{
        rss?: { inserted?: number; skipped?: number; sources?: number };
        sentiment?: { fearGreed?: number; classification?: string } | null;
      }>("/news/ingest");
      const r = res.data?.rss;
      const s = res.data?.sentiment;
      setIngestMsg(
        `Ingest done · +${r?.inserted ?? 0} new · ${r?.skipped ?? 0} skipped` +
          (s
            ? ` · F&G ${s.fearGreed} (${s.classification})`
            : ""),
      );
      await Promise.all([loadNews(), loadMeta()]);
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(
        typeof msg === "string" ? msg : "Ingest failed (admin auth required)",
      );
    } finally {
      setIngesting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-zinc-400">
            <Newspaper className="h-4 w-4" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
              News
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold text-white">
            News service
          </h1>
          <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-zinc-500">
            RSS + Fear &amp; Greed + CoinGecko. Cron every 5 min · {total}{" "}
            articles in DB.
          </p>
        </div>
        <button
          type="button"
          disabled={ingesting}
          onClick={() => void runIngest()}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-amber-500 px-4 text-[12px] font-bold text-black transition hover:bg-amber-400 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${ingesting ? "animate-spin" : ""}`}
          />
          {ingesting ? "Ingesting…" : "Ingest now"}
        </button>
      </header>

      {error ? (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-300">
          {error}
        </p>
      ) : null}
      {ingestMsg ? (
        <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[13px] text-emerald-300">
          {ingestMsg}
        </p>
      ) : null}

      {/* Fear & Greed + market */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-wide text-zinc-500">
            Fear &amp; Greed
          </p>
          <p className={`mt-2 text-3xl font-semibold tabular-nums ${fgColor(fg?.value ?? null)}`}>
            {fg?.value ?? "—"}
          </p>
          <p className="mt-1 text-[12px] text-zinc-400">
            {fg?.classification ?? "No snapshot yet"}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-wide text-zinc-500">
            BTC dominance
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-white">
            {fg?.btcDominance != null
              ? `${fg.btcDominance.toFixed(2)}%`
              : "—"}
          </p>
          <p className="mt-1 text-[12px] text-zinc-500">
            ETH{" "}
            {fg?.ethDominance != null
              ? `${fg.ethDominance.toFixed(2)}%`
              : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-wide text-zinc-500">
            Total market cap
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-white">
            {fmtUsd(fg?.totalMarketcap ?? null)}
          </p>
          <p className="mt-1 text-[12px] text-zinc-500">
            Vol 24h {fmtUsd(fg?.totalVolume24h ?? null)}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-wide text-zinc-500">
            Trending
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(fg?.trending ?? []).slice(0, 6).map((t) => (
              <span
                key={t.id}
                className="rounded-sm bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
              >
                {t.symbol}
              </span>
            ))}
            {!fg?.trending?.length ? (
              <span className="text-[12px] text-zinc-600">—</span>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] text-zinc-600">
            Updated {fmtWhen(fg?.createdAt ?? null)}
          </p>
        </div>
      </div>

      {/* Sources */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
        <table className="w-full min-w-[720px] text-start text-[13px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">Source</th>
              <th className="px-3 py-2.5 font-medium">Type</th>
              <th className="px-3 py-2.5 font-medium">Category</th>
              <th className="px-3 py-2.5 font-medium">Last fetch</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr
                key={s.id}
                className="border-t border-white/[0.05] text-zinc-200"
              >
                <td className="px-3 py-2.5">
                  <div className="font-medium text-white">{s.name}</div>
                  <div className="font-mono text-[11px] text-zinc-500">
                    {s.code}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-zinc-400">{s.type}</td>
                <td className="px-3 py-2.5 text-zinc-400">{s.category}</td>
                <td className="px-3 py-2.5 text-[12px] text-zinc-500">
                  {fmtWhen(s.lastFetchedAt)}
                </td>
                <td className="px-3 py-2.5">
                  {!s.enabled ? (
                    <span className="text-zinc-600">disabled</span>
                  ) : s.lastError ? (
                    <span
                      className="max-w-[220px] truncate text-rose-300"
                      title={s.lastError}
                    >
                      error
                    </span>
                  ) : (
                    <span className="text-emerald-400">ok</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setPage(1);
                setCategory(c);
              }}
              className={`h-8 rounded-md px-3 text-[12px] font-medium transition ${
                category === c
                  ? "bg-white/10 text-white"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <form
          className="relative ms-auto w-full max-w-xs"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQ(qDraft);
          }}
        >
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
            placeholder="Search title…"
            className="h-8 w-full rounded-md border border-white/10 bg-black/40 pe-3 ps-8 text-[12px] text-zinc-200 outline-none focus:border-amber-500/40"
          />
        </form>
      </div>

      {/* Articles */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
        <table className="w-full min-w-[960px] text-start text-[13px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">Title</th>
              <th className="px-3 py-2.5 font-medium">Source</th>
              <th className="px-3 py-2.5 font-medium">Cat</th>
              <th className="px-3 py-2.5 font-medium">Sentiment</th>
              <th className="px-3 py-2.5 font-medium">Symbols</th>
              <th className="px-3 py-2.5 font-medium">Published</th>
              <th className="px-3 py-2.5 font-medium text-end">Link</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-10 text-center text-zinc-500"
                >
                  Loading…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-10 text-center text-zinc-500"
                >
                  No articles — click Ingest now
                </td>
              </tr>
            ) : (
              items.map((a) => (
                <tr
                  key={a.id}
                  className="border-t border-white/[0.05] text-zinc-200"
                >
                  <td className="max-w-[360px] px-3 py-3">
                    <div className="line-clamp-2 font-medium text-white">
                      {a.title}
                    </div>
                    {a.summary ? (
                      <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500">
                        {a.summary}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-zinc-400">{a.source}</td>
                  <td className="px-3 py-3 text-zinc-400">{a.category}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-sm px-2 py-0.5 text-[10px] font-semibold uppercase ${sentimentClass(a.sentiment)}`}
                    >
                      {a.sentiment}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(a.symbols ?? []).slice(0, 4).map((sym) => (
                        <span
                          key={sym}
                          className="rounded-sm bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                        >
                          {sym}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[12px] text-zinc-500">
                    {fmtWhen(a.publishedAt)}
                  </td>
                  <td className="px-3 py-3 text-end">
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[12px] text-zinc-500">
        <span>
          Page {page} / {pages} · {total} total
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-8 rounded-md border border-white/10 px-3 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="h-8 rounded-md border border-white/10 px-3 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
