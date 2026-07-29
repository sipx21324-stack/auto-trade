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
  fetchAccountDepositStatus,
  fetchToobitFuturesUsdt,
  type DepositWalletStatus,
} from "@/lib/bets";
import { fetchActiveSignals, type AutotradeSignal } from "@/lib/signals";
import { Button } from "@/components/ui";
import type {
  Account,
  AutoSubscription,
  Bet,
  PrepareRealStatus,
} from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { useLivePrice } from "@/lib/useLivePrice";
import { computePositionPnl } from "@/components/TradingTerminal";

const RISK_PRESETS = [0.5, 1, 1.5, 2, 3];
const TF = "30" as const;

/** Debug snapshot: ledger + DB auto-sub + hot wallet / Toobit allocate. */
type BetPanelStatusLog = {
  at: string;
  accountId: number | null;
  accountType: string | null;
  ledger: { balance: number | null; frozen: number };
  auto: {
    started: boolean;
    riskPercent: number | null;
    resolution: string;
    status: string | null;
    prepareStatus: string | null;
  };
  /** User funds credited onto Toobit futures (from auto_subscriptions DB). */
  toobitUser: {
    allocateUsd: number | null;
    creditedUsd: number | null;
    feeUsd: number | null;
    preparedAt: string | null;
  };
  /** On-chain HD deposit wallet (before sweep to Toobit). */
  hotWalletOnChain: DepositWalletStatus | null;
  /** Shared Toobit futures wallet — only if caller is admin. */
  toobitPlatformFutures: {
    available: number;
    balance: number;
    positionMargin: number;
    unrealizedPnl: number;
  } | null;
  /** Raw DB row(s) for this account from /auto-subscriptions/mine. */
  dbRows: AutoSubscription[];
};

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
  /** Frozen snapshot for the debug panel — only updates on first load / manual refresh. */
  const [statusLog, setStatusLog] = useState<BetPanelStatusLog | null>(null);
  const [statusLogOpen, setStatusLogOpen] = useState(false);
  const [statusLogJson, setStatusLogJson] = useState("");
  const preparePollRef = useRef(0);
  const autoLoadingRef = useRef(false);
  const syncGenRef = useRef(0);
  const accountKeyRef = useRef<string | null>(null);
  const walletFetchAtRef = useRef(0);
  const hotWalletRef = useRef<DepositWalletStatus | null>(null);
  const toobitPlatformRef = useRef<BetPanelStatusLog["toobitPlatformFutures"]>(
    null,
  );
  const latestStatusRef = useRef<BetPanelStatusLog | null>(null);
  const statusLogOpenRef = useRef(false);
  const statusPinnedRef = useRef(false);

  const tf = TF;
  const accountId = account?.id ?? null;
  const accountType = account?.type ?? null;
  const balance = account ? Number(account.balance) : null;
  const frozen = account ? Number(account.frozenBalance ?? 0) : 0;
  const balanceRef = useRef(balance);
  const frozenRef = useRef(frozen);
  balanceRef.current = balance;
  frozenRef.current = frozen;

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
      const accountSubs: AutoSubscription[] = [];
      let matchedRow: AutoSubscription | null = null;

      for (const s of subs) {
        if (Number(s.accountId) !== Number(accountId)) continue;
        accountSubs.push(s);
        const active = String(s.status).toUpperCase() === "ACTIVE";

        if (accountType === "real") {
          if (String(s.resolution) === tf) {
            matchedTf = true;
            matchedRow = s;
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
          if (String(s.resolution) === tf) matchedRow = s;
        }

        if (String(s.resolution) === tf && s.riskPercent != null) {
          riskForTf = Number(s.riskPercent);
        }
      }

      if (gen !== syncGenRef.current) return;

      // Only clear prepare when we got a definitive response for this account
      // that has no TF row — never on empty list flakes (that caused green flicker).
      if (accountType === "real" && !matchedTf) {
        const sawThisAccount = subs.some(
          (s) => Number(s.accountId) === Number(accountId),
        );
        if (sawThisAccount || subs.length > 0) {
          setPrepare(null);
        }
      }

      // Empty map + empty payload is ambiguous (network/auth blip) — keep UI.
      if (Object.keys(map).length > 0 || subs.length > 0 || matchedTf) {
        setAutoOn(map);
      }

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

      // Hot wallet / Toobit platform — throttle on-chain + admin calls (~20s).
      const now = Date.now();
      if (now - walletFetchAtRef.current > 20_000) {
        walletFetchAtRef.current = now;
        if (accountType === "real") {
          const [dep, fut] = await Promise.all([
            fetchAccountDepositStatus(accountId),
            fetchToobitFuturesUsdt(),
          ]);
          if (gen !== syncGenRef.current) return;
          hotWalletRef.current = dep;
          toobitPlatformRef.current = fut;
        } else {
          hotWalletRef.current = null;
          toobitPlatformRef.current = null;
        }
      }

      const rowRisk =
        matchedRow?.riskPercent != null
          ? Number(matchedRow.riskPercent)
          : riskForTf;
      const started =
        !!map[tf] ||
        String(matchedRow?.status ?? "").toUpperCase() === "ACTIVE";

      const snap: BetPanelStatusLog = {
        at: new Date().toISOString(),
        accountId,
        accountType,
        ledger: {
          balance: balanceRef.current,
          frozen: frozenRef.current ?? 0,
        },
        auto: {
          started,
          riskPercent: rowRisk,
          resolution: tf,
          status: matchedRow?.status ?? null,
          prepareStatus: matchedRow?.prepareStatus ?? null,
        },
        toobitUser: {
          allocateUsd:
            matchedRow?.allocateUsd != null
              ? Number(matchedRow.allocateUsd)
              : null,
          creditedUsd:
            matchedRow?.creditedUsd != null
              ? Number(matchedRow.creditedUsd)
              : null,
          feeUsd:
            matchedRow?.feeUsd != null ? Number(matchedRow.feeUsd) : null,
          preparedAt: matchedRow?.preparedAt ?? null,
        },
        hotWalletOnChain: hotWalletRef.current,
        toobitPlatformFutures: toobitPlatformRef.current,
        dbRows: accountSubs,
      };
      latestStatusRef.current = snap;
      // Don't thrash the readable panel — only seed once until user hits Refresh.
      if (!statusPinnedRef.current && !statusLogOpenRef.current) {
        statusPinnedRef.current = true;
        setStatusLog(snap);
        setStatusLogJson(
          JSON.stringify(
            {
              auto: snap.auto,
              ledger: snap.ledger,
              toobitUser: snap.toobitUser,
              hotWalletOnChain: snap.hotWalletOnChain
                ? {
                    onChainUsdt: snap.hotWalletOnChain.onChainUsdt,
                    onChainTrx: snap.hotWalletOnChain.onChainTrx,
                    address: snap.hotWalletOnChain.address,
                    networks: snap.hotWalletOnChain.networks?.map((n) => ({
                      network: n.network,
                      onChainUsdt: n.onChainUsdt,
                      address: n.address,
                    })),
                  }
                : null,
              toobitPlatformFutures: snap.toobitPlatformFutures,
              dbRows: snap.dbRows,
              at: snap.at,
            },
            null,
            2,
          ),
        );
        console.log("[BetPanel/status]", snap);
      }
    } catch {
      /* silent — keep last known UI */
    }
  }, [accountId, accountType, tf, pollPrepareUntilDone]);

  const syncAutoStateRef = useRef(syncAutoState);
  syncAutoStateRef.current = syncAutoState;

  const publishStatusLog = useCallback((snap: BetPanelStatusLog) => {
    statusPinnedRef.current = true;
    setStatusLog(snap);
    const json = JSON.stringify(
      {
        auto: snap.auto,
        ledger: snap.ledger,
        toobitUser: snap.toobitUser,
        hotWalletOnChain: snap.hotWalletOnChain
          ? {
              onChainUsdt: snap.hotWalletOnChain.onChainUsdt,
              onChainTrx: snap.hotWalletOnChain.onChainTrx,
              address: snap.hotWalletOnChain.address,
              networks: snap.hotWalletOnChain.networks?.map((n) => ({
                network: n.network,
                onChainUsdt: n.onChainUsdt,
                address: n.address,
              })),
            }
          : null,
        toobitPlatformFutures: snap.toobitPlatformFutures,
        dbRows: snap.dbRows,
        at: snap.at,
      },
      null,
      2,
    );
    setStatusLogJson(json);
    console.log("[BetPanel/status]", snap);
  }, []);

  const refreshStatusLog = useCallback(async () => {
    walletFetchAtRef.current = 0;
    await syncAutoStateRef.current();
    const snap = latestStatusRef.current;
    if (snap) publishStatusLog({ ...snap, at: new Date().toISOString() });
  }, [publishStatusLog]);

  const copyStatusLog = useCallback(async () => {
    if (!statusLogJson) return;
    try {
      await navigator.clipboard.writeText(statusLogJson);
    } catch {
      /* ignore */
    }
  }, [statusLogJson]);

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

  // Reset ticket UI only when switching to a *different* account — not when
  // account briefly becomes null (AccountSelector empty-list flicker).
  useEffect(() => {
    const key =
      accountId == null || accountType == null
        ? null
        : `${accountId}:${accountType}`;

    const prev = accountKeyRef.current;
    if (key != null && key !== prev) {
      accountKeyRef.current = key;
      // Only wipe when leaving a real previous account (A→B), not null→A mount.
      if (prev != null) {
        syncGenRef.current += 1;
        preparePollRef.current += 1;
        walletFetchAtRef.current = 0;
        hotWalletRef.current = null;
        toobitPlatformRef.current = null;
        latestStatusRef.current = null;
        statusPinnedRef.current = false;
        setAutoOn({});
        setRiskPercent(1);
        setError(null);
        setSuccess(null);
        setPrepare(null);
        setStatusLog(null);
        setStatusLogJson("");
        setAutoLoading(false);
      }
    } else if (key != null) {
      accountKeyRef.current = key;
    }
    // key == null: keep prev key + UI; parent may re-supply the same account.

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

      {statusLog && (
        <details
          className="rounded-lg border border-border/50 bg-surface-sunken/40 px-2 py-1.5 text-[9px] text-muted"
          dir="ltr"
          open={statusLogOpen}
          onToggle={(e) => {
            const open = (e.currentTarget as HTMLDetailsElement).open;
            statusLogOpenRef.current = open;
            setStatusLogOpen(open);
          }}
        >
          <summary className="cursor-pointer font-semibold text-foreground/80">
            status log (frozen) · auto{" "}
            {statusLog.auto.started ? "ON" : "OFF"}
            {statusLog.auto.riskPercent != null
              ? ` · ${statusLog.auto.riskPercent}%`
              : ""}
            {statusLog.toobitUser.creditedUsd != null
              ? ` · toobit $${Number(statusLog.toobitUser.creditedUsd).toFixed(2)}`
              : ""}
            {statusLog.hotWalletOnChain
              ? ` · hot $${Number(statusLog.hotWalletOnChain.onChainUsdt).toFixed(2)}`
              : ""}
          </summary>
          <div className="mt-1 flex gap-1">
            <button
              type="button"
              onClick={() => void refreshStatusLog()}
              className="rounded bg-surface px-1.5 py-0.5 text-[9px] font-semibold text-foreground hover:bg-brand-500/20"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void copyStatusLog()}
              className="rounded bg-surface px-1.5 py-0.5 text-[9px] font-semibold text-foreground hover:bg-brand-500/20"
            >
              Copy
            </button>
            <span className="ms-auto tabular-nums text-muted/70">
              {statusLog.at}
            </span>
          </div>
          <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-all scroll-thin">
            {statusLogJson}
          </pre>
        </details>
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
