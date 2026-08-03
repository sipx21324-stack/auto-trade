"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

/** Calendar epoch so day-over-day totals keep climbing. */
const EPOCH_MS = Date.UTC(2026, 0, 1);

type TraderSeed = {
  id: string;
  handle: string;
  baseGrowth: number;
  perDay: number;
  closesBase: number;
  closesPerDay: number;
  /** Extra % per live tick while the page is open */
  tickRate: number;
  phase: number;
};

const SEEDS: TraderSeed[] = [
  {
    id: "t1",
    handle: "arvin_x",
    baseGrowth: 1842.4,
    perDay: 11.8,
    closesBase: 41,
    closesPerDay: 0.55,
    tickRate: 0.018,
    phase: 1.7,
  },
  {
    id: "t2",
    handle: "nika.close",
    baseGrowth: 1698.1,
    perDay: 13.4,
    closesBase: 38,
    closesPerDay: 0.62,
    tickRate: 0.024,
    phase: 2.4,
  },
  {
    id: "t3",
    handle: "kamran_btc",
    baseGrowth: 1510.6,
    perDay: 9.6,
    closesBase: 33,
    closesPerDay: 0.48,
    tickRate: 0.015,
    phase: 0.9,
  },
  {
    id: "t4",
    handle: "sara_rr",
    baseGrowth: 1388.2,
    perDay: 14.1,
    closesBase: 29,
    closesPerDay: 0.71,
    tickRate: 0.027,
    phase: 3.1,
  },
  {
    id: "t5",
    handle: "mehdi_r",
    baseGrowth: 1244.7,
    perDay: 10.3,
    closesBase: 27,
    closesPerDay: 0.52,
    tickRate: 0.016,
    phase: 1.2,
  },
];

export type LiveTrader = {
  id: string;
  handle: string;
  growthPct: number;
  closes: number;
};

function calendarGrowth(seed: TraderSeed, now: number): number {
  const days = Math.max(0, (now - EPOCH_MS) / 86_400_000);
  const wobble = Math.sin(days * seed.phase + seed.phase) * 0.35;
  return seed.baseGrowth + seed.perDay * days + wobble;
}

function calendarCloses(seed: TraderSeed, now: number): number {
  const days = Math.max(0, (now - EPOCH_MS) / 86_400_000);
  return Math.max(
    1,
    Math.floor(
      seed.closesBase + seed.closesPerDay * days + Math.sin(days + seed.phase) * 0.4,
    ),
  );
}

function rankBoard(
  now: number,
  sessionBonus: Record<string, number>,
): LiveTrader[] {
  return SEEDS.map((s) => ({
    id: s.id,
    handle: s.handle,
    growthPct: Math.max(0, calendarGrowth(s, now) + (sessionBonus[s.id] ?? 0)),
    closes: calendarCloses(s, now),
  })).sort((a, b) => b.growthPct - a.growthPct);
}

function fmtGrowth(n: number, lang: string): string {
  const formatted = n.toLocaleString(lang === "fa" ? "fa-IR" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `+${formatted}%`;
}

/**
 * Live fake leaderboard — ranks traders by compounded growth % from
 * manual closes (same “max PnL” game as the history desk).
 * Totals rise with calendar time; while the page is open they also tick up.
 */
export default function LandingLeaderboard() {
  const { lang } = useLanguage();
  const [board, setBoard] = useState<LiveTrader[] | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);

  useEffect(() => {
    let bonus: Record<string, number> = Object.fromEntries(
      SEEDS.map((s) => [s.id, 0]),
    );
    let prevRanks = "";

    const paint = () => {
      const next = rankBoard(Date.now(), bonus);
      const ranks = next.map((r) => r.id).join(",");
      if (prevRanks && ranks !== prevRanks) {
        setFlashId(next[0]?.id ?? null);
        window.setTimeout(() => setFlashId(null), 800);
      }
      prevRanks = ranks;
      setBoard(next);
    };

    paint();
    const id = window.setInterval(() => {
      bonus = Object.fromEntries(
        SEEDS.map((s) => {
          const jitter = 0.6 + Math.random() * 0.9;
          return [s.id, (bonus[s.id] ?? 0) + s.tickRate * jitter];
        }),
      );
      paint();
    }, 1400);

    return () => window.clearInterval(id);
  }, []);

  const rows = board;

  return (
    <div className="landing-board w-full">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
          {t(lang, "landing.boardTag")}
        </p>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-profit-500">
          <span
            className="landing-board-live h-1.5 w-1.5 rounded-full bg-profit-500"
            aria-hidden
          />
          {t(lang, "landing.boardLive")}
        </span>
      </div>

      <ol className="divide-y divide-border-subtle border-y border-border-subtle">
        {(rows ??
          SEEDS.map((s) => ({
            id: s.id,
            handle: s.handle,
            growthPct: s.baseGrowth,
            closes: s.closesBase,
          }))).map((trader, i) => {
          const rank = i + 1;
          const flashing = flashId === trader.id;
          return (
            <li
              key={trader.id}
              className={`landing-board-row grid grid-cols-[2.25rem_1fr_auto] items-center gap-3 py-3.5 sm:grid-cols-[2.5rem_1fr_auto_7.5rem] sm:gap-4 ${
                rank === 1 ? "bg-profit-500/[0.04]" : ""
              }`}
            >
              <span
                className={`font-[family-name:var(--font-display)] text-lg font-bold tabular-nums ${
                  rank === 1
                    ? "text-brand-400"
                    : rank <= 3
                      ? "text-foreground"
                      : "text-muted"
                }`}
              >
                {rank}
              </span>

              <div className="min-w-0">
                <p className="truncate font-medium tracking-tight text-foreground">
                  {trader.handle}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {t(lang, "landing.boardManualHint")}
                </p>
              </div>

              <p
                className={`text-end font-[family-name:var(--font-display)] text-[15px] font-semibold tabular-nums sm:text-base ${
                  flashing
                    ? "landing-board-flash text-profit-400"
                    : "text-profit-500"
                }`}
              >
                {rows ? fmtGrowth(trader.growthPct, lang) : "—"}
              </p>

              <p className="col-span-3 text-end text-[11px] text-muted sm:col-span-1 sm:text-start">
                {rows ? (
                  <>
                    <span className="tabular-nums text-foreground/80">
                      {trader.closes}
                    </span>{" "}
                    {t(lang, "landing.boardCloses")}
                  </>
                ) : (
                  <span className="opacity-40">…</span>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
