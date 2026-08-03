"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { api } from "@/lib/api-client";
import CopyAllocateModal from "@/components/CopyAllocateModal";

type Profile = {
  requestId: number;
  accountId: number;
  userId: number;
  name: string;
  balance: number;
  currency: string;
  fundedAt: string;
  roiPct: number;
  cumulativeProfit: number;
  totalTrades: number;
  winRate: number;
  sharpe: number;
  aum: number;
  currentCopiers: number;
  maxCopiers: number;
  followersPnl: number;
  profitLossRatio: number;
  avgWin: number;
  avgLoss: number;
  avgHoldHours: number;
  maxHoldHours: number;
  tradingDays: number;
  mdd: number;
  symbols: Array<{
    symbol: string;
    count: number;
    pnl: number;
    proportion: number;
  }>;
  equityCurve: Array<{ t: string; profit: number; roiPct: number }>;
  recentTrades: Array<{
    id: number;
    symbol: string;
    side: string;
    quantity: number;
    entryPrice: number;
    closePrice: number | null;
    realizedPnl: number | null;
    leverage: number;
    closedAt: string;
  }>;
  openTrades: Array<{
    id: number;
    symbol: string;
    side: string;
    quantity: number;
    entryPrice: number;
    leverage: number;
    openedAt: string;
  }>;
};

type Tab = "trading" | "trades" | "transfer" | "operation" | "follower";
type Range = "7" | "30" | "90" | "180" | "365" | "all";

function fmtNum(n: number, digits = 2) {
  return n.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function holdLabel(hours: number, lang: Parameters<typeof t>[0]) {
  if (hours >= 24) {
    const d = Math.floor(hours / 24);
    const h = Math.round(hours % 24);
    return `${d}${t(lang, "copy.days")} ${h}${t(lang, "copy.hours").charAt(0)}`;
  }
  return `${hours.toFixed(1)} ${t(lang, "copy.hours")}`;
}

function RoiLineChart({
  points,
}: {
  points: Array<{ roiPct: number }>;
}) {
  const w = 640;
  const h = 220;
  const pad = 16;
  if (points.length < 2) {
    return (
      <div className="grid h-[220px] place-items-center text-[13px] text-zinc-500">
        —
      </div>
    );
  }
  const vals = points.map((p) => p.roiPct);
  const min = Math.min(0, ...vals);
  const max = Math.max(...vals, 1);
  const span = max - min || 1;
  const coords = points.map((p, i) => {
    const x = pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (p.roiPct - min) / span) * (h - pad * 2);
    return `${x},${y}`;
  });
  const area = `M ${coords[0]} L ${coords.join(" L ")} L ${pad + (w - pad * 2)},${h - pad} L ${pad},${h - pad} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[220px] w-full">
      <defs>
        <linearGradient id="roiFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#04ac79" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#04ac79" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#roiFill)" />
      <polyline
        fill="none"
        stroke="#04ac79"
        strokeWidth="2.5"
        points={coords.join(" ")}
      />
    </svg>
  );
}

function Donut({
  slices,
}: {
  slices: Array<{ proportion: number; symbol: string }>;
}) {
  const colors = ["#04ac79", "#3b82f6", "#f59e0b", "#a855f7", "#ec4899", "#64748b"];
  const size = 140;
  const r = 48;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const top = slices.slice(0, 5);
  const sum = top.reduce((a, s) => a + s.proportion, 0) || 1;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle
        cx={70}
        cy={70}
        r={r}
        fill="none"
        stroke="#27272a"
        strokeWidth="16"
      />
      {top.map((s, i) => {
        const pct = s.proportion / sum;
        const dash = pct * c;
        const el = (
          <circle
            key={s.symbol}
            cx={70}
            cy={70}
            r={r}
            fill="none"
            stroke={colors[i % colors.length]}
            strokeWidth="16"
            strokeDasharray={`${dash} ${c - dash}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 70 70)"
          />
        );
        offset += dash;
        return el;
      })}
      <text
        x="70"
        y="66"
        textAnchor="middle"
        className="fill-zinc-400"
        fontSize="10"
      >
        Assets
      </text>
      <text
        x="70"
        y="84"
        textAnchor="middle"
        className="fill-white"
        fontSize="14"
        fontWeight="600"
      >
        {top.length}
      </text>
    </svg>
  );
}

function Radar({
  values,
}: {
  values: Array<{ label: string; value: number; max: number }>;
}) {
  const size = 200;
  const cx = 100;
  const cy = 100;
  const r = 70;
  const n = values.length;
  const pts = values.map((v, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const ratio = Math.min(1, Math.max(0, v.value / (v.max || 1)));
    return {
      x: cx + Math.cos(ang) * r * ratio,
      y: cy + Math.sin(ang) * r * ratio,
      lx: cx + Math.cos(ang) * (r + 18),
      ly: cy + Math.sin(ang) * (r + 18),
      label: v.label,
    };
  });
  const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
  const grid = [0.33, 0.66, 1].map((scale) =>
    values
      .map((_, i) => {
        const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        return `${cx + Math.cos(ang) * r * scale},${cy + Math.sin(ang) * r * scale}`;
      })
      .join(" "),
  );
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {grid.map((g) => (
        <polygon
          key={g}
          points={g}
          fill="none"
          stroke="#3f3f46"
          strokeWidth="1"
        />
      ))}
      {pts.map((p, i) => (
        <line
          key={i}
          x1={cx}
          y1={cy}
          x2={p.lx - (p.lx - cx) * 0.15}
          y2={p.ly - (p.ly - cy) * 0.15}
          stroke="#3f3f46"
        />
      ))}
      <polygon
        points={poly}
        fill="rgba(4,172,121,0.25)"
        stroke="#04ac79"
        strokeWidth="2"
      />
      {pts.map((p) => (
        <text
          key={p.label}
          x={p.lx}
          y={p.ly}
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-zinc-400"
          fontSize="9"
        >
          {p.label}
        </text>
      ))}
    </svg>
  );
}

export default function TraderProfileClient({
  accountId,
}: {
  accountId: number;
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState<Tab>("trading");
  const [range, setRange] = useState<Range>("7");
  const [pairQ, setPairQ] = useState("");
  const [allocOpen, setAllocOpen] = useState(false);
  const [curveMode, setCurveMode] = useState<"lead" | "follower">("lead");

  useEffect(() => {
    let alive = true;
    void api
      .get<Profile>(`/copy-trade/leaders/${accountId}`)
      .then((res) => {
        if (!alive) return;
        setProfile(res.data);
        setErr(false);
      })
      .catch(() => {
        if (!alive) return;
        setErr(true);
        setProfile(null);
      });
    return () => {
      alive = false;
    };
  }, [accountId]);

  const filteredCurve = useMemo(() => {
    if (!profile) return [];
    const pts = profile.equityCurve ?? [];
    if (range === "all" || pts.length === 0) return pts;
    const days = Number(range);
    const cut = Date.now() - days * 86_400_000;
    const sliced = pts.filter((p) => new Date(p.t).getTime() >= cut);
    return sliced.length >= 2 ? sliced : pts;
  }, [profile, range]);

  const pairs = useMemo(() => {
    const list = profile?.symbols ?? [];
    const q = pairQ.trim().toUpperCase();
    if (!q) return list;
    return list.filter((s) => s.symbol.includes(q));
  }, [profile, pairQ]);

  const tabs: { id: Tab; key: string }[] = [
    { id: "trading", key: "copy.tabTrading" },
    { id: "trades", key: "copy.tabTrades" },
    { id: "transfer", key: "copy.tabTransfer" },
    { id: "operation", key: "copy.tabOperation" },
    { id: "follower", key: "copy.tabFollower" },
  ];

  const ranges: { id: Range; key: string }[] = [
    { id: "7", key: "copy.range7" },
    { id: "30", key: "copy.range30" },
    { id: "90", key: "copy.range90" },
    { id: "180", key: "copy.range180" },
    { id: "365", key: "copy.range365" },
    { id: "all", key: "copy.rangeAll" },
  ];

  if (err) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center" dir={dir}>
        <p className="text-zinc-400">{t(lang, "copy.profileMissing")}</p>
        <Link
          href="/copy-trade"
          className="mt-4 inline-flex text-brand-400 hover:text-brand-300"
        >
          {t(lang, "copy.backBoard")}
        </Link>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-zinc-500" dir={dir}>
        …
      </div>
    );
  }

  const initials = profile.name.slice(0, 2).toUpperCase();
  const radarVals = [
    { label: "ROI", value: Math.abs(profile.roiPct), max: 100 },
    { label: "Win", value: profile.winRate, max: 100 },
    { label: "Days", value: profile.tradingDays, max: 90 },
    { label: "P/L", value: profile.profitLossRatio, max: 10 },
    { label: "MDD", value: Math.max(0, 100 - profile.mdd), max: 100 },
  ];

  const plBar = Math.min(100, (profile.profitLossRatio / 10) * 100);

  return (
    <div className="w-full bg-[#09090b] text-zinc-200" dir={dir}>
      <div className="border-b border-white/[0.06]">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/copy-trade"
              className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-zinc-400 hover:text-white"
            >
              <ArrowLeft size={16} />
            </Link>
            <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-sm font-bold text-white ring-2 ring-amber-400/50">
              {initials}
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">{profile.name}</h1>
              <p className="text-[12px] text-zinc-500">
                {profile.currentCopiers}/{profile.maxCopiers} ·{" "}
                {t(lang, "copy.roi")}{" "}
                <span className="text-brand-400">
                  {profile.roiPct.toFixed(2)}%
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/copy-trade/history"
              className="h-10 rounded-lg border border-white/14 px-3 text-[12px] font-semibold leading-10 text-zinc-300 hover:text-white"
            >
              {t(lang, "copy.historyLink")}
            </Link>
            <button
              type="button"
              onClick={() => setAllocOpen(true)}
              className="h-10 min-w-[7rem] rounded-lg bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] hover:bg-brand-400"
            >
              {t(lang, "copy.copyBtn")}
            </button>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id)}
              className={`shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-medium transition ${
                tab === tb.id
                  ? "border-brand-400 text-white"
                  : "border-transparent text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {t(lang, tb.key)}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
        {tab === "trading" && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              {ranges.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`rounded-md px-2.5 py-1.5 text-[12px] font-medium ${
                    range === r.id
                      ? "bg-white/10 text-white"
                      : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300"
                  }`}
                >
                  {t(lang, r.key)}
                </button>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
              <div className="space-y-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                  <p className="text-[12px] font-semibold text-zinc-400">
                    {t(lang, "copy.tradingData")}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Stat
                      label={t(lang, "copy.roi")}
                      value={`${profile.roiPct.toFixed(2)}%`}
                      tone="up"
                    />
                    <Stat
                      label={t(lang, "copy.cumProfit")}
                      value={`${fmtNum(profile.cumulativeProfit)} ${profile.currency}`}
                      tone={profile.cumulativeProfit >= 0 ? "up" : "down"}
                    />
                    <Stat
                      label={t(lang, "copy.trades")}
                      value={String(profile.totalTrades)}
                    />
                    <Stat
                      label={t(lang, "copy.openPositions")}
                      value={String((profile.openTrades ?? []).length)}
                    />
                    <Stat
                      label={t(lang, "copy.winRate")}
                      value={`${profile.winRate.toFixed(2)}%`}
                      tone="up"
                    />
                    <Stat
                      label={t(lang, "copy.sharpe")}
                      value={profile.sharpe.toFixed(2)}
                    />
                    <Stat
                      label={t(lang, "copy.aum")}
                      value={`${fmtNum(profile.aum, 0)} ${profile.currency}`}
                    />
                    <Stat
                      label={t(lang, "copy.copiers")}
                      value={String(profile.currentCopiers)}
                    />
                    <Stat
                      label={t(lang, "copy.followersPnl")}
                      value={`${fmtNum(profile.followersPnl)} ${profile.currency}`}
                      tone={profile.followersPnl >= 0 ? "up" : "down"}
                    />
                  </div>
                  <div className="mt-4 border-t border-white/[0.06] pt-4">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-zinc-500">
                        {t(lang, "copy.plRatio")}
                      </span>
                      <span className="font-mono text-brand-400">
                        {profile.profitLossRatio.toFixed(2)}:1
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-brand-500"
                        style={{ width: `${plBar}%` }}
                      />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                      <p className="text-zinc-500">
                        {t(lang, "copy.avgEarn")}{" "}
                        <span className="font-mono text-brand-400">
                          {fmtNum(profile.avgWin)}
                        </span>
                      </p>
                      <p className="text-zinc-500">
                        {t(lang, "copy.avgLoss")}{" "}
                        <span className="font-mono text-loss-500">
                          {fmtNum(profile.avgLoss)}
                        </span>
                      </p>
                      <p className="text-zinc-500">
                        {t(lang, "copy.avgHold")}{" "}
                        <span className="text-zinc-300">
                          {holdLabel(profile.avgHoldHours, lang)}
                        </span>
                      </p>
                      <p className="text-zinc-500">
                        {t(lang, "copy.tradingDays")}{" "}
                        <span className="text-zinc-300">
                          {profile.tradingDays} {t(lang, "copy.days")}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                  <p className="text-[12px] font-semibold text-zinc-400">
                    {t(lang, "copy.tradeFutures")}
                  </p>
                  <div className="relative mt-3">
                    <Search
                      size={14}
                      className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
                    />
                    <input
                      value={pairQ}
                      onChange={(e) => setPairQ(e.target.value)}
                      placeholder={t(lang, "copy.searchPairs")}
                      className="h-9 w-full rounded-md border border-white/10 bg-[#09090b] pe-3 ps-8 text-[12px] text-white outline-none placeholder:text-zinc-600 focus:border-brand-500/40"
                    />
                  </div>
                  <div className="mt-3 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                    {pairs.length === 0 ? (
                      <p className="text-[12px] text-zinc-500">—</p>
                    ) : (
                      pairs.map((s) => (
                        <span
                          key={s.symbol}
                          className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[11px] text-zinc-300"
                        >
                          {s.symbol}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-zinc-400">
                      {t(lang, "copy.roiChart")}
                    </p>
                    <div className="flex rounded-lg bg-white/[0.04] p-0.5">
                      <button
                        type="button"
                        onClick={() => setCurveMode("lead")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          curveMode === "lead"
                            ? "bg-white/10 text-white"
                            : "text-zinc-500"
                        }`}
                      >
                        {t(lang, "copy.leadTrader")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurveMode("follower")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          curveMode === "follower"
                            ? "bg-white/10 text-white"
                            : "text-zinc-500"
                        }`}
                      >
                        {t(lang, "copy.followerView")}
                      </button>
                    </div>
                  </div>
                  <RoiLineChart
                    points={
                      curveMode === "follower"
                        ? filteredCurve.map((p) => ({
                            roiPct: Number((p.roiPct * 0.35).toFixed(2)),
                          }))
                        : filteredCurve
                    }
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                    <p className="mb-3 text-[12px] font-semibold text-zinc-400">
                      {t(lang, "copy.tradingTypes")}
                    </p>
                    <div className="flex items-start gap-3">
                      <Donut slices={profile.symbols} />
                      <div className="min-w-0 flex-1 space-y-2">
                        {(profile.symbols ?? []).slice(0, 5).map((s) => (
                          <div
                            key={s.symbol}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate font-mono text-zinc-300">
                              {s.symbol}
                            </span>
                            <span className="shrink-0 tabular-nums text-zinc-500">
                              {s.proportion.toFixed(1)}%
                            </span>
                            <span
                              className={`shrink-0 font-mono tabular-nums ${
                                s.pnl >= 0 ? "text-brand-400" : "text-loss-500"
                              }`}
                            >
                              {s.pnl >= 0 ? "+" : ""}
                              {fmtNum(s.pnl)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                    <p className="mb-3 text-[12px] font-semibold text-zinc-400">
                      {t(lang, "copy.tradeAnalysis")}
                    </p>
                    <div className="flex items-center gap-2">
                      <Radar values={radarVals} />
                      <ul className="space-y-2 text-[11px] text-zinc-400">
                        <li>
                          ROI{" "}
                          <span className="text-brand-400">
                            {profile.roiPct.toFixed(2)}%
                          </span>
                        </li>
                        <li>
                          {t(lang, "copy.winRate")}{" "}
                          <span className="text-white">
                            {profile.winRate.toFixed(2)}%
                          </span>
                        </li>
                        <li>
                          {t(lang, "copy.tradingDays")}{" "}
                          <span className="text-white">{profile.tradingDays}</span>
                        </li>
                        <li>
                          {t(lang, "copy.plRatio")}{" "}
                          <span className="text-white">
                            {profile.profitLossRatio.toFixed(2)}
                          </span>
                        </li>
                        <li>
                          {t(lang, "copy.mdd")}{" "}
                          <span className="text-loss-500">
                            {profile.mdd.toFixed(2)}%
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-4">
                  <p className="text-[12px] font-semibold text-zinc-400">
                    {t(lang, "copy.holdingPeriod")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-6 text-[13px]">
                    <p className="text-zinc-500">
                      {t(lang, "copy.avgHold")}{" "}
                      <span className="text-white">
                        {holdLabel(profile.avgHoldHours, lang)}
                      </span>
                    </p>
                    <p className="text-zinc-500">
                      {t(lang, "copy.maxHold")}{" "}
                      <span className="text-white">
                        {holdLabel(profile.maxHoldHours, lang)}
                      </span>
                    </p>
                  </div>
                  <div className="mt-4 space-y-2">
                    {(profile.symbols ?? []).slice(0, 4).map((s) => {
                      const width = Math.min(90, Math.abs(s.pnl) / 2 + 8);
                      return (
                        <div
                          key={`hold-${s.symbol}`}
                          className="grid grid-cols-[1fr_2fr] items-center gap-3 text-[11px]"
                        >
                          <span className="truncate font-mono text-zinc-500">
                            {s.symbol}
                          </span>
                          <div className="relative h-5 overflow-hidden rounded bg-white/[0.03]">
                            <div
                              className={`absolute top-0 h-full rounded ${
                                s.pnl >= 0 ? "bg-brand-500/70 start-1/2" : "bg-loss-500/70 end-1/2"
                              }`}
                              style={{
                                width: `${width}%`,
                                [s.pnl >= 0 ? "left" : "right"]: "50%",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "trades" && (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
              <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
                <p className="text-[12px] font-semibold text-zinc-300">
                  {t(lang, "copy.openPositions")}
                </p>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {(profile.openTrades ?? []).length}
                </span>
              </div>
              <table className="w-full min-w-[640px] text-start text-[12px]">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Symbol</th>
                    <th className="px-3 py-2 font-medium">Side</th>
                    <th className="px-3 py-2 font-medium">Qty</th>
                    <th className="px-3 py-2 font-medium">Entry</th>
                    <th className="px-3 py-2 font-medium">Lev</th>
                    <th className="px-3 py-2 font-medium">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {(profile.openTrades ?? []).length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-8 text-center text-zinc-500"
                      >
                        —
                      </td>
                    </tr>
                  ) : (
                    profile.openTrades.map((tr) => (
                      <tr
                        key={tr.id}
                        className="border-t border-white/[0.05] text-zinc-300"
                      >
                        <td className="px-3 py-2.5 font-mono">{tr.symbol}</td>
                        <td
                          className={`px-3 py-2.5 uppercase ${
                            tr.side === "long"
                              ? "text-brand-400"
                              : "text-loss-500"
                          }`}
                        >
                          {tr.side}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtNum(tr.quantity, 4)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtNum(tr.entryPrice, 4)}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{tr.leverage}x</td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                          {new Date(tr.openedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
              <div className="border-b border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
                <p className="text-[12px] font-semibold text-zinc-300">
                  {t(lang, "copy.tabTrades")}
                </p>
              </div>
              <table className="w-full min-w-[720px] text-start text-[12px]">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Symbol</th>
                    <th className="px-3 py-2 font-medium">Side</th>
                    <th className="px-3 py-2 font-medium">Qty</th>
                    <th className="px-3 py-2 font-medium">Entry</th>
                    <th className="px-3 py-2 font-medium">Close</th>
                    <th className="px-3 py-2 font-medium">PnL</th>
                    <th className="px-3 py-2 font-medium">Lev</th>
                  </tr>
                </thead>
                <tbody>
                  {(profile.recentTrades ?? []).length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-3 py-8 text-center text-zinc-500"
                      >
                        {t(lang, "copy.noTrades")}
                      </td>
                    </tr>
                  ) : (
                    profile.recentTrades.map((tr) => (
                      <tr
                        key={tr.id}
                        className="border-t border-white/[0.05] text-zinc-300"
                      >
                        <td className="px-3 py-2.5 font-mono">{tr.symbol}</td>
                        <td
                          className={`px-3 py-2.5 uppercase ${
                            tr.side === "long"
                              ? "text-brand-400"
                              : "text-loss-500"
                          }`}
                        >
                          {tr.side}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtNum(tr.quantity, 4)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtNum(tr.entryPrice, 4)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {tr.closePrice != null
                            ? fmtNum(tr.closePrice, 4)
                            : "—"}
                        </td>
                        <td
                          className={`px-3 py-2.5 font-mono tabular-nums ${
                            (tr.realizedPnl ?? 0) >= 0
                              ? "text-brand-400"
                              : "text-loss-500"
                          }`}
                        >
                          {tr.realizedPnl != null
                            ? fmtNum(tr.realizedPnl)
                            : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{tr.leverage}x</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(tab === "transfer" || tab === "operation" || tab === "follower") && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0c0c0e] px-4 py-16 text-center text-[13px] text-zinc-500">
            {t(lang, "copy.comingSoon")}
          </div>
        )}
      </div>

      <CopyAllocateModal
        open={allocOpen}
        onClose={() => setAllocOpen(false)}
        leadAccountId={profile.accountId}
        leadName={profile.name}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "up" | "down";
}) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p
        className={`mt-0.5 font-mono text-[14px] font-semibold tabular-nums ${
          tone === "up"
            ? "text-brand-400"
            : tone === "down"
              ? "text-loss-500"
              : "text-white"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
