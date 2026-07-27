"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  fetchMyBets,
  getAnonymousUserId,
  cancelBet,
  setAutoSubscription,
  stopAutoSubscription,
  fetchMyAutoSubscriptions,
  prepareRealAuto,
  fetchPrepareRealStatus,
} from "@/lib/bets";
import { fetchActiveSignals, type AutotradeSignal } from "@/lib/signals";
import { Button } from "@/components/ui";
import type { Account, Bet, PrepareRealStatus } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { useLivePrice } from "@/lib/useLivePrice";
import { computePositionPnl } from "@/components/TradingTerminal";

const RISK_PRESETS = [0.5, 1, 1.5, 2, 3];
const TF = "30" as const;

/**
 * Compact auto-trade ticket: timeframe + risk% (crypto lot sizing).
 * Position notional = riskUsd / (|entry−SL|/entry) so a full stop ≈ riskUsd.
 */
export default function BetPanel({
  account,
  externalUserId,
  compact = false,
}: {
  account?: Account | null;
  externalUserId?: string | null;
  /** Denser ticket for mobile / embedded rails */
  compact?: boolean;
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const markPrice = useLivePrice();
  const [bets, setBets] = useState<Bet[]>([]);
  const [riskPercent, setRiskPercent] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [autoOn, setAutoOn] = useState<Record<string, boolean>>({});
  const [autoLoading, setAutoLoading] = useState(false);
  const [prepare, setPrepare] = useState<PrepareRealStatus | null>(null);
  const preparePollRef = useRef(0);
  const autoLoadingRef = useRef(false);
  const syncGenRef = useRef(0);
  const accountKeyRef = useRef<string | null>(null);

  const tf = TF;
  const accountId = account?.id ?? null;
  const accountType = account?.type ?? null;
  const balance = account ? Number(account.balance) : null;
  const frozen = account ? Number(account.frozenBalance ?? 0) : 0;

  const userId = useMemo(
    () => externalUserId ?? getAnonymousUserId(),
    [externalUserId],
  );

  const allocatePreview = useMemo(() => {
    if (balance == null || balance <= 0) return null;
    const riskUsd = balance * (riskPercent / 100);
    return Math.min(balance, riskUsd * 10);
  }, [balance, riskPercent]);

  /** Already prepared on exchange — can re-arm Auto even if ledger available is 0 (margin frozen in open trade). */
  const canReArmReady =
    accountType === "real" &&
    prepare?.status === "ready" &&
    Number(prepare.creditedUsd ?? 0) > 0;

  const loadBets = useCallback(async () => {
    try {
      setBets(await fetchMyBets(userId));
    } catch {
      /* silent */
    }
  }, [userId]);

  const pollPrepareUntilDone = useCallback(
    async (pollAccountId: number, resolution: string) => {
      const token = ++preparePollRef.current;
      setAutoLoading(true);
      try {
        for (let i = 0; i < 90; i++) {
          if (token !== preparePollRef.current) return;
          const status = await fetchPrepareRealStatus({
            accountId: pollAccountId,
            resolution,
          });
          setPrepare(status);
          if (status.status === "ready") {
            setAutoOn((prev) => ({
              ...prev,
              [resolution]: !!status.autoActive,
            }));
            setSuccess(t(lang, "trade.successPrepared"));
            setError(null);
            return;
          }
          if (status.status === "failed") {
            setError(status.error || t(lang, "trade.prepareFailed"));
            setAutoOn((prev) => ({ ...prev, [resolution]: false }));
            return;
          }
          await new Promise((r) => setTimeout(r, 2_500));
        }
        setError(t(lang, "trade.prepareFailed"));
      } catch {
        setError(t(lang, "trade.prepareFailed"));
      } finally {
        if (token === preparePollRef.current) setAutoLoading(false);
      }
    },
    [lang],
  );

  /** Pull Start Auto / prepare state from server (keeps admin ↔ dashboard in sync). */
  const syncAutoState = useCallback(async () => {
    if (accountId == null || accountType == null) return;
    const gen = ++syncGenRef.current;
    try {
      const subs = await fetchMyAutoSubscriptions();
      if (gen !== syncGenRef.current) return;

      const map: Record<string, boolean> = {};
      let riskForTf: number | null = null;
      let preparingThisTf = false;
      let matchedTf = false;

      for (const s of subs) {
        if (Number(s.accountId) !== Number(accountId)) continue;
        const active = String(s.status).toUpperCase() === "ACTIVE";

        if (accountType === "real") {
          if (String(s.resolution) === tf) {
            matchedTf = true;
            setPrepare({
              status: s.prepareStatus ?? "idle",
              allocateUsd:
                s.allocateUsd != null ? Number(s.allocateUsd) : null,
              creditedUsd:
                s.creditedUsd != null ? Number(s.creditedUsd) : null,
              feeUsd: s.feeUsd != null ? Number(s.feeUsd) : null,
              error: s.prepareError ?? null,
              autoActive: active,
              preparedAt: s.preparedAt ?? null,
              riskPercent:
                s.riskPercent != null ? Number(s.riskPercent) : null,
            });
            if (s.prepareStatus === "preparing") preparingThisTf = true;
          }
          if (active) map[String(s.resolution)] = true;
        } else if (active) {
          map[String(s.resolution)] = true;
        }

        if (String(s.resolution) === tf && s.riskPercent != null) {
          riskForTf = Number(s.riskPercent);
        }
      }

      if (gen !== syncGenRef.current) return;

      // Real TF row missing → idle prepare (do not leave stale green box from another account).
      if (accountType === "real" && !matchedTf) {
        setPrepare(null);
      }

      setAutoOn(map);

      if (!autoLoadingRef.current && riskForTf != null && riskForTf > 0) {
        setRiskPercent(riskForTf);
      }

      if (
        preparingThisTf &&
        accountType === "real" &&
        !autoLoadingRef.current
      ) {
        void pollPrepareUntilDone(accountId, tf);
      }
    } catch {
      /* silent — keep last known UI */
    }
  }, [accountId, accountType, tf, pollPrepareUntilDone]);

  const syncAutoStateRef = useRef(syncAutoState);
  syncAutoStateRef.current = syncAutoState;

  useEffect(() => {
    autoLoadingRef.current = autoLoading;
  }, [autoLoading]);

  useEffect(() => {
    loadBets();
    const id = setInterval(loadBets, 10_000);
    return () => clearInterval(id);
  }, [loadBets]);

  useEffect(() => {
    const load = async () => {
      try {
        setSignals(await fetchActiveSignals());
      } catch {
        /* silent */
      }
    };
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, []);

  // Reset ticket UI only when the account identity changes — never on sync
  // callback identity churn (that caused the green "ready" box to flicker).
  useEffect(() => {
    const key =
      accountId == null || accountType == null
        ? null
        : `${accountId}:${accountType}`;

    if (key !== accountKeyRef.current) {
      accountKeyRef.current = key;
      syncGenRef.current += 1;
      preparePollRef.current += 1;
      setAutoOn({});
      setRiskPercent(1);
      setError(null);
      setSuccess(null);
      setPrepare(null);
      setAutoLoading(false);
    }

    if (accountId == null || accountType == null) return;

    void syncAutoStateRef.current();
    const id = setInterval(() => void syncAutoStateRef.current(), 4_000);
    return () => clearInterval(id);
  }, [accountId, accountType, tf]);

  const activeSignal = signals.find(
    (s) => s.resolution === tf && s.status === "ACTIVE",
  );

  const sizingPreview = useMemo(() => {
    if (balance == null || balance <= 0) return null;
    const riskUsd = balance * (riskPercent / 100);
    const entry = activeSignal?.entryPrice
      ? Number(activeSignal.entryPrice)
      : null;
    const sl = activeSignal?.stopLoss ? Number(activeSignal.stopLoss) : null;
    if (entry == null || sl == null || entry <= 0) {
      return {
        riskUsd,
        notional: null as number | null,
        rDistPct: null as number | null,
      };
    }
    const riskDist = Math.abs(entry - sl);
    if (riskDist <= 0) {
      return { riskUsd, notional: null, rDistPct: null };
    }
    const notional = Math.min(balance, riskUsd * (entry / riskDist));
    return {
      riskUsd,
      notional,
      rDistPct: (riskDist / entry) * 100,
    };
  }, [balance, riskPercent, activeSignal]);

  const MIN_AUTO_BALANCE = 100;
  const isAutoOn = !!autoOn[tf] || !!prepare?.autoActive;
  const isPreparing = prepare?.status === "preparing" || autoLoading;

  const handleStartAuto = async () => {
    if (!account) {
      setError(t(lang, "trade.errLogin"));
      return;
    }
    if (!(riskPercent > 0) || riskPercent > 10) {
      setError(t(lang, "trade.errRiskRange"));
      return;
    }

    const isOn = isAutoOn;
    setAutoLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (isOn) {
        preparePollRef.current += 1;
        await stopAutoSubscription(tf);
        setAutoOn((prev) => ({ ...prev, [tf]: false }));
        setPrepare((prev) =>
          prev ? { ...prev, autoActive: false } : prev,
        );
        setSuccess(t(lang, "trade.successStopped", { tf }));
        return;
      }

      if (account.type === "real") {
        // Re-arm ready prepare even when available balance is 0 (open trade holds margin).
        if (!canReArmReady && !(allocatePreview != null && allocatePreview > 0)) {
          setError(t(lang, "trade.errAllocate"));
          return;
        }
        const started = await prepareRealAuto({
          accountId: account.id,
          resolution: tf,
          riskPercent,
        });
        setPrepare(started);
        if (started.status === "ready") {
          setAutoOn((prev) => ({ ...prev, [tf]: true }));
          setSuccess(t(lang, "trade.successPrepared"));
          return;
        }
        if (started.status === "failed") {
          setError(started.error || t(lang, "trade.prepareFailed"));
          return;
        }
        // preparing — poll
        setSuccess(t(lang, "trade.preparingAccount"));
        await pollPrepareUntilDone(account.id, tf);
        return;
      }

      if ((balance ?? 0) < MIN_AUTO_BALANCE) {
        setError(
          t(lang, "trade.errMinBalance", {
            min: MIN_AUTO_BALANCE,
            balance: Number(balance ?? 0).toFixed(2),
          }),
        );
        return;
      }
      await setAutoSubscription({
        accountId: account.id,
        resolution: tf,
        riskPercent,
      });
      setAutoOn((prev) => ({ ...prev, [tf]: true }));
      setSuccess(t(lang, "trade.successStarted", { tf, risk: riskPercent }));
      loadBets();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? t(lang, "trade.errUpdate");
      setError(Array.isArray(msg) ? msg.join(" ") : msg);
    } finally {
      setAutoLoading(false);
    }
  };

  const pendingBets = bets.filter(
    (b) =>
      b.status === "PENDING" &&
      (account == null || b.accountId == null || b.accountId === account.id),
  );
  const openBets = bets.filter(
    (b) =>
      b.status === "OPEN" &&
      (account == null || b.accountId == null || b.accountId === account.id),
  );
  const liveOpen = openBets[0] ?? null;
  const livePnl = liveOpen
    ? computePositionPnl(liveOpen, markPrice)
    : null;

  const activeDir = activeSignal?.signalType;
  const isReady =
    accountType === "real" && prepare?.status === "ready" && isAutoOn;
  const waitingSignal = isReady && !liveOpen;

  const startDisabled =
    !account ||
    (isPreparing && !isAutoOn) ||
    (!isAutoOn &&
      account.type === "demo" &&
      Number(account.balance) < MIN_AUTO_BALANCE) ||
    (!isAutoOn &&
      account.type === "real" &&
      !canReArmReady &&
      !(allocatePreview != null && allocatePreview > 0));

  return (
    <div className={`flex flex-col ${compact ? "gap-2" : "gap-3"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[12px] font-semibold text-foreground">
            {t(lang, "trade.autoTrade")}
          </h3>
          <span className="text-[10px] text-muted">BTC</span>
        </div>
        {activeDir && (
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
              activeDir === "BUY"
                ? "bg-profit-500/15 text-profit-500"
                : "bg-loss-500/15 text-loss-500"
            }`}
          >
            {activeDir}
          </span>
        )}
      </div>

      {compact && account && (
        <div className="rounded-lg bg-surface-sunken/70 px-2.5 py-2">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted">{t(lang, "trade.available")}</span>
            <span className="font-semibold tabular-nums text-foreground">
              ${Number(balance ?? 0).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
          {frozen > 0 && (
            <div className="mt-1 flex items-center justify-between text-[12px]">
              <span className="font-medium text-amber-500">
                {t(lang, "trade.frozenLabel")}
              </span>
              <span className="font-semibold tabular-nums text-amber-400">
                ${frozen.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {!compact && account && (
        <div className="flex items-center justify-between rounded-lg bg-surface-sunken/70 px-3 py-2 text-[12px]">
          <span className="text-muted">{t(lang, "trade.available")}</span>
          <span className="font-semibold tabular-nums text-foreground">
            ${Number(balance).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
            {frozen > 0 && (
              <span className="ms-2 font-semibold text-amber-500">
                · {t(lang, "trade.frozenLabel")} $
                {frozen.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            )}
          </span>
        </div>
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-muted">
            {t(lang, "trade.riskPerTrade")}
          </span>
          <span className="text-[11px] font-bold tabular-nums text-brand-500">
            {riskPercent}%
            {sizingPreview ? (
              <span className="ms-1 font-medium text-muted">
                · ${sizingPreview.riskUsd.toFixed(0)}
              </span>
            ) : null}
          </span>
        </div>
        <div className="flex gap-1">
          {RISK_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setRiskPercent(p)}
              disabled={isPreparing}
              className={`flex-1 rounded-md py-1.5 text-[10px] font-semibold tabular-nums transition ${
                riskPercent === p
                  ? "bg-brand-500 text-[#09090b]"
                  : "bg-surface-sunken text-muted hover:text-foreground"
              }`}
            >
              {p}%
            </button>
          ))}
        </div>
        {!compact && (
          <input
            type="range"
            min={0.25}
            max={5}
            step={0.25}
            value={riskPercent}
            disabled={isPreparing}
            onChange={(e) => setRiskPercent(Number(e.target.value))}
            className="leverage-slider w-full accent-brand-500"
          />
        )}
      </div>

      {!compact && sizingPreview && account?.type !== "real" && (
        <div className="space-y-1 rounded-lg bg-surface-sunken/60 px-3 py-2 text-[10px] text-muted">
          {sizingPreview.notional != null && sizingPreview.rDistPct != null ? (
            <>
              <div className="flex justify-between">
                <span>{t(lang, "trade.slDistance")}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {sizingPreview.rDistPct.toFixed(2)}% (= 1R)
                </span>
              </div>
              <div className="flex justify-between">
                <span>{t(lang, "trade.estNotional")}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  $
                  {sizingPreview.notional.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}
                </span>
              </div>
            </>
          ) : (
            <p className="text-muted/80" dir={dir}>
              {t(lang, "trade.sizingHint")}
            </p>
          )}
        </div>
      )}

      {account?.type === "real" && allocatePreview != null && !isReady && (
        <p className="text-[10px] text-muted" dir={dir}>
          {t(lang, "trade.allocateHint", {
            amount: allocatePreview.toFixed(2),
          })}
        </p>
      )}

      {account?.type === "real" && prepare?.status === "preparing" && (
        <div
          className="rounded-lg border border-brand-500/25 bg-brand-500/5 px-2.5 py-2 text-[10px] leading-relaxed text-brand-500"
          dir={dir}
        >
          {t(lang, "trade.preparingAccount")}
        </div>
      )}

      {account?.type === "real" && prepare?.status === "ready" && (
        <div
          className="space-y-1 rounded-lg border border-profit-500/25 bg-profit-500/5 px-2.5 py-2 text-[10px]"
          dir={dir}
        >
          <div className="font-semibold text-profit-500">
            {t(lang, "trade.readyToTrade")}
          </div>
          <div className="flex justify-between text-muted">
            <span>{t(lang, "trade.allocateLabel")}</span>
            <span className="tabular-nums text-foreground">
              ${Number(prepare.allocateUsd ?? 0).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-muted">
            <span>{t(lang, "trade.creditedLabel")}</span>
            <span className="tabular-nums text-foreground">
              ${Number(prepare.creditedUsd ?? 0).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-muted">
            <span>{t(lang, "trade.feeLabel")}</span>
            <span className="tabular-nums text-foreground">
              ${Number(prepare.feeUsd ?? 0).toFixed(4)}
            </span>
          </div>
          {waitingSignal && (
            <p className="pt-1 text-brand-500">
              {t(lang, "trade.waitingNextSignal")}
            </p>
          )}
          {canReArmReady && !isAutoOn && (
            <p className="pt-1 text-amber-500">
              {t(lang, "trade.pressStartToArm")}
            </p>
          )}
        </div>
      )}

      {liveOpen && livePnl?.usd != null && (
        <div
          className="space-y-1 rounded-lg border border-border/60 bg-surface-sunken/50 px-2.5 py-2 text-[10px]"
          dir={dir}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">
              {t(lang, "trade.livePosition")}
            </span>
            <span
              className={`font-bold tabular-nums ${
                liveOpen.betDirection === "BUY"
                  ? "text-profit-500"
                  : "text-loss-500"
              }`}
            >
              {liveOpen.betDirection}
            </span>
          </div>
          <div className="flex justify-between text-muted">
            <span>{t(lang, "trade.livePnl")}</span>
            <span
              className={`font-semibold tabular-nums ${
                livePnl.usd >= 0 ? "text-profit-500" : "text-loss-500"
              }`}
            >
              {livePnl.usd >= 0 ? "+" : ""}${livePnl.usd.toFixed(2)}
              {livePnl.roePct != null && (
                <span className="ms-1 text-muted">
                  ({livePnl.roePct >= 0 ? "+" : ""}
                  {livePnl.roePct.toFixed(1)}%)
                </span>
              )}
            </span>
          </div>
        </div>
      )}

      <Button
        onClick={handleStartAuto}
        variant={isAutoOn ? "danger" : "primary"}
        size={compact ? "sm" : "md"}
        loading={isPreparing && !isAutoOn}
        disabled={startDisabled}
        className="w-full"
      >
        {prepare?.status === "preparing" && !isAutoOn
          ? t(lang, "trade.preparingAccountShort")
          : isAutoOn
            ? t(lang, "trade.stopAuto")
            : t(lang, "trade.startAuto")}
      </Button>
      {accountType === "real" && (
        <p
          className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 text-[10px] leading-relaxed text-amber-500/95"
          dir={dir}
        >
          {t(lang, "trade.realCustodialNote")}
        </p>
      )}
      {accountType === "demo" &&
        !isAutoOn &&
        Number(account?.balance) < 100 && (
          <p className="text-[10px] text-amber-500" dir={dir}>
            {t(lang, "trade.minBalanceHint")}
          </p>
        )}

      {error && (
        <p className="text-[11px] text-loss-500" dir={dir}>
          {error}
        </p>
      )}
      {success && (
        <p className="text-[11px] text-profit-500" dir={dir}>
          {success}
        </p>
      )}

      {pendingBets.length > 0 && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-2 py-1.5">
          <div className="max-h-14 space-y-1 overflow-y-auto scroll-thin">
            {pendingBets.slice(0, 3).map((bet) => (
              <div
                key={bet.id}
                className="flex items-center justify-between text-[10px]"
              >
                <span className="tabular-nums text-muted">
                  {t(lang, "trade.riskLine", {
                    amount: Number(bet.amount),
                    tf: bet.resolution,
                  })}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await cancelBet(bet.id);
                      loadBets();
                    } catch {
                      setError(t(lang, "trade.errCancel"));
                    }
                  }}
                  className="font-semibold text-loss-500 hover:underline"
                >
                  {t(lang, "trade.cancel")}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
