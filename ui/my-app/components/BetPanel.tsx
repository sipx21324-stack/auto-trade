"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  fetchMyBets,
  getAnonymousUserId,
  cancelBet,
  setAutoSubscription,
  stopAutoSubscription,
  fetchMyAutoSubscriptions,
} from "@/lib/bets";
import { fetchActiveSignals, type AutotradeSignal } from "@/lib/signals";
import { Button } from "@/components/ui";
import type { Account, Bet } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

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
  const [bets, setBets] = useState<Bet[]>([]);
  const [riskPercent, setRiskPercent] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [autoOn, setAutoOn] = useState<Record<string, boolean>>({});
  const [autoLoading, setAutoLoading] = useState(false);

  const tf = TF;
  const balance = account ? Number(account.balance) : null;
  const frozen = account ? Number(account.frozenBalance ?? 0) : 0;

  const userId = useMemo(
    () => externalUserId ?? getAnonymousUserId(),
    [externalUserId],
  );

  const loadBets = useCallback(async () => {
    try {
      setBets(await fetchMyBets(userId));
    } catch {
      /* silent */
    }
  }, [userId]);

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

  useEffect(() => {
    if (!account) return;
    (async () => {
      try {
        const subs = await fetchMyAutoSubscriptions();
        const map: Record<string, boolean> = {};
        for (const s of subs) {
          if (s.status === "ACTIVE") {
            map[s.resolution] = true;
            if (s.resolution === tf && s.riskPercent != null) {
              setRiskPercent(Number(s.riskPercent));
            }
          }
        }
        setAutoOn(map);
      } catch {
        /* silent */
      }
    })();
  }, [account, tf]);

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
      return { riskUsd, notional: null as number | null, rDistPct: null as number | null };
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

  const handleStartAuto = async () => {
    if (!account) {
      setError(t(lang, "trade.errLogin"));
      return;
    }
    if (account.type === "real") {
      setError(t(lang, "trade.errRealSoon"));
      return;
    }
    if (!(riskPercent > 0) || riskPercent > 10) {
      setError(t(lang, "trade.errRiskRange"));
      return;
    }

    const isOn = !!autoOn[tf];
    setAutoLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (isOn) {
        await stopAutoSubscription(tf);
        setAutoOn((prev) => ({ ...prev, [tf]: false }));
        setSuccess(t(lang, "trade.successStopped", { tf }));
      } else {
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
        setAutoOn({ [tf]: true });
        setSuccess(
          t(lang, "trade.successStarted", { tf, risk: riskPercent }),
        );
      }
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

  const pendingBets = bets.filter((b) => b.status === "PENDING");
  const activeDir = activeSignal?.signalType;

  return (
    <div className={`flex flex-col ${compact ? "gap-2" : "gap-3"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[12px] font-semibold text-foreground">
            {t(lang, "trade.autoTrade")}
          </h3>
          <span className="text-[10px] text-muted">BTC · 30m</span>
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

      {/* Balance only when not compact — account strip already shows it */}
      {!compact && account && (
        <div className="flex items-center justify-between rounded-lg bg-surface-sunken/70 px-3 py-2 text-[11px]">
          <span className="text-muted">{t(lang, "trade.available")}</span>
          <span className="font-semibold tabular-nums text-foreground">
            ${Number(balance).toLocaleString()}
            {frozen > 0 && (
              <span className="ms-1.5 font-medium text-amber-500">
                · {t(lang, "trade.frozen", { amount: frozen.toLocaleString() })}
              </span>
            )}
          </span>
        </div>
      )}

      {compact && frozen > 0 && (
        <p className="text-[10px] text-amber-500">
          {t(lang, "trade.frozen", { amount: frozen.toLocaleString() })}
        </p>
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
            onChange={(e) => setRiskPercent(Number(e.target.value))}
            className="leverage-slider w-full accent-brand-500"
          />
        )}
      </div>

      {!compact && sizingPreview && (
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

      <Button
        onClick={handleStartAuto}
        variant={autoOn[tf] ? "danger" : "primary"}
        size={compact ? "sm" : "md"}
        loading={autoLoading}
        disabled={
          !account ||
          (!autoOn[tf] &&
            (account.type === "real" || Number(account.balance) < 100))
        }
        className="w-full"
      >
        {autoOn[tf] ? t(lang, "trade.stopAuto") : t(lang, "trade.startAuto")}
      </Button>
      {account?.type === "real" && !autoOn[tf] && (
        <p className="text-[10px] text-muted" dir={dir}>
          {t(lang, "trade.realSoon")}
        </p>
      )}
      {account?.type === "demo" &&
        !autoOn[tf] &&
        Number(account.balance) < 100 && (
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
