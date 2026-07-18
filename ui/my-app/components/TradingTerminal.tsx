"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  fetchActiveBets,
  fetchOpenBets,
  fetchMyBets,
  getAnonymousUserId,
  cancelBet,
  closeBet,
  closeAllBets,
} from "@/lib/bets";
import { LoadingState, Badge } from "@/components/ui";
import { useSignalEvents } from "@/lib/useSignalEvents";
import type { Bet } from "@/lib/types";

type Tab = "open" | "history";

export type TerminalProfile = {
  id: number;
  role?: { name: string; slug: string } | null;
} | null;

function computePnl(bet: Bet, currentPrice: number | null) {
  const entry = bet.entryPrice ? Number(bet.entryPrice) : null;
  const amount = Number(bet.amount);
  if (!entry || !currentPrice) return { pct: null, usd: null };
  const pct =
    bet.betDirection === "BUY"
      ? ((currentPrice - entry) / entry) * 100
      : ((entry - currentPrice) / entry) * 100;
  return { pct, usd: (pct / 100) * amount };
}

export default function TradingTerminal({
  currentPrice,
  profile,
}: {
  currentPrice: number | null;
  profile?: TerminalProfile;
}) {
  const [tab, setTab] = useState<Tab>("open");
  const [pendingBets, setPendingBets] = useState<Bet[]>([]);
  const [openBets, setOpenBets] = useState<Bet[]>([]);
  const [historyBets, setHistoryBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const { betOpeneds } = useSignalEvents();

  // The bet identity this terminal manages: logged-in users map to "u:<id>",
  // anonymous visitors use the localStorage id. Either way, the backend only
  // ever returns this caller's own bets.
  const myUserId = useMemo(
    () => (profile ? `u:${profile.id}` : getAnonymousUserId()),
    [profile],
  );

  const isAdmin = profile?.role?.slug === "admin";

  const loadOpen = useCallback(async () => {
    try {
      const [pending, open] = await Promise.all([
        fetchActiveBets(myUserId),
        fetchOpenBets(myUserId),
      ]);
      setPendingBets(pending);
      setOpenBets(open);
    } catch (err) {
      console.error("Failed to fetch bets:", err);
    }
  }, [myUserId]);

  const loadHistory = useCallback(async () => {
    try {
      const all = await fetchMyBets(myUserId);
      setHistoryBets(
        all.filter((b) => ["WON", "LOST", "CANCELLED"].includes(b.status)),
      );
    } catch (err) {
      console.error("Failed to fetch history:", err);
    }
  }, [myUserId]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([loadOpen(), loadHistory()]);
      setLoading(false);
    };
    init();
    const interval = setInterval(() => {
      loadOpen();
      loadHistory();
    }, 5000);
    return () => clearInterval(interval);
  }, [loadOpen, loadHistory]);

  // Auto-refresh when a bet-opened event arrives for this user
  const betOpenedCountRef = useRef(0);
  useEffect(() => {
    if (betOpeneds.length > betOpenedCountRef.current) {
      betOpenedCountRef.current = betOpeneds.length;
      loadOpen();
      loadHistory();
    }
  }, [betOpeneds, loadOpen, loadHistory]);

  const handleCancel = async (betId: number) => {
    setActionLoading(betId);
    try {
      await cancelBet(betId);
      await loadOpen();
    } catch (err) {
      console.error("Failed to cancel bet:", err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleClose = async (betId: number, targetUserId: string) => {
    setActionLoading(betId);
    try {
      await closeBet(betId, targetUserId);
      await Promise.all([loadOpen(), loadHistory()]);
    } catch (err) {
      console.error("Failed to close bet:", err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleCloseAll = async () => {
    setActionLoading(-1); // -1 = close-all in progress
    try {
      await closeAllBets(myUserId);
      await Promise.all([loadOpen(), loadHistory()]);
    } catch (err) {
      console.error("Failed to close all bets:", err);
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) return <LoadingState label="Loading terminal…" />;

  const openCount = pendingBets.length + openBets.length;

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
        <svg
          className="h-4 w-4 text-brand-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
          />
        </svg>
        <span className="text-xs font-semibold text-foreground">Trading Terminal </span>
        </div>
      
       
       
       
       
        <button
          onClick={handleCloseAll}
          disabled={actionLoading === -1 || openCount === 0}
          className="group inline-flex items-center gap-1.5 rounded-lg border border-loss-500/20 bg-loss-500/5 px-2.5 py-1 text-[11px] font-semibold text-loss-600 transition-all hover:bg-loss-500/10 hover:border-loss-500/30 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-loss-500/5 disabled:active:scale-100 dark:text-loss-400"
        >
          <svg
            className="h-3 w-3 transition-transform group-hover:rotate-90"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
          {actionLoading === -1 ? "closing…" : "close all positions"}
        </button>
       
      </div>

      {/* Tabs */}
      <div className="flex gap-1">
        <button
          onClick={() => setTab("open")}
          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all ${
            tab === "open"
              ? "bg-brand-500/10 text-brand-600 dark:text-brand-400"
              : "text-muted hover:text-foreground"
          }`}
        >
          Open Positions
          {openCount > 0 && (
            <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500/20 px-1 text-[9px] font-bold tabular">
              {openCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab("history")}
          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all ${
            tab === "history"
              ? "bg-brand-500/10 text-brand-600 dark:text-brand-400"
              : "text-muted hover:text-foreground"
          }`}
        >
          History
          {historyBets.length > 0 && (
            <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-muted/20 px-1 text-[9px] font-bold tabular">
              {historyBets.length}
            </span>
          )}
        </button>
      </div>

      {/* Tab content */}
      <div className="rounded-lg border border-border-subtle bg-surface">
        <div className="max-h-[240px] overflow-y-auto scroll-thin">
          {tab === "open" ? (
            openCount === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-muted">No open positions</div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {openBets.map((bet) => (
                  <OpenPositionRow
                    key={bet.id}
                    bet={bet}
                    currentPrice={currentPrice}
                    owned={bet.userId === myUserId || isAdmin}
                    actionLoading={actionLoading === bet.id}
                    onClose={() => handleClose(bet.id, bet.userId)}
                  />
                ))}
                {pendingBets.map((bet) => (
                  <PendingPositionRow
                    key={bet.id}
                    bet={bet}
                    owned={bet.userId === myUserId || isAdmin}
                    actionLoading={actionLoading === bet.id}
                    onCancel={() => handleCancel(bet.id)}
                  />
                ))}
              </div>
            )
          ) : historyBets.length === 0 ? (
            <div className="px-3 py-4 text-center text-[11px] text-muted">No history yet</div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {historyBets.map((bet) => (
                <HistoryRow key={bet.id} bet={bet} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PendingPositionRow({
  bet,
  actionLoading,
  owned,
  onCancel,
}: {
  bet: Bet;
  actionLoading: boolean;
  owned: boolean;
  onCancel: () => void;
}) {
  const isBuy = bet.betDirection === "BUY";

  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-warn-500/15">
        <svg className="h-3.5 w-3.5 text-warn-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[11px] font-bold ${
              isBuy ? "text-profit-600 dark:text-profit-400" : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {bet.betDirection}
          </span>
          <span className="text-[11px] font-semibold text-foreground tabular">
            ${Number(bet.amount).toLocaleString()}
          </span>
          <Badge tone="warn" className="ml-auto">Pending</Badge>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {bet.entryPrice && (
            <span className="text-[10px] text-muted tabular">
              Entry ${Number(bet.entryPrice).toLocaleString()}
            </span>
          )}
        </div>
      </div>
      {owned && (
        <button
          onClick={onCancel}
          disabled={actionLoading}
          className="shrink-0 rounded-lg bg-loss-500/10 px-2.5 py-1.5 text-[10px] font-bold text-loss-600 transition-colors hover:bg-loss-500/20 disabled:opacity-50 dark:text-loss-400"
        >
          {actionLoading ? "…" : "Cancel"}
        </button>
      )}
    </div>
  );
}

function OpenPositionRow({
  bet,
  currentPrice,
  actionLoading,
  owned,
  onClose,
}: {
  bet: Bet;
  currentPrice: number | null;
  actionLoading: boolean;
  owned: boolean;
  onClose: () => void;
}) {
  const entry = bet.entryPrice ? Number(bet.entryPrice) : null;
  const amount = Number(bet.amount);
  const isBuy = bet.betDirection === "BUY";
  const { pct: pnlPct, usd: pnlUsd } = computePnl(bet, currentPrice);
  const isProfit = pnlPct !== null && pnlPct >= 0;

  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      {/* Direction icon */}
      <div
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
          isBuy ? "bg-profit-500/15" : "bg-loss-500/15"
        }`}
      >
        {isBuy ? (
          <svg className="h-3.5 w-3.5 text-profit-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
          </svg>
        ) : (
          <svg className="h-3.5 w-3.5 text-loss-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[11px] font-bold ${
              isBuy ? "text-profit-600 dark:text-profit-400" : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {bet.betDirection}
          </span>
          <span className="text-[11px] font-semibold text-foreground tabular">
            ${amount.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {entry && (
            <span className="text-[10px] text-muted tabular">
              Entry ${entry.toLocaleString()}
            </span>
          )}
          {currentPrice && (
            <>
              <span className="text-[10px] text-muted/50">→</span>
              <span className="text-[10px] font-medium text-foreground tabular">
                ${currentPrice.toLocaleString()}
              </span>
            </>
          )}
        </div>
      </div>

      {/* PnL — the hero */}
      <div className="flex flex-col items-end gap-0.5">
        {pnlPct !== null && (
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular ${
              isProfit
                ? "bg-profit-500/15 text-profit-600 dark:text-profit-400"
                : "bg-loss-500/15 text-loss-600 dark:text-loss-400"
            }`}
          >
            {isProfit ? "+" : ""}
            {pnlPct.toFixed(2)}%
          </span>
        )}
        {pnlUsd !== null && (
          <span
            className={`text-[12px] font-bold tabular ${
              isProfit
                ? "text-profit-600 dark:text-profit-400"
                : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {isProfit ? "+" : ""}${Math.abs(pnlUsd).toFixed(2)}
          </span>
        )}
      </div>

      {/* Close */}
      {owned && (
        <button
          onClick={onClose}
          disabled={actionLoading}
          className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition-colors disabled:opacity-50 ${
            isProfit
              ? "bg-profit-500/10 text-profit-600 hover:bg-profit-500/20 dark:text-profit-400"
              : "bg-loss-500/10 text-loss-600 hover:bg-loss-500/20 dark:text-loss-400"
          }`}
        >
          {actionLoading ? "…" : "Close"}
        </button>
      )}
    </div>
  );
}

function HistoryRow({ bet }: { bet: Bet }) {
  const isWin = bet.status === "WON";
  const isLost = bet.status === "LOST";
  const statusConfig: Record<string, { label: string; tone: "profit" | "loss" | "neutral"; icon: string }> = {
    WON: { label: "Won", tone: "profit", icon: "W" },
    LOST: { label: "Lost", tone: "loss", icon: "L" },
    CANCELLED: { label: "Cancelled", tone: "neutral", icon: "C" },
  };
  const cfg = statusConfig[bet.status] ?? statusConfig.CANCELLED;
  const pnl = bet.pnlPercentage != null ? Number(bet.pnlPercentage) : null;
  const pnlUsd = pnl != null ? (pnl / 100) * Number(bet.amount) : null;
  const isProfit = pnl !== null && pnl >= 0;

  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
    
      <div
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[9px] font-bold ${
          isWin
            ? "bg-profit-500/15 text-profit-600 dark:text-profit-400"
            : isLost
              ? "bg-loss-500/15 text-loss-600 dark:text-loss-400"
              : "bg-muted/10 text-muted"
        }`}
      >
        {cfg.icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[11px] font-bold ${
              bet.betDirection === "BUY"
                ? "text-profit-600 dark:text-profit-400"
                : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {bet.betDirection}
          </span>
          <span className="text-[11px] font-semibold text-foreground tabular">
            ${Number(bet.amount).toLocaleString()}
          </span>
          <Badge tone={cfg.tone} className="ml-auto">{cfg.label}</Badge>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {bet.entryPrice && (
            <span className="text-[10px] text-muted tabular">
              Entry ${Number(bet.entryPrice).toLocaleString()}
            </span>
          )}
        </div>
      </div>
      {/* PnL */}
      <div className="flex flex-col items-end gap-0.5">
        {pnl !== null && (
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular ${
              isProfit
                ? "bg-profit-500/15 text-profit-600 dark:text-profit-400"
                : "bg-loss-500/15 text-loss-600 dark:text-loss-400"
            }`}
          >
            {isProfit ? "+" : ""}
            {pnl.toFixed(2)}%
          </span>
        )}
        {pnlUsd !== null && (
          <span
            className={`text-[12px] font-bold tabular ${
              isProfit
                ? "text-profit-600 dark:text-profit-400"
                : "text-loss-600 dark:text-loss-400"
            }`}
          >
            {isProfit ? "+" : ""}${Math.abs(pnlUsd).toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}
