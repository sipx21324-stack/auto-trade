"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { fetchMyBets, fetchOpenBets, getAnonymousUserId } from "@/lib/bets";
import {
  fetchAutotradeSignals,
  computeSignalPnlR,
  type AutotradeSignal,
} from "@/lib/signals";
import { computePositionPnl } from "@/components/TradingTerminal";
import { useLivePrice } from "@/lib/useLivePrice";
import type { Bet } from "@/lib/types";

function startOfLocalDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Start of yesterday (local) — window for “از دیروز”. */
function startOfYesterday(): Date {
  const x = startOfLocalDay();
  x.setDate(x.getDate() - 1);
  return x;
}

function isSinceYesterday(iso: string | null | undefined): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() >= startOfYesterday().getTime();
}

function betUsd(bet: Bet, mark: number | null): number {
  const { usd } = computePositionPnl(bet, mark);
  return usd ?? 0;
}

/**
 * Session P&L card.
 * - `source="signals"`: autotrade HA signals (same data as admin autotrade-signals)
 * - `source="bets"`: the user’s own trades
 */
export default function TodayPnlCard({
  userId,
  title = "Today P&L",
  source = "bets",
  resolution,
}: {
  userId?: string | null;
  title?: string;
  source?: "bets" | "signals";
  /** When set, locks signal P&L to this TF. Otherwise follows shared timeframe store. */
  resolution?: "5" | "30";
}) {
  if (source === "signals") {
    return <AutotradeSignalsPnl title={title} resolution={resolution} />;
  }
  return <UserBetsPnl userId={userId} title={title} />;
}

function AutotradeSignalsPnl({
  title,
  resolution: resolutionProp,
}: {
  title: string;
  resolution?: "5" | "30";
}) {
  const tf: "5" | "30" = resolutionProp ?? "30";

  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const mark = useLivePrice();

  const load = useCallback(async () => {
    try {
      const list = await fetchAutotradeSignals({ resolution: tf });
      setSignals(Array.isArray(list) ? list : []);
    } catch {
      /* silent */
    }
  }, [tf]);

  useEffect(() => {
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [load]);

  const { totalR, realizedR, openR, exitedCount, activeCount } =
    useMemo(() => {
      const sinceYday = signals.filter((s) => {
        if (s.resolution !== tf) return false;
        if (s.status === "ACTIVE") return true;
        if (s.status !== "EXITED") return false;
        return isSinceYesterday(s.exitedAt ?? s.timestamp);
      });

      const exited = sinceYday.filter((s) => s.status === "EXITED");
      const active = sinceYday.filter((s) => s.status === "ACTIVE");

      const realized = exited.reduce((sum, s) => {
        const r = computeSignalPnlR(s, null);
        return sum + (r != null && Number.isFinite(r) ? r : 0);
      }, 0);

      const open = active.reduce((sum, s) => {
        const live = computeSignalPnlR(s, mark);
        return sum + (live != null && Number.isFinite(live) ? live : 0);
      }, 0);

      return {
        totalR: realized + open,
        realizedR: realized,
        openR: open,
        exitedCount: exited.length,
        activeCount: active.length,
      };
    }, [signals, mark, tf]);

  const negative = totalR < -0.0005;
  const flat = Math.abs(totalR) < 0.0005;

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 ${
        flat
          ? "border-border-subtle bg-surface-sunken/40"
          : negative
            ? "border-loss-500/25 bg-loss-500/8"
            : "border-profit-500/25 bg-profit-500/8"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
            {title}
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
            {flat
              ? "0.00R"
              : `${totalR >= 0 ? "+" : ""}${totalR.toFixed(2)}R`}
          </p>
          <p className="mt-0.5 text-[9px] text-muted">
            {tf}m risk units · 1R = SL · TP = 2R
          </p>
        </div>
        <div className="text-right text-[10px] text-muted tabular-nums">
          <p>
            Exited{" "}
            <span className="font-semibold text-foreground/80">
              {realizedR >= 0 ? "+" : ""}
              {realizedR.toFixed(2)}R
            </span>
          </p>
          <p className="mt-0.5">
            Active{" "}
            <span className="font-semibold text-foreground/80">
              {openR >= 0 ? "+" : ""}
              {openR.toFixed(2)}R
            </span>
          </p>
          <p className="mt-0.5 text-muted/70">
            {exitedCount} exited · {activeCount} live
          </p>
        </div>
      </div>

      {negative && (
        <p
          className="mt-2.5 border-t border-loss-500/15 pt-2 text-[11px] leading-relaxed text-loss-500/90"
          dir="rtl"
        >
          در سیگنال‌های بعدی اول ضرر را جبران کنید و بعد سود کنید.
        </p>
      )}
    </div>
  );
}

function UserBetsPnl({
  userId,
  title,
}: {
  userId?: string | null;
  title: string;
}) {
  const [bets, setBets] = useState<Bet[]>([]);
  const [open, setOpen] = useState<Bet[]>([]);
  const mark = useLivePrice();

  const uid = useMemo(
    () =>
      userId ??
      (typeof window !== "undefined" ? getAnonymousUserId() : null),
    [userId],
  );

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      const [all, opens] = await Promise.all([
        fetchMyBets(uid),
        fetchOpenBets(uid),
      ]);
      setBets(all);
      setOpen(opens);
    } catch {
      /* silent */
    }
  }, [uid]);

  useEffect(() => {
    load();
    const id = setInterval(load, 8_000);
    return () => clearInterval(id);
  }, [load]);

  const { realized, unrealized, closedCount, openCount } = useMemo(() => {
    const closedToday = bets.filter(
      (b) =>
        (b.status === "WON" || b.status === "LOST") &&
        new Date(b.createdAt).getTime() >= startOfLocalDay().getTime(),
    );
    const realizedSum = closedToday.reduce((s, b) => s + betUsd(b, null), 0);
    const unrealizedSum = open.reduce((s, b) => s + betUsd(b, mark), 0);
    return {
      realized: realizedSum,
      unrealized: unrealizedSum,
      closedCount: closedToday.length,
      openCount: open.length,
    };
  }, [bets, open, mark]);

  const total = realized + unrealized;
  const negative = total < 0;
  const flat = Math.abs(total) < 0.005;

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 ${
        flat
          ? "border-border-subtle bg-surface-sunken/40"
          : negative
            ? "border-loss-500/25 bg-loss-500/8"
            : "border-profit-500/25 bg-profit-500/8"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
            {title}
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
            {flat
              ? "$0.00"
              : `${total > 0 ? "+" : "-"}$${Math.abs(total).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </p>
        </div>
        <div className="text-right text-[10px] text-muted tabular-nums">
          <p>
            Realized{" "}
            <span className="font-semibold text-foreground/80">
              {realized >= 0 ? "+" : ""}
              ${realized.toFixed(2)}
            </span>
          </p>
          <p className="mt-0.5">
            Open{" "}
            <span className="font-semibold text-foreground/80">
              {unrealized >= 0 ? "+" : ""}
              ${unrealized.toFixed(2)}
            </span>
          </p>
          <p className="mt-0.5 text-muted/70">
            {closedCount} closed · {openCount} open
          </p>
        </div>
      </div>

      {negative && (
        <p
          className="mt-2.5 border-t border-loss-500/15 pt-2 text-[11px] leading-relaxed text-loss-500/90"
          dir="rtl"
        >
          در سیگنال‌های بعدی اول ضرر را جبران کنید و بعد سود کنید.
        </p>
      )}
    </div>
  );
}
