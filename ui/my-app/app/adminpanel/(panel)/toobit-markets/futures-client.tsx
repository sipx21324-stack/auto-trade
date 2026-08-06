"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  backfillFuturesCandles,
  enrichFuturesIcons,
  rebuildMarketTaxonomy,
  fetchFuturesChartHealth,
  fetchToobitFuturesMarkets,
  reloadFuturesQuotes,
  syncBrokerMarkets,
  updateFuturesMarket,
  type ChartHealthLevel,
  type ChartHealthPayload,
  type FuturesMarketRow,
  type FuturesMarketsPayload,
  type MatchStatus,
  type Venue,
} from "./actions";

type AssetClassId =
  | "ALL"
  | "crypto"
  | "forex"
  | "metal"
  | "stock"
  | "index"
  | "commodity";

type ForexTierId = "ALL" | "major" | "minor" | "exotic";

type CryptoSectorId =
  | "ALL"
  | "layer12"
  | "defi"
  | "ai"
  | "meme"
  | "gamefi"
  | "infra"
  | "pow"
  | "storage"
  | "metaverse"
  | "nft"
  | "payments"
  | "new"
  | "other";

const ASSET_TABS: Array<{
  id: AssetClassId;
  label: string;
  labelFa: string;
}> = [
  { id: "ALL", label: "All", labelFa: "همه" },
  { id: "crypto", label: "Crypto", labelFa: "ارز دیجیتال" },
  { id: "forex", label: "Forex", labelFa: "فارکس / ارزها" },
  { id: "metal", label: "Metals", labelFa: "فلزات" },
  { id: "index", label: "Index", labelFa: "شاخص‌ها" },
  { id: "stock", label: "Stocks", labelFa: "سهام" },
  { id: "commodity", label: "Commodity", labelFa: "کامودیتی" },
];

const FOREX_TIER_TABS: Array<{
  id: ForexTierId;
  label: string;
  labelFa: string;
}> = [
  { id: "ALL", label: "All FX", labelFa: "همه فارکس" },
  { id: "major", label: "Major", labelFa: "مینجر" },
  { id: "minor", label: "Minor", labelFa: "مینور" },
  { id: "exotic", label: "Exotic", labelFa: "اگزوتیک" },
];

const CRYPTO_SECTOR_TABS: Array<{
  id: CryptoSectorId;
  label: string;
  labelFa: string;
}> = [
  { id: "ALL", label: "All", labelFa: "همه کریپتو" },
  { id: "layer12", label: "Layer 1/2", labelFa: "لایه ۱/۲" },
  { id: "defi", label: "DeFi", labelFa: "دیفای" },
  { id: "ai", label: "AI", labelFa: "هوش مصنوعی" },
  { id: "meme", label: "Meme", labelFa: "میم" },
  { id: "gamefi", label: "GameFi", labelFa: "گیم‌فای" },
  { id: "infra", label: "Infra", labelFa: "زیرساخت" },
  { id: "pow", label: "PoW", labelFa: "اثبات کار" },
  { id: "storage", label: "Storage", labelFa: "ذخیره‌سازی" },
  { id: "metaverse", label: "Metaverse", labelFa: "متاورس" },
  { id: "nft", label: "NFT", labelFa: "NFT" },
  { id: "payments", label: "Payments", labelFa: "پرداخت" },
  { id: "new", label: "New", labelFa: "جدید" },
  { id: "other", label: "Other", labelFa: "سایر" },
];

const PAGE_SIZES = [25, 50, 100, 200] as const;

function AssetIcon({
  url,
  label,
}: {
  url?: string | null;
  label: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) {
    return (
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-400">
        {label.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className="h-8 w-8 shrink-0 rounded-full bg-white/[0.04] object-cover"
      onError={() => setBroken(true)}
    />
  );
}

function MatchPill({ status }: { status?: MatchStatus }) {
  const map: Record<MatchStatus, string> = {
    matched: "bg-emerald-500/15 text-emerald-300",
    toobit_only: "bg-sky-500/15 text-sky-300",
    bingx_only: "bg-amber-500/15 text-amber-200",
    mexc_only: "bg-rose-500/15 text-rose-300",
  };
  const label: Record<MatchStatus, string> = {
    matched: "Multi",
    toobit_only: "T only",
    bingx_only: "B only",
    mexc_only: "M only",
  };
  if (!status) return <span className="text-xs text-zinc-500">—</span>;
  return (
    <span
      className={`inline-block max-w-full truncate rounded px-1.5 py-0.5 text-[10px] font-bold ${map[status]}`}
      title={status}
    >
      {label[status]}
    </span>
  );
}

function formatPrice(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function DiffCell({
  diff,
  pct,
}: {
  diff: number | null | undefined;
  pct: number | null | undefined;
}) {
  if (diff == null || pct == null) {
    return <span className="text-xs text-zinc-600">—</span>;
  }
  const pos = diff > 0;
  const neg = diff < 0;
  const color = pos
    ? "text-emerald-300"
    : neg
      ? "text-rose-300"
      : "text-zinc-400";
  const sign = pos ? "+" : "";
  return (
    <span className={`font-mono text-[11px] tabular-nums ${color}`}>
      <span className="block">
        {sign}
        {formatPrice(diff)}
      </span>
      <span className="block text-[10px] opacity-80">
        {sign}
        {pct.toFixed(3)}%
      </span>
    </span>
  );
}

function PriceStack({
  toobit,
  bingx,
  mexc,
}: {
  toobit?: number | null;
  bingx?: number | null;
  mexc?: number | null;
}) {
  const rows: Array<{ tag: string; tone: string; value: number | null | undefined }> = [
    { tag: "T", tone: "text-sky-400", value: toobit },
    { tag: "B", tone: "text-amber-300", value: bingx },
    { tag: "M", tone: "text-rose-300", value: mexc },
  ];
  return (
    <div className="space-y-0.5 font-mono text-[11px] tabular-nums leading-tight">
      {rows.map((r) => (
        <div key={r.tag} className="flex items-baseline gap-1.5">
          <span className={`w-3 shrink-0 text-[9px] font-bold ${r.tone}`}>
            {r.tag}
          </span>
          <span className="text-zinc-200">{formatPrice(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function VenueStack({
  toobit,
  bingx,
  mexc,
}: {
  toobit?: string | null;
  bingx?: string | null;
  mexc?: string | null;
}) {
  const rows: Array<{ tag: string; tone: string; value?: string | null }> = [
    { tag: "T", tone: "text-sky-400", value: toobit },
    { tag: "B", tone: "text-amber-300", value: bingx },
    { tag: "M", tone: "text-rose-300", value: mexc },
  ];
  return (
    <div className="space-y-0.5 font-mono text-[10px] leading-tight">
      {rows.map((r) => (
        <div key={r.tag} className="flex min-w-0 items-center gap-1.5">
          <span className={`w-3 shrink-0 text-[9px] font-bold ${r.tone}`}>
            {r.tag}
          </span>
          <span
            className="truncate text-zinc-400"
            title={r.value ?? undefined}
          >
            {r.value ?? "—"}
          </span>
        </div>
      ))}
    </div>
  );
}

function ClassPill({
  assetClass,
  forexTier,
  cryptoSector,
}: {
  assetClass: string;
  forexTier?: "major" | "minor" | "exotic" | null;
  cryptoSector?: string | null;
}) {
  const colors: Record<string, string> = {
    crypto: "bg-sky-500/15 text-sky-300",
    forex: "bg-violet-500/15 text-violet-300",
    metal: "bg-amber-500/15 text-amber-200",
    stock: "bg-emerald-500/15 text-emerald-300",
    index: "bg-rose-500/15 text-rose-300",
    commodity: "bg-orange-500/15 text-orange-200",
  };
  const fa: Record<string, string> = {
    crypto: "کریپتو",
    forex: "فارکس",
    metal: "فلز",
    stock: "سهام",
    index: "شاخص",
    commodity: "کامودیتی",
  };
  const tierFa: Record<string, string> = {
    major: "مینجر",
    minor: "مینور",
    exotic: "اگزوتیک",
  };
  const sectorFa: Record<string, string> = Object.fromEntries(
    CRYPTO_SECTOR_TABS.filter((t) => t.id !== "ALL").map((t) => [
      t.id,
      t.labelFa,
    ]),
  );
  let label = fa[assetClass] ?? assetClass;
  if (assetClass === "forex" && forexTier) {
    label = `${fa.forex} · ${tierFa[forexTier] ?? forexTier}`;
  } else if (assetClass === "crypto" && cryptoSector) {
    label = `${fa.crypto} · ${sectorFa[cryptoSector] ?? cryptoSector}`;
  }
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
        colors[assetClass] ?? "bg-zinc-500/20 text-zinc-400"
      }`}
      title={
        forexTier
          ? `${assetClass}/${forexTier}`
          : cryptoSector
            ? `${assetClass}/${cryptoSector}`
            : assetClass
      }
    >
      {label}
    </span>
  );
}

function HealthPill({ level }: { level: ChartHealthLevel }) {
  const map: Record<ChartHealthLevel, { cls: string; fa: string }> = {
    complete: {
      cls: "bg-emerald-500/15 text-emerald-300",
      fa: "تکمیل",
    },
    partial: {
      cls: "bg-amber-500/15 text-amber-200",
      fa: "ناقص",
    },
    missing: {
      cls: "bg-rose-500/15 text-rose-300",
      fa: "خالی",
    },
  };
  const m = map[level];
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${m.cls}`}>
      {m.fa}
    </span>
  );
}

function formatVol(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function ChartHealthPanel({
  health,
  pending,
  onRefresh,
  assetClass,
  onAssetClass,
}: {
  health: ChartHealthPayload | null;
  pending: boolean;
  onRefresh: () => void;
  assetClass: AssetClassId;
  onAssetClass: (v: AssetClassId) => void;
}) {
  const [level, setLevel] = useState<"ALL" | ChartHealthLevel>("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null);
  const pageSize = 50;

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return (health?.rows ?? []).filter((r) => {
      if (level !== "ALL" && r.level !== level) return false;
      if (!needle) return true;
      return (
        r.symbol.includes(needle) ||
        r.underlying.toUpperCase().includes(needle)
      );
    });
  }, [health, level, q]);

  useEffect(() => setPage(1), [level, q, assetClass]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const s = health?.summary;

  async function runBackfill() {
    setBackfilling(true);
    setBackfillMsg(null);
    const res = await backfillFuturesCandles(100);
    setBackfilling(false);
    if (!res.ok) {
      setBackfillMsg(res.error);
      return;
    }
    setBackfillMsg(
      `بک‌فیل: ${res.data.filled}/${res.data.attempted} نماد پر شد`,
    );
    onRefresh();
  }

  return (
    <section className="mb-8 space-y-4 rounded-xl border border-white/[0.08] bg-[#0c0c0f] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">
            سلامت دیتابیس چارت / حجم
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-500">
            {health?.criteria.note ??
              "بررسی کش ۱ساعته و تیکر دسکتاپ (چارت زنده از صرافی است، نه از این جدول)."}
          </p>
          {backfillMsg ? (
            <p className="mt-1 text-xs text-amber-200">{backfillMsg}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void runBackfill()}
            disabled={backfilling || pending}
            className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
          >
            {backfilling ? "بک‌فیل…" : "تکمیل ناقص‌ها (۱h)"}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={pending}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
          >
            {pending ? "…" : "بروزرسانی سلامت"}
          </button>
        </div>
      </div>

      {s ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" dir="ltr">
          {[
            {
              label: "Complete",
              fa: "تکمیل",
              n: s.complete,
              tone: "text-emerald-300 border-emerald-500/20 bg-emerald-500/10",
            },
            {
              label: "Partial",
              fa: "ناقص",
              n: s.partial,
              tone: "text-amber-200 border-amber-500/20 bg-amber-500/10",
            },
            {
              label: "Missing",
              fa: "خالی",
              n: s.missing,
              tone: "text-rose-300 border-rose-500/20 bg-rose-500/10",
            },
            {
              label: "5m bars",
              fa: "کندل ۵دقیقه",
              n: s.with5mCandles,
              tone: "text-zinc-300 border-white/10 bg-white/[0.03]",
            },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() =>
                setLevel(
                  c.label === "Complete"
                    ? "complete"
                    : c.label === "Partial"
                      ? "partial"
                      : c.label === "Missing"
                        ? "missing"
                        : level,
                )
              }
              className={`rounded-lg border px-3 py-2 text-start ${c.tone}`}
            >
              <p className="text-[10px] uppercase tracking-wide opacity-80">
                {c.fa} · {c.label}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {c.n}
                <span className="ms-1 text-xs font-normal opacity-60">
                  / {s.total}
                </span>
              </p>
            </button>
          ))}
        </div>
      ) : null}

      {s ? (
        <p className="text-[11px] text-zinc-500" dir="ltr">
          ticker {s.withTicker} · volume&gt;0 {s.withVolume} · 1h candles{" "}
          {s.with1hCandles} · candle rows {s.totalCandleRows} · intervals [
          {s.intervals.join(", ") || "none"}]
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {ASSET_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onAssetClass(tab.id)}
            className={`rounded-full px-2.5 py-1 text-[11px] ${
              assetClass === tab.id
                ? "bg-white/10 text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {tab.labelFa}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-white/10" />
        {(
          [
            ["ALL", "همه"],
            ["complete", "تکمیل"],
            ["partial", "ناقص"],
            ["missing", "خالی"],
          ] as const
        ).map(([id, fa]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLevel(id)}
            className={`rounded-full px-2.5 py-1 text-[11px] ${
              level === id
                ? "bg-white/10 text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {fa}
          </button>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجوی نماد…"
          className="ms-auto min-w-[10rem] rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-zinc-200 outline-none placeholder:text-zinc-600"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
        <table className="min-w-full text-start text-xs" dir="ltr">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Symbol</th>
              <th className="px-3 py-2 font-medium">Class</th>
              <th className="px-3 py-2 font-medium">Last</th>
              <th className="px-3 py-2 font-medium">Vol 24h</th>
              <th className="px-3 py-2 font-medium">Spark</th>
              <th className="px-3 py-2 font-medium">1h bars</th>
              <th className="px-3 py-2 font-medium">5m bars</th>
              <th className="px-3 py-2 font-medium">1h vol Σ</th>
              <th className="px-3 py-2 font-medium">Coverage</th>
              <th className="px-3 py-2 font-medium">Gaps</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr
                key={r.symbol}
                className="border-t border-white/[0.04] hover:bg-white/[0.02]"
              >
                <td className="px-3 py-2">
                  <HealthPill level={r.level} />
                </td>
                <td className="px-3 py-2">
                  <div className="font-mono text-[11px] text-zinc-100">
                    {r.symbol}
                  </div>
                  <div className="text-[10px] text-zinc-500">{r.underlying}</div>
                </td>
                <td className="px-3 py-2 text-zinc-400">{r.assetClass}</td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-200">
                  {formatPrice(r.ticker.last)}
                </td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-300">
                  {formatVol(r.ticker.volumeQuote)}
                </td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-300">
                  {r.ticker.sparklineLen}
                </td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-300">
                  {r.candles.bars1h}
                </td>
                <td
                  className={`px-3 py-2 font-mono tabular-nums ${
                    r.candles.bars5m > 0 ? "text-emerald-300" : "text-zinc-600"
                  }`}
                >
                  {r.candles.bars5m}
                </td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-300">
                  {formatVol(r.candles.volume1hSum)}
                </td>
                <td className="px-3 py-2 font-mono tabular-nums text-zinc-400">
                  {r.candles.coverageHours1h != null
                    ? `${r.candles.coverageHours1h}h`
                    : "—"}
                </td>
                <td className="max-w-[14rem] px-3 py-2 text-[10px] text-zinc-500">
                  {r.missing.length ? r.missing.join(", ") : "—"}
                </td>
              </tr>
            ))}
            {!pending && pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-3 py-8 text-center text-zinc-500"
                >
                  موردی نیست
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[11px] text-zinc-500">
        <span>
          {rows.length} نماد · صفحه {safePage}/{totalPages}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-white/10 px-2 py-1 disabled:opacity-40"
          >
            قبلی
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-white/10 px-2 py-1 disabled:opacity-40"
          >
            بعدی
          </button>
        </div>
      </div>
    </section>
  );
}

export function ToobitFuturesMarketsClient() {
  const [pending, start] = useTransition();
  const [healthPending, startHealth] = useTransition();
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [data, setData] = useState<FuturesMarketsPayload | null>(null);
  const [health, setHealth] = useState<ChartHealthPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [view, setView] = useState<"markets" | "chartDb">("chartDb");
  const [q, setQ] = useState("");
  const [assetClass, setAssetClass] = useState<AssetClassId>("ALL");
  const [healthAssetClass, setHealthAssetClass] =
    useState<AssetClassId>("ALL");
  const [forexTier, setForexTier] = useState<ForexTierId>("ALL");
  const [cryptoSector, setCryptoSector] = useState<CryptoSectorId>("ALL");
  const [status, setStatus] = useState<"ALL" | "TRADING" | "OTHER">("TRADING");
  const [category, setCategory] = useState<string>("ALL");
  const [visibility, setVisibility] = useState<"ALL" | "VISIBLE" | "HIDDEN">(
    "ALL",
  );
  const [match, setMatch] = useState<"ALL" | MatchStatus>("ALL");
  const [venue, setVenueFilter] = useState<
    "ALL" | "toobit" | "bingx" | "mexc" | "auto"
  >("ALL");
  const [quote, setQuote] = useState<"ALL" | string>("ALL");
  const [hasIcon, setHasIcon] = useState<"ALL" | "yes" | "no">("ALL");
  const [sortBy, setSortBy] = useState<
    "name" | "absDiff" | "diffPct" | "toobit" | "bingx" | "mexc"
  >("name");
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] =
    useState<(typeof PAGE_SIZES)[number]>(50);

  function load() {
    start(async () => {
      setErr(null);
      const res = await fetchToobitFuturesMarkets();
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setData(res.data);
    });
  }

  function loadHealth() {
    startHealth(async () => {
      setErr(null);
      const res = await fetchFuturesChartHealth({
        assetClass: healthAssetClass === "ALL" ? undefined : healthAssetClass,
        status: "TRADING",
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setHealth(res.data);
    });
  }

  useEffect(() => {
    load();
    loadHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [healthAssetClass]);

  const quotes = useMemo(() => {
    const set = new Set<string>();
    for (const c of data?.contracts ?? []) {
      if (c.quoteAsset) set.add(c.quoteAsset);
    }
    return ["ALL", ...[...set].sort()];
  }, [data]);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const filtered = (data?.contracts ?? []).filter((c) => {
      if (assetClass !== "ALL" && c.assetClass !== assetClass) return false;
      if (
        assetClass === "forex" &&
        forexTier !== "ALL" &&
        c.forexTier !== forexTier
      ) {
        return false;
      }
      if (
        assetClass === "crypto" &&
        cryptoSector !== "ALL" &&
        c.cryptoSector !== cryptoSector
      ) {
        return false;
      }
      if (status === "TRADING" && c.status !== "TRADING") return false;
      if (status === "OTHER" && c.status === "TRADING") return false;
      if (category !== "ALL" && !c.categories.includes(category)) return false;
      const listed = c.visible !== false;
      if (visibility === "VISIBLE" && !listed) return false;
      if (visibility === "HIDDEN" && listed) return false;
      if (match !== "ALL" && c.matchStatus !== match) return false;
      if (quote !== "ALL" && c.quoteAsset !== quote) return false;
      if (venue === "toobit" && !c.toobitSymbol) return false;
      if (venue === "bingx" && !c.bingxSymbol) return false;
      if (venue === "mexc" && !c.mexcSymbol) return false;
      if (venue === "auto" && (c.preferredVenue ?? "auto") !== "auto") {
        return false;
      }
      if (hasIcon === "yes" && !c.iconUrl) return false;
      if (hasIcon === "no" && c.iconUrl) return false;
      if (!needle) return true;
      const name = (
        c.normalizedName ??
        c.displayName ??
        ""
      ).toUpperCase();
      return (
        c.symbol.includes(needle) ||
        c.underlying.toUpperCase().includes(needle) ||
        (c.normalizedSymbol ?? "").toUpperCase().includes(needle) ||
        (c.canonicalKey ?? "").toUpperCase().includes(needle) ||
        (c.toobitSymbol ?? "").includes(needle) ||
        (c.bingxSymbol ?? "").includes(needle) ||
        (c.mexcSymbol ?? "").includes(needle) ||
        name.includes(needle)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "absDiff") {
        return Math.abs(b.priceDiff ?? -1) - Math.abs(a.priceDiff ?? -1);
      }
      if (sortBy === "diffPct") {
        return Math.abs(b.priceDiffPct ?? -1) - Math.abs(a.priceDiffPct ?? -1);
      }
      if (sortBy === "toobit") {
        return (b.toobitPrice ?? -1) - (a.toobitPrice ?? -1);
      }
      if (sortBy === "bingx") {
        return (b.bingxPrice ?? -1) - (a.bingxPrice ?? -1);
      }
      if (sortBy === "mexc") {
        return (b.mexcPrice ?? -1) - (a.mexcPrice ?? -1);
      }
      return (a.normalizedSymbol ?? a.underlying).localeCompare(
        b.normalizedSymbol ?? b.underlying,
      );
    });
    return sorted;
  }, [
    data,
    q,
    assetClass,
    forexTier,
    cryptoSector,
    status,
    category,
    visibility,
    match,
    quote,
    venue,
    hasIcon,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [
    q,
    assetClass,
    forexTier,
    cryptoSector,
    status,
    category,
    visibility,
    match,
    quote,
    venue,
    hasIcon,
    pageSize,
    sortBy,
  ]);

  function resetFilters() {
    setQ("");
    setAssetClass("ALL");
    setForexTier("ALL");
    setCryptoSector("ALL");
    setStatus("TRADING");
    setCategory("ALL");
    setVisibility("ALL");
    setMatch("ALL");
    setVenueFilter("ALL");
    setQuote("ALL");
    setHasIcon("ALL");
    setSortBy("name");
    setPage(1);
  }

  async function syncNow() {
    setSyncing(true);
    setErr(null);
    setMsg(null);
    const res = await syncBrokerMarkets();
    setSyncing(false);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setMsg(
      `Synced spot ${res.data.spot} · futures ${res.data.futures} · matched ${res.data.matched} · toobit-only ${res.data.toobitOnly} · bingx-only ${res.data.bingxOnly} · mexc-only ${res.data.mexcOnly}`,
    );
    load();
  }

  async function setVenue(row: FuturesMarketRow, preferredVenue: Venue) {
    const key = row.canonicalKey;
    if (!key) return;
    setBusy(`venue:${key}`);
    setErr(null);
    setMsg(null);
    const res = await updateFuturesMarket(key, { preferredVenue });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    const reload = res.data?.quoteReload;
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        contracts: prev.contracts.map((c) =>
          c.canonicalKey === key
            ? {
                ...c,
                ...res.data,
                preferredVenue:
                  (res.data?.preferredVenue as typeof preferredVenue) ??
                  preferredVenue,
                // Trust server-resolved executionVenue (env default may ≠ toobit-first)
                executionVenue:
                  (res.data?.executionVenue as typeof c.executionVenue) ??
                  c.executionVenue,
              }
            : c,
        ),
      };
    });
    if (reload?.status === "ok") {
      setMsg(
        `دیتای ${row.underlying} از ${reload.venue} لود شد · ${reload.bars1h}×1h · last=${reload.last ?? "—"}`,
      );
      loadHealth();
    } else if (reload?.status === "error") {
      setErr(`لود دیتا از ونیو جدید شکست: ${reload.error ?? "unknown"}`);
    } else if (reload?.status === "skipped") {
      setMsg(`ونیو عوض شد (${reload.error ?? "بدون ری‌لود"})`);
    } else {
      setMsg(`ونیو → ${preferredVenue}`);
    }
  }

  async function reloadRowQuotes(row: FuturesMarketRow) {
    const key = row.canonicalKey;
    if (!key) return;
    setBusy(`reload:${key}`);
    setErr(null);
    setMsg(null);
    const res = await reloadFuturesQuotes(key);
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    if (res.data.status === "ok") {
      setMsg(
        `ری‌لود ${row.underlying}: ${res.data.venue} · ${res.data.bars1h}×1h`,
      );
      loadHealth();
    } else {
      setErr(res.data.error ?? `ری‌لود ${res.data.status}`);
    }
  }

  async function toggleVisible(row: FuturesMarketRow) {
    const key = row.canonicalKey;
    if (!key) return;
    const next = row.visible === false;
    setBusy(key);
    const res = await updateFuturesMarket(key, { visible: next });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        contracts: prev.contracts.map((c) =>
          c.canonicalKey === key ? { ...c, visible: next } : c,
        ),
      };
    });
  }

  async function runEnrich() {
    setBusy("enrich");
    setMsg(null);
    setErr(null);
    const res = await enrichFuturesIcons({ limit: 80, useAi: true });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    const d = res.data as {
      updated?: number;
      scanned?: number;
      processed?: number;
      brokerUpdated?: number;
      aiUsed?: number;
      skipped?: number;
      failed?: number;
      remaining?: number;
      model?: string | null;
      note?: string;
    };
    setMsg(
      `Icons: ${d?.updated ?? 0} saved` +
        ` · scanned ${d?.scanned ?? 0}` +
        (d?.skipped ? ` · kept ${d.skipped}` : "") +
        (d?.remaining ? ` · left ~${d.remaining}` : "") +
        (d?.failed ? ` · AI miss ${d.failed}` : "") +
        (d?.note ? ` — ${d.note}` : "") +
        " — دوباره بزن تا باقی‌مانده پر شود",
    );
    load();
  }

  async function runAi() {
    setBusy("ai");
    setMsg(null);
    setErr(null);
    const res = await enrichFuturesIcons({ limit: 80, useAi: true });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    const d = res.data as {
      updated?: number;
      brokerUpdated?: number;
      remaining?: number;
      model?: string | null;
    };
    setMsg(
      `AI icons: saved ${d?.updated ?? 0}` +
        (d?.brokerUpdated != null ? ` · list ${d.brokerUpdated}` : "") +
        (d?.remaining ? ` · remaining ~${d.remaining}` : "") +
        (d?.model ? ` · ${d.model}` : "") +
        " — دوباره بزن تا باقی‌مانده پر شود",
    );
    load();
  }

  async function runTaxonomyRebuild() {
    setBusy("taxonomy");
    setMsg(null);
    setErr(null);
    const res = await rebuildMarketTaxonomy();
    setBusy(null);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    const d = res.data as {
      brokerUpdated?: number;
      catalogUpdated?: number;
      cryptoSectors?: Record<string, number>;
      quoteMarkets?: Record<string, number>;
    };
    const sectorBits = d?.cryptoSectors
      ? Object.entries(d.cryptoSectors)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([k, v]) => `${k}:${v}`)
          .join(" ")
      : "";
    setMsg(
      `Taxonomy: broker ${d?.brokerUpdated ?? 0} · catalog ${d?.catalogUpdated ?? 0}` +
        (sectorBits ? ` · ${sectorBits}` : ""),
    );
    load();
  }

  const from = rows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, rows.length);

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 sm:px-6" dir="rtl">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            فیوچرز · Toobit + BingX + MEXC
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            فیلتر پیشرفته برای فارکس، فلزات، ارز دیجیتال و … — با صفحه‌بندی.
          </p>
          {data?.summary && (
            <p className="mt-2 text-xs text-zinc-500">
              Matched {data.summary.matched} · Toobit-only{" "}
              {data.summary.toobitOnly} · BingX-only {data.summary.bingxOnly} ·
              MEXC-only {data.summary.mexcOnly ?? 0}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setView("chartDb")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                view === "chartDb"
                  ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/30"
                  : "border border-white/[.12] text-zinc-400 hover:bg-white/[.04]"
              }`}
            >
              سلامت چارت / DB
            </button>
            <button
              type="button"
              onClick={() => setView("markets")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                view === "markets"
                  ? "bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/30"
                  : "border border-white/[.12] text-zinc-400 hover:bg-white/[.04]"
              }`}
            >
              لیست بازارها / ونیوها
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2" dir="ltr">
          <button
            type="button"
            onClick={() => void runTaxonomyRebuild()}
            disabled={busy === "taxonomy"}
            className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-400/20 disabled:opacity-50"
          >
            {busy === "taxonomy" ? "Taxonomy…" : "Rebuild taxonomy"}
          </button>
          <button
            type="button"
            onClick={() => void runEnrich()}
            disabled={busy === "enrich"}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
          >
            {busy === "enrich" ? "Icons…" : "Enrich logos (download)"}
          </button>
          <button
            type="button"
            onClick={() => void runAi()}
            disabled={busy === "ai"}
            className="rounded-lg border border-violet-400/30 bg-violet-400/10 px-3 py-1.5 text-xs text-violet-100 hover:bg-violet-400/20 disabled:opacity-50"
          >
            {busy === "ai" ? "AI…" : "AI icons (DeepSeek)"}
          </button>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={syncing || pending}
            className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
          >
            {syncing ? "Syncing…" : "Sync"}
          </button>
          <button
            type="button"
            onClick={() => {
              load();
              loadHealth();
            }}
            disabled={pending || healthPending}
            className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
          >
            {pending || healthPending ? "…" : "Refresh"}
          </button>
        </div>
      </header>

      {err ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          {err}
        </p>
      ) : null}
      {msg ? (
        <p className="mb-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
          {msg}
        </p>
      ) : null}

      {view === "chartDb" ? (
        <ChartHealthPanel
          health={health}
          pending={healthPending}
          onRefresh={loadHealth}
          assetClass={healthAssetClass}
          onAssetClass={setHealthAssetClass}
        />
      ) : null}

      {view === "markets" ? (
      <>
      {/* Asset class chips */}
      <div className="mb-4 flex flex-wrap gap-2">
        {ASSET_TABS.map((tab) => {
          const n =
            tab.id === "ALL"
              ? data?.count ?? 0
              : data?.assetClasses?.[tab.id] ?? 0;
          const active = assetClass === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setAssetClass(tab.id);
                if (tab.id !== "forex") setForexTier("ALL");
                if (tab.id !== "crypto") setCryptoSector("ALL");
              }}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                active
                  ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/40"
                  : "bg-white/[.04] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span className="block">{tab.labelFa}</span>
              <span className="mt-0.5 block text-[10px] opacity-60">
                {tab.label} · {n}
              </span>
            </button>
          );
        })}
      </div>

      {assetClass === "forex" && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-violet-400/20 bg-violet-400/[0.06] px-3 py-2.5">
          <span className="text-[11px] font-medium text-violet-200/80">
            دسته فارکس
          </span>
          {FOREX_TIER_TABS.map((tab) => {
            const n =
              tab.id === "ALL"
                ? data?.assetClasses?.forex ?? 0
                : data?.forexTiers?.[tab.id] ?? 0;
            const active = forexTier === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setForexTier(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-violet-400/25 text-violet-100 ring-1 ring-violet-300/40"
                    : "bg-white/[.04] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.labelFa}
                <span className="ms-1 opacity-60">· {n}</span>
              </button>
            );
          })}
        </div>
      )}

      {assetClass === "crypto" && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-3 py-2.5">
          <span className="text-[11px] font-medium text-sky-200/80">
            دسته کریپتو
          </span>
          {CRYPTO_SECTOR_TABS.map((tab) => {
            const n =
              tab.id === "ALL"
                ? data?.assetClasses?.crypto ?? 0
                : data?.cryptoSectors?.[tab.id] ?? 0;
            if (tab.id !== "ALL" && n === 0) return null;
            const active = cryptoSector === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCryptoSector(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-sky-400/25 text-sky-100 ring-1 ring-sky-300/40"
                    : "bg-white/[.04] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.labelFa}
                <span className="ms-1 opacity-60">· {n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Advanced filters */}
      <div className="mb-4 rounded-xl border border-white/[.08] bg-white/[.02] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="text-sm font-medium text-zinc-200"
          >
            فیلترهای پیشرفته {advancedOpen ? "▾" : "◂"}
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs text-zinc-500 hover:text-zinc-300"
          >
            پاک کردن فیلترها
          </button>
        </div>

        <div className="mb-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو: نماد، Toobit، BingX، MEXC…"
            className="w-full rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
          />
        </div>

        {advancedOpen && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              وضعیت معامله
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                <option value="TRADING">TRADING</option>
                <option value="OTHER">غیر فعال</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              تطبیق صرافی
              <select
                value={match}
                onChange={(e) => setMatch(e.target.value as typeof match)}
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                <option value="matched">۲+ صرافی (matched)</option>
                <option value="toobit_only">فقط Toobit</option>
                <option value="bingx_only">فقط BingX</option>
                <option value="mexc_only">فقط MEXC</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              لیستینگ عمومی
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as typeof visibility)
                }
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                <option value="VISIBLE">نمایش‌داده‌شده</option>
                <option value="HIDDEN">مخفی</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              Quote
              <select
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                {quotes.map((x) => (
                  <option key={x} value={x}>
                    {x === "ALL" ? "همه" : x}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              حضور روی صرافی
              <select
                value={venue}
                onChange={(e) =>
                  setVenueFilter(e.target.value as typeof venue)
                }
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                <option value="toobit">دارد روی Toobit</option>
                <option value="bingx">دارد روی BingX</option>
                <option value="mexc">دارد روی MEXC</option>
                <option value="auto">Venue = Auto</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              لوگو
              <select
                value={hasIcon}
                onChange={(e) => setHasIcon(e.target.value as typeof hasIcon)}
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                <option value="yes">دارای لوگو</option>
                <option value="no">بدون لوگو</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              دسته‌بندی صرافی
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="ALL">همه</option>
                {(data?.categories ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              مرتب‌سازی
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as typeof sortBy)
                }
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="name">نام نرمال</option>
                <option value="absDiff">بیشترین اختلاف قیمت</option>
                <option value="diffPct">بیشترین اختلاف %</option>
                <option value="toobit">قیمت Toobit</option>
                <option value="bingx">قیمت BingX</option>
                <option value="mexc">قیمت MEXC</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-zinc-500">
              تعداد در صفحه
              <select
                value={pageSize}
                onChange={(e) =>
                  setPageSize(Number(e.target.value) as typeof pageSize)
                }
                className="rounded-lg border border-white/[.12] bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Pagination top */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
        <p>
          نمایش {from}–{to} از {rows.length}
          {data ? ` (کل کاتالوگ ${data.count})` : ""}
        </p>
        <div className="flex items-center gap-2" dir="ltr">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage(1)}
            className="rounded border border-white/[.12] px-2 py-1 disabled:opacity-40"
          >
            «
          </button>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-white/[.12] px-2 py-1 disabled:opacity-40"
          >
            ‹ Prev
          </button>
          <span className="min-w-[5rem] text-center text-zinc-300">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-white/[.12] px-2 py-1 disabled:opacity-40"
          >
            Next ›
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage(totalPages)}
            className="rounded border border-white/[.12] px-2 py-1 disabled:opacity-40"
          >
            »
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <div className="max-h-[70vh] overflow-y-auto overflow-x-hidden">
          <table className="w-full table-fixed text-left text-sm" dir="ltr">
            <colgroup>
              <col className="w-[22%]" />
              <col className="w-[10%]" />
              <col className="w-[14%]" />
              <col className="w-[9%]" />
              <col className="w-[8%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-[#121212] text-[10px] uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-white/[.08]">
                <th className="px-3 py-2.5 font-medium">Market</th>
                <th className="px-2 py-2.5 font-medium">Class</th>
                <th className="px-2 py-2.5 font-medium" title="T=Toobit B=BingX M=MEXC">
                  Prices
                </th>
                <th className="px-2 py-2.5 font-medium">Δ</th>
                <th className="px-2 py-2.5 font-medium">Match</th>
                <th className="px-2 py-2.5 font-medium" title="Exchange symbols">
                  Venues
                </th>
                <th className="px-2 py-2.5 font-medium">Exec / List</th>
                <th className="px-2 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    {pending ? "Loading…" : "No contracts match filters"}
                  </td>
                </tr>
              ) : (
                pageRows.map((c) => {
                  const label =
                    c.normalizedName ||
                    c.displayName ||
                    c.underlying ||
                    c.symbol;
                  const key = c.canonicalKey ?? c.symbol;
                  const href = `/adminpanel/toobit-futures/${encodeURIComponent(key)}`;
                  const listed = c.visible !== false;
                  return (
                    <tr
                      key={key}
                      className={`border-t border-white/[.05] text-zinc-200 transition hover:bg-white/[.03] ${
                        listed ? "" : "opacity-60"
                      }`}
                    >
                      <td className="px-3 py-2 align-middle">
                        <Link
                          href={href}
                          className="flex min-w-0 items-center gap-2.5"
                        >
                          <AssetIcon
                            url={c.iconUrl}
                            label={c.underlying || c.symbol}
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-mono text-xs font-medium text-zinc-50">
                              {c.normalizedSymbol ??
                                `${c.underlying}/${c.quoteAsset}`}
                            </span>
                            <span className="block truncate text-[11px] text-zinc-500">
                              {label}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <ClassPill
                          assetClass={c.assetClass}
                          forexTier={c.forexTier}
                          cryptoSector={c.cryptoSector}
                        />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <PriceStack
                          toobit={c.toobitPrice}
                          bingx={c.bingxPrice}
                          mexc={c.mexcPrice}
                        />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <DiffCell diff={c.priceDiff} pct={c.priceDiffPct} />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <MatchPill status={c.matchStatus} />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <VenueStack
                          toobit={c.toobitSymbol}
                          bingx={c.bingxSymbol}
                          mexc={c.mexcSymbol}
                        />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <div className="flex flex-col gap-1.5">
                          <select
                            value={c.preferredVenue ?? "auto"}
                            disabled={
                              busy === key ||
                              busy === `venue:${key}` ||
                              busy === `reload:${key}`
                            }
                            onChange={(e) =>
                              void setVenue(c, e.target.value as Venue)
                            }
                            className="max-w-full rounded border border-white/[.12] bg-black/40 px-1.5 py-1 text-[10px] text-zinc-100 disabled:opacity-50"
                            title={`Execution: ${c.executionVenue ?? "—"}`}
                          >
                            <option value="auto">
                              Auto→{c.executionVenue ?? "—"}
                            </option>
                            <option
                              value="toobit"
                              disabled={!c.toobitSymbol}
                            >
                              Toobit
                            </option>
                            <option value="bingx" disabled={!c.bingxSymbol}>
                              BingX
                            </option>
                            <option value="mexc" disabled={!c.mexcSymbol}>
                              MEXC
                            </option>
                          </select>
                          {(busy === `venue:${key}` ||
                            busy === `reload:${key}`) && (
                            <span className="text-[10px] text-amber-300">
                              در حال لود دیتای ونیو…
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={
                              busy === `venue:${key}` ||
                              busy === `reload:${key}`
                            }
                            onClick={() => void reloadRowQuotes(c)}
                            className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-white/[0.04] disabled:opacity-40"
                            title="Reload candle/ticker cache from execution venue"
                          >
                            Reload DB
                          </button>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={busy === key}
                              onClick={() => void toggleVisible(c)}
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold disabled:opacity-50 ${
                                listed
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {listed ? "On" : "Off"}
                            </button>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                c.status === "TRADING"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-zinc-500/20 text-zinc-400"
                              }`}
                            >
                              {c.status === "TRADING" ? "Live" : c.status || "—"}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2 text-end align-middle">
                        <Link
                          href={href}
                          className="inline-flex rounded-lg border border-white/[.12] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/[.05]"
                        >
                          Edit
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination bottom */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2" dir="ltr">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 disabled:opacity-40"
        >
          Previous
        </button>
        {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
          let n: number;
          if (totalPages <= 7) n = i + 1;
          else if (safePage <= 4) n = i + 1;
          else if (safePage >= totalPages - 3) n = totalPages - 6 + i;
          else n = safePage - 3 + i;
          return (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              className={`min-w-[2rem] rounded-lg px-2 py-1.5 text-xs ${
                n === safePage
                  ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/40"
                  : "border border-white/[.12] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {n}
            </button>
          );
        })}
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 disabled:opacity-40"
        >
          Next
        </button>
      </div>
      </>
      ) : null}
    </main>
  );
}
