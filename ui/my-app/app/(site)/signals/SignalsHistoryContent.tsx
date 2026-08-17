"use client";

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  Fragment,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  fetchSignalAnalytics,
  fetchSignalProfitHistory,
  computeSignalPnlPercentage,
  computeSignalPnlR,
  type AutotradeSignal,
  type SignalAnalytics,
} from "@/lib/signals";
import { useLivePrice } from "@/lib/useLivePrice";
import { setTimeframe } from "@/lib/timeframe-store";

/** Trades table page size — keeps year-range views from locking the UI. */
const PAGE_SIZE = 25;

/**
 * Equity growth in % (no fixed $ account):
 * each trade risks RISK_PCT% of current equity → Δ% = R × RISK_PCT.
 * Index starts at 100; growth% = index − 100 (compounded).
 */
const START_EQUITY = 100;
const RISK_PCT = 1;

const RANGES = [
  { id: "day", label: "Today", short: "1D" },
  { id: "week", label: "7 days", short: "7D" },
  { id: "month", label: "30 days", short: "30D" },
  { id: "year", label: "12 months", short: "1Y" },
  { id: "all", label: "All", short: "All" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

/** P&L as % of equity at that moment: R × risk%. */
function rToEquityPct(r: number, riskPct = RISK_PCT): number {
  return r * riskPct;
}

/** Formal signed %: +12.34% / −1.05% */
function fmtPctSigned(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 5 * 10 ** -(digits + 1)) return `0.${"0".repeat(digits)}%`;
  return `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

function fmtRSigned(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 0.0005) return "0.00R";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}R`;
}

type IllustratedTrade = {
  signalId: number;
  r: number;
  /** Change vs then-current equity (R × risk%). */
  pnlPct: number;
  equityBefore: number;
  equityAfter: number;
  t: number;
};

type IllustratedLedger = {
  byId: Map<number, IllustratedTrade>;
  equityPoints: { t: number; equity: number; growthPct: number; cumR: number }[];
  /** Cumulative growth % from 0 (for charts). */
  growthSeries: number[];
  realizedGrowthPct: number;
  openGrowthPct: number;
  totalGrowthPct: number;
  endingEquity: number;
  cumR: number;
};

/**
 * Walk exited signals in time order with compounded % risk
 * (RISK_PCT% of current equity per trade).
 */
function buildIllustratedLedger(
  signals: AutotradeSignal[],
  openR: number,
  rangeStartMs?: number,
): IllustratedLedger {
  const exited = signals
    .filter((s) => s.status === "EXITED")
    .slice()
    .sort((a, b) => signalEventMs(a) - signalEventMs(b));

  let equity = START_EQUITY;
  const byId = new Map<number, IllustratedTrade>();
  const t0 = rangeStartMs ?? (exited[0] ? signalEventMs(exited[0]) : Date.now());
  const equityPoints: {
    t: number;
    equity: number;
    growthPct: number;
    cumR: number;
  }[] = [{ t: t0, equity, growthPct: 0, cumR: 0 }];
  let cumR = 0;

  for (const s of exited) {
    const r = computeSignalPnlR(s, null);
    if (r == null || !Number.isFinite(r)) continue;
    const pnlPct = rToEquityPct(r);
    const before = equity;
    equity = equity * (1 + pnlPct / 100);
    cumR += r;
    const t = signalEventMs(s);
    byId.set(s.id, {
      signalId: s.id,
      r,
      pnlPct,
      equityBefore: before,
      equityAfter: equity,
      t,
    });
    equityPoints.push({
      t,
      equity: parseFloat(equity.toFixed(6)),
      growthPct: parseFloat((equity - START_EQUITY).toFixed(4)),
      cumR: parseFloat(cumR.toFixed(4)),
    });
  }

  const realizedGrowthPct = equity - START_EQUITY;
  let openGrowthPct = 0;
  if (Number.isFinite(openR) && openR !== 0) {
    const openPct = rToEquityPct(openR);
    const beforeOpen = equity;
    equity = equity * (1 + openPct / 100);
    openGrowthPct = equity - beforeOpen;
    equityPoints.push({
      t: Date.now(),
      equity: parseFloat(equity.toFixed(6)),
      growthPct: parseFloat((equity - START_EQUITY).toFixed(4)),
      cumR: parseFloat((cumR + openR).toFixed(4)),
    });
  }

  return {
    byId,
    equityPoints,
    growthSeries: equityPoints.map((p) => p.growthPct),
    realizedGrowthPct: parseFloat(realizedGrowthPct.toFixed(4)),
    openGrowthPct: parseFloat(openGrowthPct.toFixed(4)),
    totalGrowthPct: parseFloat((equity - START_EQUITY).toFixed(4)),
    endingEquity: parseFloat(equity.toFixed(4)),
    cumR: parseFloat(cumR.toFixed(4)),
  };
}

function startOfLocalDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function startOfLocalMonth(d = new Date()): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), 1);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** ISO start bound for the selected history window (local timezone). */
function rangeFromIso(range: RangeId): string | undefined {
  const now = new Date();
  if (range === "all") return undefined;
  if (range === "day") return startOfLocalDay(now).toISOString();
  if (range === "year") {
    const start = startOfLocalMonth(now);
    start.setMonth(start.getMonth() - 11);
    return start.toISOString();
  }
  const x = startOfLocalDay(now);
  if (range === "week") x.setDate(x.getDate() - 6);
  else x.setDate(x.getDate() - 29);
  return x.toISOString();
}

function rangeTitle(range: RangeId): string {
  return RANGES.find((r) => r.id === range)?.label ?? "All";
}

/** Local calendar day key YYYY-MM-DD */
function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type ChartBand = {
  key: string;
  short: string;
  dateLabel: string;
  startMs: number;
  endMs: number;
  /** Day view: today */
  isToday?: boolean;
  /** Month week view: current partial week */
  isCurrent?: boolean;
  /** Sat/Sun — autotrade market closed */
  isClosed?: boolean;
};

/** JS getDay(): 0=Sun … 6=Sat — matches backend NO_TRADE_WEEKDAYS */
const NO_TRADE_WEEKDAYS = new Set([0, 6]);

/** Last 7 local calendar days (oldest → today). */
function buildWeekDays(now = new Date()): ChartBand[] {
  const today = startOfLocalDay(now);
  const out: ChartBand[] = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date(today);
    start.setDate(start.getDate() - i);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const dow = start.getDay();
    out.push({
      key: dayKey(start),
      short: start.toLocaleDateString(undefined, { weekday: "short" }),
      dateLabel: start.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      startMs: start.getTime(),
      endMs: end.getTime(),
      isToday: i === 0,
      isClosed: NO_TRADE_WEEKDAYS.has(dow),
    });
  }
  return out;
}

/**
 * Last 30 local days split into consecutive 7-day weeks (oldest → newest).
 * Final bucket may be shorter (current week).
 */
function buildMonthWeeks(now = new Date()): ChartBand[] {
  const today = startOfLocalDay(now);
  const rangeStart = new Date(today);
  rangeStart.setDate(rangeStart.getDate() - 29);
  const endExclusive = new Date(today);
  endExclusive.setDate(endExclusive.getDate() + 1);

  const weeks: ChartBand[] = [];
  let cursor = new Date(rangeStart);
  let idx = 1;
  while (cursor.getTime() < endExclusive.getTime()) {
    const start = new Date(cursor);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    if (end.getTime() > endExclusive.getTime()) {
      end.setTime(endExclusive.getTime());
    }
    const lastDay = new Date(end.getTime() - 1);
    const isCurrent =
      today.getTime() >= start.getTime() && today.getTime() < end.getTime();
    weeks.push({
      key: `w${idx}-${dayKey(start)}`,
      short: `W${idx}`,
      dateLabel: `${start.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })}–${lastDay.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })}`,
      startMs: start.getTime(),
      endMs: end.getTime(),
      isCurrent,
      isClosed: false,
    });
    cursor = end;
    idx += 1;
  }
  return weeks;
}

/**
 * Last 12 local calendar months (oldest → current), inclusive of this month.
 */
function buildYearMonths(now = new Date()): ChartBand[] {
  const thisMonth = startOfLocalMonth(now);
  const out: ChartBand[] = [];
  for (let i = 11; i >= 0; i--) {
    const start = new Date(thisMonth);
    start.setMonth(start.getMonth() - i);
    const end = new Date(start);
    end.setMonth(end.getMonth() + 1);
    const isCurrent = i === 0;
    out.push({
      key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`,
      short: start.toLocaleDateString(undefined, { month: "short" }),
      dateLabel: start.toLocaleDateString(undefined, {
        month: "short",
        year: "numeric",
      }),
      startMs: start.getTime(),
      endMs: end.getTime(),
      isCurrent,
      isClosed: false,
    });
  }
  return out;
}

function signalEventMs(s: AutotradeSignal): number {
  const iso =
    s.status === "EXITED" && s.exitedAt ? s.exitedAt : s.timestamp;
  return new Date(iso).getTime();
}

function signalInBand(s: AutotradeSignal, band: ChartBand): boolean {
  const t = signalEventMs(s);
  return t >= band.startMs && t < band.endMs;
}

function bandStatsMap(
  bands: ChartBand[],
  signals: AutotradeSignal[],
  ledger: IllustratedLedger,
): Map<
  string,
  { count: number; sumR: number; sumPct: number; wins: number; losses: number }
> {
  const map = new Map<
    string,
    { count: number; sumR: number; sumPct: number; wins: number; losses: number }
  >();
  for (const b of bands) {
    map.set(b.key, { count: 0, sumR: 0, sumPct: 0, wins: 0, losses: 0 });
  }
  for (const s of signals) {
    if (s.status !== "EXITED") continue;
    const band = bands.find((b) => signalInBand(s, b));
    if (!band) continue;
    const st = map.get(band.key);
    if (!st) continue;
    const trade = ledger.byId.get(s.id);
    const r = trade?.r ?? computeSignalPnlR(s, null);
    st.count += 1;
    if (r != null && Number.isFinite(r)) {
      st.sumR += r;
      st.sumPct += trade?.pnlPct ?? rToEquityPct(r);
      if (r > 0) st.wins += 1;
      else if (r < 0) st.losses += 1;
    }
  }
  return map;
}

function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return `$${Number(n).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function exitLabel(s: AutotradeSignal): {
  text: string;
  className: string;
} | null {
  if (s.status !== "EXITED") return null;
  const reason = s.exitReason ?? inferReason(s.message);
  if (reason === "SL")
    return { text: "via SL (−1R)", className: "text-loss-500" };
  return { text: "via signal exit", className: "text-muted" };
}

/** Hide strategy / venue details from stored signal notes. */
function sanitizeSignalMessage(message?: string | null): string {
  if (!message) return "—";
  const m = message;
  if (/HA|Heikin|Toobit|color change/i.test(m)) return "Signal confirmed";
  return m;
}

function inferReason(message?: string | null): string {
  const msg = message ?? "";
  if (msg.includes("STOP LOSS")) return "SL";
  return "FLIP";
}

function parseRangeId(value: string | null | undefined): RangeId | null {
  if (
    value === "day" ||
    value === "week" ||
    value === "month" ||
    value === "year" ||
    value === "all"
  ) {
    return value;
  }
  return null;
}

export default function SignalsHistoryContent({
  defaultRange = "day",
}: {
  /** Used when URL has no `?range=` (history page uses `"year"`). */
  defaultRange?: RangeId;
}) {
  const searchParams = useSearchParams();
  const queryRange = searchParams.get("range");

  const initialTf: "5" | "30" = "30";
  const initialRange: RangeId = parseRangeId(queryRange) ?? defaultRange;

  const [tf, setTf] = useState<"5" | "30">(initialTf);
  const [range, setRange] = useState<RangeId>(initialRange);
  const [analytics, setAnalytics] = useState<SignalAnalytics | null>(null);
  /** Profit paths loaded on demand (expand / page) — not bulk for whole year. */
  const [seqById, setSeqById] = useState<Map<number, number[]>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [listPage, setListPage] = useState(1);
  /** Week=day / Month=week / Year=month key; null = entire range */
  const [selectedBandKey, setSelectedBandKey] = useState<string | null>(null);
  const mark = useLivePrice();

  const fromIso = useMemo(() => rangeFromIso(range), [range]);
  const weekDays = useMemo(
    () => (range === "week" ? buildWeekDays() : []),
    [range],
  );
  const monthWeeks = useMemo(
    () => (range === "month" ? buildMonthWeeks() : []),
    [range],
  );
  const yearMonths = useMemo(
    () => (range === "year" ? buildYearMonths() : []),
    [range],
  );
  const chartBands = useMemo(
    () =>
      range === "week"
        ? weekDays
        : range === "month"
          ? monthWeeks
          : range === "year"
            ? yearMonths
            : [],
    [range, weekDays, monthWeeks, yearMonths],
  );

  useEffect(() => {
    setTf("30");
    setTimeframe("30");
  }, []);

  useEffect(() => {
    const parsed = parseRangeId(queryRange);
    if (parsed) {
      setRange(parsed);
      return;
    }
    // No ?range= in URL → apply page default and reflect it in the address bar
    setRange(defaultRange);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("range", defaultRange);
    window.history.replaceState({}, "", url.toString());
  }, [queryRange, defaultRange]);

  const patchUrl = (next: { tf?: string; range?: string }) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next.tf) url.searchParams.set("tf", next.tf);
    if (next.range) url.searchParams.set("range", next.range);
    window.history.replaceState({}, "", url.toString());
  };

  const selectRange = (r: RangeId) => {
    setRange(r);
    setExpandedId(null);
    setSelectedBandKey(null);
    setListPage(1);
    patchUrl({ range: r });
  };

  const load = useCallback(async () => {
    try {
      const a = await fetchSignalAnalytics({
        resolution: tf,
        ...(fromIso ? { from: fromIso } : {}),
      });
      setAnalytics(a);
      setError(null);
    } catch {
      setError("Failed to load signal analytics from backend.");
    } finally {
      setLoading(false);
    }
  }, [tf, fromIso]);

  useEffect(() => {
    setLoading(true);
    load();
    const id = setInterval(load, 12_000);
    return () => clearInterval(id);
  }, [load]);

  const signals = analytics?.signals ?? [];

  const seqLoading = useRef(new Set<number>());
  const loadSeq = useCallback(async (signalId: number) => {
    if (seqLoading.current.has(signalId)) return;
    seqLoading.current.add(signalId);
    try {
      const seq = await fetchSignalProfitHistory(signalId);
      setSeqById((prev) => {
        if (prev.has(signalId)) return prev;
        const next = new Map(prev);
        next.set(signalId, seq);
        return next;
      });
    } catch {
      /* sparkline stays empty */
    } finally {
      seqLoading.current.delete(signalId);
    }
  }, []);

  const openR = useMemo(() => {
    return signals
      .filter((s) => s.status === "ACTIVE")
      .reduce((sum, s) => {
        const r = computeSignalPnlR(s, mark);
        return sum + (r != null && Number.isFinite(r) ? r : 0);
      }, 0);
  }, [signals, mark]);

  const ledger = useMemo(
    () =>
      buildIllustratedLedger(
        signals,
        openR,
        chartBands[0]?.startMs ??
          (fromIso ? new Date(fromIso).getTime() : undefined),
      ),
    [signals, openR, chartBands, fromIso],
  );

  const liveEquity = ledger.growthSeries;

  /** Timed growth % for week/month/year charts. */
  const timedEquityPoints = useMemo(() => {
    if (chartBands.length === 0) return null;
    const pts = ledger.equityPoints.map((p) => ({
      t: p.t,
      r: p.growthPct,
    }));
    if (pts.length > 0 && pts[0].t > chartBands[0].startMs) {
      return [{ t: chartBands[0].startMs, r: 0 }, ...pts];
    }
    return pts;
  }, [chartBands, ledger.equityPoints]);

  const bandStats = useMemo(
    () => bandStatsMap(chartBands, signals, ledger),
    [chartBands, signals, ledger],
  );

  const filteredSignals = useMemo(() => {
    if (!selectedBandKey || chartBands.length === 0) return signals;
    const band = chartBands.find((b) => b.key === selectedBandKey);
    if (!band) return signals;
    return signals.filter((s) => {
      if (s.status === "ACTIVE") {
        return band.isToday === true || band.isCurrent === true;
      }
      return signalInBand(s, band);
    });
  }, [selectedBandKey, signals, chartBands]);

  const totalPages = Math.max(1, Math.ceil(filteredSignals.length / PAGE_SIZE));
  const safePage = Math.min(listPage, totalPages);
  const pageSignals = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSignals.slice(start, start + PAGE_SIZE);
  }, [filteredSignals, safePage]);

  useEffect(() => {
    setListPage(1);
  }, [selectedBandKey, range, tf]);

  useEffect(() => {
    if (listPage > totalPages) setListPage(totalPages);
  }, [listPage, totalPages]);

  const m = analytics?.metrics;
  const c = analytics?.counts;

  return (
    <main className="h-full min-h-0 overflow-y-auto scroll-thin">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-5 pb-10 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link
              href="/dashboard"
              className="text-[11px] font-medium text-brand-500 hover:underline"
            >
              ← Back to desk
            </Link>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-foreground">
              Signal history
            </h1>
            <p className="text-sm text-muted">
              {rangeTitle(range)} · BTC · growth % · {RISK_PCT}% risk / trade
              (1R = {RISK_PCT}%) · Sat/Sun closed
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div
              className="inline-flex rounded-xl border border-border-subtle bg-surface-sunken/60 p-0.5"
              role="tablist"
              aria-label="History range"
            >
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={range === r.id}
                  onClick={() => selectRange(r.id)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                    range === r.id
                      ? "bg-surface text-foreground shadow-sm ring-1 ring-border-subtle"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <span className="sm:hidden">{r.short}</span>
                  <span className="hidden sm:inline">{r.label}</span>
                </button>
              ))}
            </div>
            <span className="rounded-lg bg-brand-500/15 px-3 py-1.5 text-xs font-semibold text-brand-400 ring-1 ring-brand-500/25">
              BTCUSDT
            </span>
          </div>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <PeriodPnlChip
            label={`${rangeTitle(range)} growth`}
            realizedPct={ledger.realizedGrowthPct}
            openPct={ledger.openGrowthPct}
            realizedR={m?.sumR ?? 0}
            openR={openR}
            endingEquity={ledger.endingEquity}
            tf={tf}
            exited={c?.exited ?? 0}
            active={c?.active ?? 0}
          />
          <StatChip
            label="Win rate"
            value={m?.winRate == null ? "—" : `${m.winRate.toFixed(0)}%`}
            hint={`${c?.wins ?? 0}W / ${c?.losses ?? 0}L · ${c?.exited ?? 0} exited`}
          />
          <StatChip
            label="Expectancy"
            value={
              m?.expectancyR == null
                ? "—"
                : fmtPctSigned(rToEquityPct(m.expectancyR))
            }
            positive={(m?.expectancyR ?? 0) > 0}
            negative={(m?.expectancyR ?? 0) < 0}
            hint={
              m?.expectancyR == null
                ? undefined
                : `${fmtRSigned(m.expectancyR)} per trade · ${RISK_PCT}% risk`
            }
          />
          <StatChip
            label="Equity index"
            value={fmtPctSigned(ledger.endingEquity - START_EQUITY)}
            hint={`${ledger.endingEquity.toFixed(2)} · from 100 · ${fmtRSigned(ledger.cumR + openR)}`}
            positive={ledger.totalGrowthPct > 0}
            negative={ledger.totalGrowthPct < 0}
          />
        </div>

        <section className="rounded-xl border border-border-subtle bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Growth % · {rangeTitle(range)} ({tf}m)
            </h2>
            {liveEquity.length > 1 && (
              <div className="text-right">
                <span
                  className={`text-sm font-bold tabular-nums ${
                    ledger.totalGrowthPct >= 0
                      ? "text-profit-500"
                      : "text-loss-500"
                  }`}
                >
                  {fmtPctSigned(ledger.totalGrowthPct)}
                </span>
                <span className="ms-2 text-[11px] font-semibold tabular-nums text-muted">
                  idx {ledger.endingEquity.toFixed(1)}
                </span>
              </div>
            )}
          </div>
          {liveEquity.length < 2 &&
          !(timedEquityPoints && timedEquityPoints.length >= 2) ? (
            <p className="py-8 text-center text-sm text-muted">
              Not enough exited signals in this window for an equity curve
            </p>
          ) : (
            <EquityRChart
              data={liveEquity}
              points={timedEquityPoints ?? undefined}
              bands={chartBands.length ? chartBands : undefined}
              highlightBandKey={selectedBandKey}
              yUnit="pct"
              onBandClick={
                chartBands.length
                  ? (key) =>
                      setSelectedBandKey((cur) =>
                        cur === key ? null : key,
                      )
                  : undefined
              }
            />
          )}
        </section>

        {error && (
          <p className="rounded-lg border border-loss-500/20 bg-loss-500/5 px-3 py-2 text-sm text-loss-500">
            {error}
          </p>
        )}

        {chartBands.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                {range === "year"
                  ? "Year by month"
                  : range === "month"
                    ? "Month by week"
                    : "Week days"}
              </p>
              {selectedBandKey && (
                <button
                  type="button"
                  onClick={() => setSelectedBandKey(null)}
                  className="text-[11px] font-semibold text-brand-500 hover:underline"
                >
                  {range === "year"
                    ? "Show all months"
                    : range === "month"
                      ? "Show all weeks"
                      : "Show all 7 days"}
                </button>
              )}
            </div>
            <div
              className={`grid gap-1.5 ${
                range === "year"
                  ? "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6"
                  : range === "month"
                    ? "grid-cols-2 sm:grid-cols-5"
                    : "grid-cols-4 sm:grid-cols-7"
              }`}
              role="tablist"
              aria-label={
                range === "year"
                  ? "Select month"
                  : range === "month"
                    ? "Select week"
                    : "Select weekday"
              }
            >
              {chartBands.map((d) => {
                const st = bandStats.get(d.key);
                const sumPct = st?.sumPct ?? 0;
                const sumR = st?.sumR ?? 0;
                const active = selectedBandKey === d.key;
                const flat = Math.abs(sumPct) < 0.005;
                if (d.isClosed) {
                  return (
                    <div
                      key={d.key}
                      className="rounded-xl border border-dashed border-border-subtle/80 bg-surface-sunken/40 px-2 py-2 text-left opacity-70"
                      title="Market closed — no autotrade"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                        {d.short}
                        {d.isToday ? (
                          <span className="ml-1 text-muted">· today</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] font-semibold text-muted">
                        {d.dateLabel}
                      </p>
                      <p className="mt-0.5 text-[11px] font-bold text-muted">
                        Closed
                      </p>
                      <p className="text-[9px] text-muted">Sat/Sun off</p>
                    </div>
                  );
                }
                return (
                  <button
                    key={d.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() =>
                      setSelectedBandKey((cur) =>
                        cur === d.key ? null : d.key,
                      )
                    }
                    className={`rounded-xl border px-2 py-2 text-left transition ${
                      active
                        ? "border-brand-500/40 bg-brand-500/10 ring-1 ring-brand-500/30"
                        : "border-border-subtle bg-surface hover:bg-surface-sunken/60"
                    }`}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      {d.short}
                      {d.isToday || d.isCurrent ? (
                        <span className="ml-1 text-brand-500">
                          · {d.isToday ? "today" : "now"}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] font-semibold text-foreground/90">
                      {d.dateLabel}
                    </p>
                    <p
                      className={`mt-0.5 text-[11px] font-bold tabular-nums ${
                        flat
                          ? "text-muted"
                          : sumPct > 0
                            ? "text-profit-500"
                            : "text-loss-500"
                      }`}
                    >
                      {fmtPctSigned(sumPct)}
                    </p>
                    <p className="text-[9px] text-muted">
                      {st?.count ?? 0} trades · {fmtRSigned(sumR)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {loading && filteredSignals.length === 0 ? (
          <p className="text-sm text-muted">Loading analytics…</p>
        ) : filteredSignals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-subtle px-4 py-10 text-center text-sm text-muted">
            {selectedBandKey
              ? `No ${tf}m signals in ${
                  chartBands.find((d) => d.key === selectedBandKey)
                    ?.dateLabel ?? "this period"
                }`
              : `No ${tf}m signals in ${rangeTitle(range).toLowerCase()}`}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border-subtle bg-surface">
            <table className="w-full min-w-[960px] text-left text-[12px]">
              <thead className="border-b border-border-subtle bg-surface-sunken/80 text-[10px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2.5 font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">Side</th>
                  <th className="px-3 py-2.5 font-medium text-right">Entry</th>
                  <th className="px-3 py-2.5 font-medium text-right">Exit</th>
                  <th className="px-3 py-2.5 font-medium text-right">SL</th>
                  <th className="px-3 py-2.5 font-medium text-right">Max</th>
                  <th className="px-3 py-2.5 font-medium text-right">P&L %</th>
                  <th className="px-3 py-2.5 font-medium text-right">R</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Path</th>
                  <th className="px-3 py-2.5 font-medium">Time</th>
                </tr>
              </thead>
              <tbody>
                {pageSignals.map((s) => {
                  const livePct =
                    s.status === "ACTIVE"
                      ? computeSignalPnlPercentage(s, mark)
                      : null;
                  const pnlPct =
                    livePct ??
                    (s.pnlPercentage != null ? Number(s.pnlPercentage) : null);
                  const pnlR = computeSignalPnlR(s, mark);
                  const illustrated = ledger.byId.get(s.id);
                  const tradePct =
                    illustrated?.pnlPct ??
                    (pnlR != null ? rToEquityPct(pnlR) : null);
                  const profit = (pnlR ?? pnlPct ?? 0) >= 0;
                  const buy = s.signalType === "BUY";
                  const seq = seqById.get(s.id) ?? [];
                  const open = expandedId === s.id;
                  const via = exitLabel(s);
                  const storedMfe =
                    s.maxFavorableR != null ? Number(s.maxFavorableR) : 0;
                  const liveMfe =
                    s.status === "ACTIVE" && pnlR != null && pnlR > 0
                      ? pnlR
                      : 0;
                  const maxR = Math.max(storedMfe, liveMfe);
                  const maxPct = rToEquityPct(maxR);

                  return (
                    <Fragment key={s.id}>
                      <tr
                        onClick={() => {
                          const next = open ? null : s.id;
                          setExpandedId(next);
                          if (next != null) void loadSeq(next);
                        }}
                        className="cursor-pointer border-b border-border-subtle/60 hover:bg-white/[.02]"
                      >
                        <td className="px-3 py-2.5 font-semibold tabular-nums">
                          #{s.id}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              buy
                                ? "bg-profit-500/15 text-profit-500"
                                : "bg-loss-500/15 text-loss-500"
                            }`}
                          >
                            {s.signalType}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {fmtPrice(s.entryPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-muted">
                          {s.status === "ACTIVE"
                            ? fmtPrice(mark)
                            : fmtPrice(s.exitPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {fmtPrice(s.stopLoss)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                            maxR > 0 ? "text-profit-500" : "text-muted"
                          }`}
                        >
                          {maxR > 0 ? fmtPctSigned(maxPct) : "0.00%"}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                            tradePct == null
                              ? "text-muted"
                              : profit
                                ? "text-profit-500"
                                : "text-loss-500"
                          }`}
                        >
                          {fmtPctSigned(tradePct)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                            pnlR == null
                              ? "text-muted"
                              : profit
                                ? "text-profit-500"
                                : "text-loss-500"
                          }`}
                        >
                          {fmtRSigned(pnlR)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`w-fit rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                s.status === "ACTIVE"
                                  ? "bg-brand-500/15 text-brand-500"
                                  : "bg-muted/15 text-muted"
                              }`}
                            >
                              {s.status}
                            </span>
                            {via && (
                              <span
                                className={`text-[9px] font-semibold ${via.className}`}
                              >
                                {via.text}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {seq.length >= 2 ? (
                            <MiniSparkline data={seq} />
                          ) : (
                            <span className="text-[10px] text-muted">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-muted whitespace-nowrap">
                          {fmtTime(s.timestamp)}
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-border-subtle/60 bg-surface-sunken/40">
                          <td colSpan={11} className="px-4 py-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-1 text-[11px] text-muted">
                                <p>
                                  Entry {fmtPrice(s.entryPrice)} · SL{" "}
                                  {fmtPrice(s.stopLoss)}
                                  {illustrated
                                    ? ` · risk ${RISK_PCT}% (1R)`
                                    : ""}
                                  {tradePct != null
                                    ? ` · P&L ${fmtPctSigned(tradePct)} (${fmtRSigned(pnlR)})`
                                    : ""}
                                  {s.exitReason
                                    ? ` · reason ${s.exitReason}`
                                    : ""}
                                </p>
                                <p className="leading-relaxed">
                                  {sanitizeSignalMessage(s.message)}
                                </p>
                              </div>
                              {seq.length >= 2 ? (
                                <div className="rounded-lg border border-border-subtle bg-surface p-2">
                                  <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                                    Profit path (%)
                                  </p>
                                  <SequenceChart data={seq} />
                                </div>
                              ) : (
                                <p className="self-center text-[11px] text-muted">
                                  No profit sequence recorded
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>

            {filteredSignals.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-3 py-2.5">
                <p className="text-[11px] text-muted">
                  {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredSignals.length)} of{" "}
                  {filteredSignals.length}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setListPage((p) => Math.max(1, p - 1));
                      setExpandedId(null);
                    }}
                    className="rounded-lg border border-border-subtle px-3 py-1 text-[11px] font-medium text-foreground transition disabled:cursor-not-allowed disabled:opacity-40 hover:bg-white/[.04]"
                  >
                    Prev
                  </button>
                  <span className="text-[11px] tabular-nums text-muted">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setListPage((p) => Math.min(totalPages, p + 1));
                      setExpandedId(null);
                    }}
                    className="rounded-lg border border-border-subtle px-3 py-1 text-[11px] font-medium text-foreground transition disabled:cursor-not-allowed disabled:opacity-40 hover:bg-white/[.04]"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function PeriodPnlChip({
  label,
  realizedPct,
  openPct,
  realizedR,
  openR,
  endingEquity,
  tf,
  exited,
  active,
}: {
  label: string;
  realizedPct: number;
  openPct: number;
  realizedR: number;
  openR: number;
  endingEquity: number;
  tf: string;
  exited: number;
  active: number;
}) {
  const total = realizedPct + openPct;
  const negative = total < -0.005;
  const flat = Math.abs(total) < 0.005;

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 ${
        flat
          ? "border-border-subtle bg-surface"
          : negative
            ? "border-loss-500/25 bg-loss-500/8"
            : "border-profit-500/25 bg-profit-500/8"
      }`}
    >
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
        {label}
        <span className="ml-1.5 rounded bg-brand-500/15 px-1 py-0.5 text-[9px] font-bold text-brand-500">
          {tf}m
        </span>
      </p>
      <p
        className={`mt-0.5 text-xl font-black tabular-nums ${
          flat
            ? "text-foreground"
            : negative
              ? "text-loss-500"
              : "text-profit-500"
        }`}
      >
        {fmtPctSigned(total)}
      </p>
      <p className="mt-0.5 text-[9px] text-muted">
        idx {endingEquity.toFixed(1)} · exited {fmtPctSigned(realizedPct)} (
        {fmtRSigned(realizedR)}) · open {fmtPctSigned(openPct)} (
        {fmtRSigned(openR)}) · {exited} / {active} live
      </p>
    </div>
  );
}

function StatChip({
  label,
  value,
  hint,
  positive,
  negative,
}: {
  label: string;
  value: string;
  hint?: string;
  positive?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface px-3.5 py-3">
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
        {label}
      </p>
      <p
        className={`mt-0.5 text-xl font-black tabular-nums ${
          positive
            ? "text-profit-500"
            : negative
              ? "text-loss-500"
              : "text-foreground"
        }`}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[9px] text-muted">{hint}</p>}
    </div>
  );
}

function EquityRChart({
  data,
  points,
  bands,
  highlightBandKey,
  onBandClick,
  yUnit = "r",
}: {
  data: number[];
  points?: { t: number; r: number }[];
  bands?: ChartBand[];
  highlightBandKey?: string | null;
  onBandClick?: (bandKey: string) => void;
  yUnit?: "r" | "pct" | "usd";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<{
    padLeft: number;
    chartW: number;
    t0: number;
    t1: number;
    bands?: ChartBand[];
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const series =
      points && points.length >= 2
        ? points.map((p) => p.r)
        : data;
    if (!canvas || series.length < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    const bottomExtra = bands && bands.length ? 18 : 0;
    const pad = {
      top: 12,
      right: 16,
      bottom: 20 + bottomExtra,
      left: yUnit === "pct" || yUnit === "usd" ? 52 : 44,
    };
    const chartW = w - pad.left - pad.right;
    const chartH = h - pad.top - pad.bottom;

    ctx.clearRect(0, 0, w, h);

    const dataMin = Math.min(...series);
    const dataMax = Math.max(...series);
    const span = Math.max(
      dataMax - dataMin,
      yUnit === "usd" ? 50 : yUnit === "pct" ? 1 : 0.1,
    );
    const margin = span * 0.15;
    let minVal = dataMin - margin;
    let maxVal = dataMax + margin;
    if (yUnit === "r" || yUnit === "pct") {
      if (minVal > 0) minVal = -margin * 0.25;
      if (maxVal < 0) maxVal = margin * 0.25;
    }
    const yRange = maxVal - minVal;

    const yScale = (v: number) =>
      pad.top + chartH - ((v - minVal) / yRange) * chartH;

    const useTime = !!(points && points.length >= 2 && bands && bands.length);
    const t0 = useTime ? bands![0].startMs : 0;
    const t1 = useTime
      ? Math.max(bands![bands!.length - 1].endMs, points![points!.length - 1].t)
      : 1;
    const tSpan = Math.max(t1 - t0, 1);

    const xAtIndex = (i: number) =>
      pad.left + (i / (series.length - 1)) * chartW;
    const xAtTime = (t: number) =>
      pad.left + ((t - t0) / tSpan) * chartW;
    const xOf = (i: number) =>
      useTime ? xAtTime(points![i].t) : xAtIndex(i);

    layoutRef.current = {
      padLeft: pad.left,
      chartW,
      t0,
      t1,
      bands: useTime ? bands : undefined,
    };

    if (useTime && bands) {
      for (let di = 0; di < bands.length; di++) {
        const d = bands[di];
        const x0 = xAtTime(d.startMs);
        const x1 = xAtTime(Math.min(d.endMs, t1));
        const highlighted = highlightBandKey === d.key;
        const bandW = Math.max(x1 - x0, 0);
        if (d.isClosed) {
          ctx.fillStyle = "rgba(113, 113, 122, 0.14)";
          ctx.fillRect(x0, pad.top, bandW, chartH);
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, pad.top, bandW, chartH);
          ctx.clip();
          ctx.strokeStyle = "rgba(113, 113, 122, 0.28)";
          ctx.lineWidth = 1;
          for (let hx = x0 - chartH; hx < x1 + chartH; hx += 8) {
            ctx.beginPath();
            ctx.moveTo(hx, pad.top + chartH);
            ctx.lineTo(hx + chartH, pad.top);
            ctx.stroke();
          }
          ctx.restore();
        } else if (di % 2 === 1 || highlighted) {
          ctx.fillStyle = highlighted
            ? "rgba(59, 130, 246, 0.12)"
            : "rgba(113, 113, 122, 0.05)";
          ctx.fillRect(x0, pad.top, bandW, chartH);
        }
        ctx.strokeStyle = "rgba(113, 113, 122, 0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, pad.top);
        ctx.lineTo(x0, pad.top + chartH);
        ctx.stroke();

        ctx.fillStyle = d.isClosed
          ? "rgba(113, 113, 122, 0.55)"
          : highlighted
            ? "rgba(59, 130, 246, 0.95)"
            : "rgba(113, 113, 122, 0.75)";
        ctx.font =
          highlighted && !d.isClosed
            ? "bold 9px sans-serif"
            : "9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          d.isClosed ? `${d.short}·off` : d.short,
          (x0 + x1) / 2,
          h - 6,
        );
      }
    }

    const zeroY = yScale(0);
    ctx.strokeStyle = "rgba(113, 113, 122, 0.35)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, zeroY);
    ctx.lineTo(w - pad.right, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    const fmtY = (val: number) => {
      if (yUnit === "pct") {
        return `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`;
      }
      if (yUnit === "usd") {
        if (Math.abs(val) >= 1000) {
          return `$${(val / 1000).toFixed(1)}k`;
        }
        return `$${val.toFixed(0)}`;
      }
      return `${val >= 0 ? "+" : ""}${val.toFixed(1)}R`;
    };

    ctx.fillStyle = "rgba(113, 113, 122, 0.5)";
    ctx.font = "9px sans-serif";
    ctx.textAlign = "right";
    for (let i = 0; i <= 3; i++) {
      const val = minVal + (yRange * i) / 3;
      const y = yScale(val);
      ctx.strokeStyle = "rgba(113, 113, 122, 0.08)";
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(fmtY(val), pad.left - 4, y + 3);
    }

    const last = series[series.length - 1];
    const baseline = 0;
    const lineColor = last >= baseline ? "#10b981" : "#f43f5e";
    const grad = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom);
    grad.addColorStop(
      0,
      last >= baseline ? "rgba(16,185,129,0.28)" : "rgba(244,63,94,0.28)",
    );
    grad.addColorStop(1, "rgba(0,0,0,0)");

    ctx.beginPath();
    ctx.moveTo(xOf(0), yScale(series[0]));
    for (let i = 1; i < series.length; i++) {
      ctx.lineTo(xOf(i), yScale(series[i]));
    }
    ctx.lineTo(xOf(series.length - 1), h - pad.bottom);
    ctx.lineTo(xOf(0), h - pad.bottom);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(xOf(0), yScale(series[0]));
    for (let i = 1; i < series.length; i++) {
      ctx.lineTo(xOf(i), yScale(series[i]));
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.25;
    ctx.stroke();
  }, [data, points, bands, highlightBandKey, yUnit]);

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!onBandClick || !layoutRef.current?.bands) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { padLeft, chartW, t0, t1, bands: bs } = layoutRef.current;
    if (x < padLeft || x > padLeft + chartW || !bs) return;
    const t = t0 + ((x - padLeft) / chartW) * (t1 - t0);
    const hit = bs.find((d) => t >= d.startMs && t < d.endMs);
    if (hit && !hit.isClosed) onBandClick(hit.key);
  };

  return (
    <canvas
      ref={canvasRef}
      className={`w-full ${onBandClick ? "cursor-pointer" : ""}`}
      style={{ height: bands?.length ? 188 : 160 }}
      onClick={handleClick}
    />
  );
}

function MiniSparkline({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 72;
    const h = 20;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const pad = Math.max((dataMax - dataMin) * 0.15, 0.001);
    const min = dataMin > 0 ? -pad * 0.3 : dataMin - pad;
    const max = dataMax < 0 ? pad * 0.3 : dataMax + pad;
    const range = max - min || 0.002;
    const xScale = (i: number) => (i / (data.length - 1)) * w;
    const yScale = (v: number) => h - ((v - min) / range) * h;

    ctx.clearRect(0, 0, w, h);
    const last = data[data.length - 1];
    ctx.strokeStyle = last >= 0 ? "#10b981" : "#f43f5e";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(xScale(i), yScale(data[i]));
    }
    ctx.stroke();
  }, [data]);

  if (data.length < 2) {
    return <span className="text-[10px] text-muted">—</span>;
  }

  return <canvas ref={canvasRef} style={{ width: 72, height: 20 }} />;
}

function SequenceChart({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const pad = { top: 6, right: 8, bottom: 6, left: 36 };
    const chartW = w - pad.left - pad.right;
    const chartH = h - pad.top - pad.bottom;

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const span = Math.max(dataMax - dataMin, 0.01);
    const margin = span * 0.15;
    let minVal = dataMin - margin;
    let maxVal = dataMax + margin;
    if (minVal > 0) minVal = -margin * 0.2;
    if (maxVal < 0) maxVal = margin * 0.2;
    const range = maxVal - minVal;

    const yScale = (v: number) =>
      pad.top + chartH - ((v - minVal) / range) * chartH;
    const xScale = (i: number) =>
      pad.left + (i / (data.length - 1)) * chartW;

    ctx.clearRect(0, 0, w, h);
    const last = data[data.length - 1];
    const color = last >= 0 ? "#10b981" : "#f43f5e";

    ctx.strokeStyle = "rgba(113,113,122,0.3)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, yScale(0));
    ctx.lineTo(w - pad.right, yScale(0));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(xScale(i), yScale(data[i]));
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.fillStyle = "rgba(113,113,122,0.55)";
    ctx.font = "9px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      `${last >= 0 ? "+" : ""}${last.toFixed(2)}%`,
      pad.left - 4,
      yScale(last) + 3,
    );
  }, [data]);

  return <canvas ref={canvasRef} className="w-full" style={{ height: 88 }} />;
}
