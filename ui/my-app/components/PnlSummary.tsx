"use client";

import { useState, useEffect, useCallback } from "react";
import {
  fetchActiveBets,
  fetchOpenBets,
  fetchMyBets,
  getAnonymousUserId,
} from "@/lib/bets";
import type { Bet } from "@/lib/types";

export default function PnlSummary({
  currentPrice,
}: {
  currentPrice: number | null;
}) {
  const [pendingBets, setPendingBets] = useState<Bet[]>([]);
  const [openBets, setOpenBets] = useState<Bet[]>([]);
  const [historyBets, setHistoryBets] = useState<Bet[]>([]);

  const load = useCallback(async () => {
    try {
      const userId = getAnonymousUserId();
      const [pending, open, all] = await Promise.all([
        fetchActiveBets(),
        fetchOpenBets(),
        fetchMyBets(userId),
      ]);
      setPendingBets(pending);
      setOpenBets(open);
      setHistoryBets(
        all.filter((b) => ["WON", "LOST", "CANCELLED"].includes(b.status)),
      );
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, [load]);

  // Aggregate PnL
  const openPnlUsd = openBets.reduce((sum, b) => {
    const entry = b.entryPrice ? Number(b.entryPrice) : null;
    const amount = Number(b.amount);
    if (!entry || !currentPrice) return sum;
    const pct =
      b.betDirection === "BUY"
        ? ((currentPrice - entry) / entry) * 100
        : ((entry - currentPrice) / entry) * 100;
    return sum + (pct / 100) * amount;
  }, 0);

  const openTotalAmount = openBets.reduce((s, b) => s + Number(b.amount), 0);
  const openPnlPct = openTotalAmount > 0 ? (openPnlUsd / openTotalAmount) * 100 : 0;

  const historyPnlUsd = historyBets.reduce(
    (sum, b) =>
      sum +
      (b.pnlPercentage != null
        ? (Number(b.pnlPercentage) / 100) * Number(b.amount)
        : 0),
    0,
  );

  const totalPnlUsd = openPnlUsd + historyPnlUsd;
  const totalIsProfit = totalPnlUsd >= 0;
  const openIsProfit = openPnlUsd >= 0;

  return (
    <div
      className={`rounded-xl p-4 ${
        totalIsProfit
          ? "bg-profit-500/10 border border-profit-500/20"
          : "bg-loss-500/10 border border-loss-500/20"
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-medium text-muted uppercase tracking-wider">
            Total P&L
          </p>
          <p
            className={`mt-1 text-2xl font-bold tabular ${
              totalIsProfit
                ? "text-profit-600 dark:text-profit-400"
                : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {totalIsProfit ? "+" : ""}${Math.abs(totalPnlUsd).toFixed(2)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-medium text-muted uppercase tracking-wider">
            Open P&L
          </p>
          <p
            className={`mt-1 text-lg font-bold tabular ${
              openIsProfit
                ? "text-profit-600 dark:text-profit-400"
                : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {openIsProfit ? "+" : ""}
            {Math.abs(openPnlPct).toFixed(2)}%
          </p>
          <p
            className={`text-[11px] font-semibold tabular ${
              openIsProfit
                ? "text-profit-600/70 dark:text-profit-400/70"
                : "text-loss-600/70 dark:text-loss-400/70"
            }`}
          >
            {openIsProfit ? "+" : ""}${Math.abs(openPnlUsd).toFixed(2)}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-4 border-t border-current/10 pt-2.5">
        <div>
          <span className="text-[9px] text-muted">Open</span>
          <span className="ml-1 text-[11px] font-bold text-foreground tabular">
            {openBets.length}
          </span>
        </div>
        <div>
          <span className="text-[9px] text-muted">Pending</span>
          <span className="ml-1 text-[11px] font-bold text-foreground tabular">
            {pendingBets.length}
          </span>
        </div>
        <div>
          <span className="text-[9px] text-muted">History</span>
          <span className="ml-1 text-[11px] font-bold text-foreground tabular">
            {historyBets.length}
          </span>
        </div>
        {historyPnlUsd !== 0 && (
          <div className="ml-auto">
            <span className="text-[9px] text-muted">Realized</span>
            <span
              className={`ml-1 text-[11px] font-bold tabular ${
                historyPnlUsd >= 0
                  ? "text-profit-600 dark:text-profit-400"
                  : "text-loss-600 dark:text-loss-400"
              }`}
            >
              {historyPnlUsd >= 0 ? "+" : ""}${Math.abs(historyPnlUsd).toFixed(2)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
