"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { fetchMyBets, getAnonymousUserId, cancelBet, setAutoSubscription, stopAutoSubscription, fetchMyAutoSubscriptions } from "@/lib/bets";
import { fetchActiveSignals, type AutotradeSignal } from "@/lib/signals";
import { Button } from "@/components/ui";
import TimeframeTab from "@/components/signals/TimeframeTab";
import { useTimeframe } from "@/lib/timeframe-store";
import { useSignalEvents } from "@/lib/useSignalEvents";
import type { Account, AutoSubscription, Bet } from "@/lib/types";

const LEVERAGE_PRESETS = [1, 2, 3, 5, 10, 20, 50, 75, 100];

export default function BetPanel({
  account,
  externalUserId,
}: {
  account?: Account | null;
  externalUserId?: string | null;
}) {
  const [bets, setBets] = useState<Bet[]>([]);
  const [amount, setAmount] = useState<string>("10");
  const [leverage, setLeverage] = useState<number>(1);
  const [resolution, setResolution] = useTimeframe();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [showAccountTip, setShowAccountTip] = useState(false);
  const [autoOn, setAutoOn] = useState<Record<string, boolean>>({});
  const [autoLoading, setAutoLoading] = useState(false);
  const { alarms } = useSignalEvents();

  const currentAlarm = alarms.find((a) => a.resolution === resolution);

  const balance = account ? Number(account.balance) : null;
  const frozenBalance = account ? Number(account.frozenBalance ?? 0) : null;

  const userId = useMemo(
    () => externalUserId ?? getAnonymousUserId(),
    [externalUserId],
  );

  const loadBets = useCallback(async () => {
    try {
      const data = await fetchMyBets(userId);
      setBets(data);
    } catch {
      // silent
    }
  }, [userId]);

  useEffect(() => {
    loadBets();
    const interval = setInterval(loadBets, 10000);
    return () => clearInterval(interval);
  }, [loadBets]);

  useEffect(() => {
    const load = async () => {
      try {
        const s = await fetchActiveSignals();
        setSignals(s);
      } catch {
        // silent
      }
    };
    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, []);

  // ─── Auto subscriptions ───
  useEffect(() => {
    if (!account) return; // only for logged-in users with an account
    const load = async () => {
      try {
        const subs = await fetchMyAutoSubscriptions();
        const map: Record<string, boolean> = {};
        for (const s of subs) {
          if (s.status === "ACTIVE") map[s.resolution] = true;
        }
        setAutoOn(map);
      } catch {
        // silent
      }
    };
    load();
  }, [account]);

  /**
   * Toggles "Start on Auto" for the currently selected timeframe using the
   * amount + leverage. Calls the auto-subscription endpoint so the backend
   * can open a trade on every matching signal (engine coded later).
   */
  const handleStartAuto = async () => {
    if (!account) {
      setError("Please log in and create an account first.");
      return;
    }

    const amountNum = parseFloat(amount);
    if (!amountNum || amountNum <= 0) {
      setError("Enter a valid amount for auto-trading.");
      return;
    }

    const isOn = !!autoOn[resolution];
    setAutoLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (isOn) {
        await stopAutoSubscription(resolution);
        setAutoOn((prev) => ({ ...prev, [resolution]: false }));
        setSuccess(`Auto-trading stopped on ${resolution}m.`);
      } else {
        console.log("[DEBUG] handleStartAuto → sending to backend:", {
          accountId: account.id,
          accountUserId: account.userId,
          resolution,
          amount: amountNum,
          leverage,
          externalUserId,
        });
        await setAutoSubscription({
          accountId: account.id,
          resolution,
          amount: amountNum,
          leverage,
        });
        setAutoOn({ [resolution]: true });
        setSuccess(
          `Auto-trading ON for ${resolution}m — trades will open automatically on every signal.`,
        );
      }
    } catch (err: any) {
      console.error("[DEBUG] handleStartAuto → ERROR:", {
        status: err?.response?.status,
        data: err?.response?.data,
        message: err?.message,
      });
      const msg = err?.response?.data?.message ?? "Failed to update auto-trading.";
      setError(msg);
    } finally {
      setAutoLoading(false);
    }
  };

  const handleCancel = async (betId: number) => {
    try {
      await cancelBet(betId);
      setSuccess("Bet cancelled — funds returned to balance.");
      loadBets();
    } catch {
      setError("Failed to cancel bet");
    }
  };

  const totalBets = bets.length;
  const wonBets = bets.filter((b) => b.status === "WON").length;
  const effectiveExposure = (parseFloat(amount) || 0) * leverage;
  const pendingBets = bets.filter((b) => b.status === "PENDING");

  const activeSignalForResolution = signals.find(
    (s) => s.resolution === resolution && s.status === "ACTIVE",
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between mt-4">
        <h3 className="text-sm font-semibold text-foreground">Bet on Next Position</h3>
        <span className="text-[10px] text-muted">
          {totalBets} bets &middot; {wonBets} won
        </span>
      </div>

      {/* Balance indicator */}
      {account && (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-sunken px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wide text-muted">Available</span>
            <span className="text-xs font-semibold text-foreground tabular">
              ${Number(balance).toLocaleString()} {account.currency}
            </span>
          </div>
          {frozenBalance != null && frozenBalance > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wide text-muted">Frozen</span>
              <span className="text-xs font-semibold text-warn-500 tabular">
                ${Number(frozenBalance).toLocaleString()} {account.currency}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Resolution selector */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] uppercase tracking-wide text-muted">Timeframe</span>
        <div className="flex items-center gap-2">
          <TimeframeTab
            label="5m"
            active={resolution === "5"}
            signal={signals.find((s) => s.resolution === "5" && s.status === "ACTIVE")}
            onClick={() => setResolution("5")}
          />
          <TimeframeTab
            label="30m"
            active={resolution === "30"}
            signal={signals.find((s) => s.resolution === "30" && s.status === "ACTIVE")}
            onClick={() => setResolution("30")}
          />
        </div>
        {Object.values(autoOn).some(Boolean) && (
          <p className="text-[10px] text-brand-500">
            Auto-trading ON ({Object.keys(autoOn).filter((k) => autoOn[k]).join(", ")}m) — trades open on every signal.
          </p>
        )}
      </div>

      {/* Alarm banner — forming candle color change detected */}
      {currentAlarm && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 animate-pulse">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
            <span className="text-[11px] font-semibold text-amber-400">
              ALARM: Potential {currentAlarm.signalType} forming on {currentAlarm.resolution}m
            </span>
          </div>
          <p className="mt-1 text-[10px] text-amber-300/70">
            HA color changing — candle not yet closed
          </p>
        </div>
      )}

      {/* Next signal banner */}
      {/* <NextSignalBanner signal={activeSignalForResolution} resolution={resolution} /> */}

  
      {/* Amount input */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted">$</span>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            min="1"
            step="1"
            className="w-full rounded-lg bg-surface-sunken py-2 pl-7 pr-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-brand-500/30"
            placeholder="Amount"
          />
        </div>
        <div className="relative flex-1"
          onMouseEnter={() => !account && setShowAccountTip(true)}
          onMouseLeave={() => setShowAccountTip(false)}
          onFocus={() => !account && setShowAccountTip(true)}
          onBlur={() => setShowAccountTip(false)}
        >
          <Button
            onClick={handleStartAuto}
            variant="primary"
            size="md"
            loading={autoLoading}
            disabled={!account}
            fullWidth
          >
            {autoOn[resolution] ? "Stop Auto" : "Start on Auto"}
          </Button>
          {!account && showAccountTip && (
            <span className="absolute -top-11 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-3 py-2 text-xs font-medium text-background shadow-floating">
              Please log in and create an account first
              <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-foreground" />
            </span>
          )}
        </div>
      </div>

      {/* Leverage slider */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wide text-muted">Leverage</span>
          <span className="text-xs font-bold text-brand-600 tabular">{leverage}x</span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          step={1}
          value={leverage}
          onChange={(e) => setLeverage(Number(e.target.value))}
          className="leverage-slider w-full accent-brand-500"
        />
        <div className="flex justify-between gap-1">
          {LEVERAGE_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setLeverage(p)}
              className={`flex-1 rounded py-0.5 text-[9px] font-medium tabular transition-colors ${
                leverage === p
                  ? "bg-brand-500 text-white"
                  : "bg-surface-sunken text-muted hover:bg-brand-500/10 hover:text-brand-600"
              }`}
            >
              {p}x
            </button>
          ))}
        </div>
        {effectiveExposure > 0 && (
          <div className="flex items-center justify-between rounded-lg bg-brand-500/5 px-3 py-1.5">
            <span className="text-[10px] text-muted">To freeze</span>
            <span className="text-xs font-semibold text-brand-600 tabular">
              ${effectiveExposure.toLocaleString()}
            </span>
          </div>
        )}
      </div>

      {error && <p className="text-[11px] text-loss-500">{error}</p>}
      {success && <p className="text-[11px] text-profit-500">{success}</p>}

      {/* Pending bets (waiting for signal) */}
      {pendingBets.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-[10px] font-medium text-warn-500">
            Pending — waiting for signal ({pendingBets.length})
          </p>
          <div className="max-h-24 overflow-y-auto rounded-lg bg-surface-sunken scroll-thin">
            {pendingBets.map((bet) => (
              <div
                key={bet.id}
                className="flex items-center justify-between px-3 py-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-medium text-foreground tabular">
                    #{bet.id}
                  </span>
                  <span className="text-[10px] text-muted tabular">
                    ${Number(bet.amount).toLocaleString()} × {bet.leverage ?? 1}x
                  </span>
                  <span className="rounded bg-warn-500/10 px-1 py-0.5 text-[8px] font-bold text-warn-500">
                    {bet.resolution ?? "30"}m
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCancel(bet.id)}
                  className="rounded px-1.5 py-0.5 text-[9px] font-medium text-loss-500 transition-colors hover:bg-loss-500/10"
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent resolved bets */}
      {bets.filter((b) => b.status !== "PENDING").length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-[10px] font-medium text-muted">Recent Bets</p>
          <div className="max-h-32 overflow-y-auto rounded-lg bg-surface-sunken scroll-thin">
            {bets
              .filter((b) => b.status !== "PENDING")
              .slice(0, 10)
              .map((bet) => (
                <div
                  key={bet.id}
                  className="flex items-center justify-between px-3 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted tabular">
                      ${Number(bet.amount).toLocaleString()}
                    </span>
                    <span className="rounded bg-surface px-1 py-0.5 text-[8px] font-medium text-muted">
                      {bet.resolution ?? "30"}m
                    </span>
                    {bet.pnlPercentage != null && (
                      <span
                        className={`text-[10px] font-bold tabular ${
                          Number(bet.pnlPercentage) >= 0 ? "text-profit-500" : "text-loss-500"
                        }`}
                      >
                        {Number(bet.pnlPercentage) >= 0 ? "+" : ""}
                        {Number(bet.pnlPercentage).toFixed(2)}%
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-medium ${
                      bet.status === "WON"
                        ? "text-profit-500"
                        : bet.status === "LOST"
                          ? "text-loss-500"
                          : bet.status === "OPEN"
                            ? "text-brand-600"
                            : "text-muted"
                    }`}
                  >
                    {bet.status}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────── Next Signal Banner ─────────────── */

function NextSignalBanner({
  signal,
  resolution,
}: {
  signal: AutotradeSignal | undefined;
  resolution: string;
}) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!signal) {
    return (
      <div className="rounded-lg border border-dashed border-white/10 bg-surface-sunken px-3 py-3 text-center">
        <p className="text-[11px] text-muted">
          No active {resolution}m signal — your bet will wait for the next one
        </p>
      </div>
    );
  }

  const isBuy = signal.signalType === "BUY";
  const elapsed = now - new Date(signal.timestamp).getTime();
  const resolutionMin = parseInt(signal.resolution, 10) || 30;
  const totalMs = resolutionMin * 60 * 1000;
  const remaining = Math.max(0, totalMs - elapsed);
  const progress = Math.min(100, (elapsed / totalMs) * 100);
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);

  return (
    <div
      className={`rounded-lg border px-3 py-3 ${
        isBuy
          ? "border-profit-500/30 bg-profit-500/5"
          : "border-loss-500/30 bg-loss-500/5"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              isBuy
                ? "bg-profit-500/20 text-profit-600 dark:text-profit-400"
                : "bg-loss-500/20 text-loss-600 dark:text-loss-400"
            }`}
          >
            {signal.signalType}
          </span>
          <span className="text-xs font-semibold text-foreground">
            {signal.resolution}m Signal
          </span>
        </div>
        <span className="text-[10px] font-medium text-muted tabular">
          {mins}:{secs.toString().padStart(2, "0")}
        </span>
      </div>

      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[.06]">
        <div
          className={`h-full rounded-full transition-all duration-1000 ${
            isBuy ? "bg-profit-500" : "bg-loss-500"
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] text-muted">
        <span>
          Entry{" "}
          <span className="font-semibold text-foreground tabular">
            ${Number(signal.entryPrice).toLocaleString()}
          </span>
        </span>
        {signal.stopLoss && (
          <span>
            SL{" "}
            <span className="font-semibold text-loss-500 tabular">
              ${Number(signal.stopLoss).toLocaleString()}
            </span>
          </span>
        )}
        {signal.takeProfit && (
          <span>
            TP{" "}
            <span className="font-semibold text-profit-500 tabular">
              ${Number(signal.takeProfit).toLocaleString()}
            </span>
          </span>
        )}
        {signal.riskRewardRatio && (
          <span>
            R:R{" "}
            <span className="font-semibold text-brand-600 tabular">
              {Number(signal.riskRewardRatio).toFixed(1)}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
