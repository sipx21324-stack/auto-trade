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

const RISK_PRESETS = [0.5, 1, 1.5, 2, 3];
const TF = "30" as const;

/**
 * Compact auto-trade ticket: timeframe + risk% (crypto lot sizing).
 * Position notional = riskUsd / (|entry−SL|/entry) so a full stop ≈ riskUsd.
 */
export default function BetPanel({
  account,
  externalUserId,
}: {
  account?: Account | null;
  externalUserId?: string | null;
}) {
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
      setError("ابتدا وارد شوید و حساب بسازید.");
      return;
    }
    if (account.type === "real") {
      setError(
        "ترید خودکار حساب واقعی به‌زودی فعال می‌شود. فعلاً از حساب دمو استفاده کنید.",
      );
      return;
    }
    if (!(riskPercent > 0) || riskPercent > 10) {
      setError("ریسک باید بین ۰.۱٪ تا ۱۰٪ باشد.");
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
        setSuccess(`Auto روی ${tf}m متوقف شد.`);
      } else {
        if ((balance ?? 0) < MIN_AUTO_BALANCE) {
          setError(
            `برای Start Auto حداقل $${MIN_AUTO_BALANCE} موجودی لازم است. موجودی فعلی: $${Number(balance ?? 0).toFixed(2)}`,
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
          `Auto فعال شد — منتظر سیگنال بعدی ${tf}m بمانید. ترید بلافاصله باز نمی‌شود (ریسک ${riskPercent}% به‌ازای هر ترید).`,
        );
      }
      loadBets();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? "خطا در به‌روزرسانی Auto.";
      setError(Array.isArray(msg) ? msg.join(" ") : msg);
    } finally {
      setAutoLoading(false);
    }
  };

  const pendingBets = bets.filter((b) => b.status === "PENDING");
  const activeDir = activeSignal?.signalType;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Auto Trade</h3>
        {activeDir && (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              activeDir === "BUY"
                ? "bg-profit-500/15 text-profit-500"
                : "bg-loss-500/15 text-loss-500"
            }`}
          >
            Live {activeDir}
          </span>
        )}
      </div>

      {account && (
        <div className="flex items-center justify-between rounded-lg bg-surface-sunken/70 px-3 py-2 text-[11px]">
          <span className="text-muted">Available</span>
          <span className="font-semibold tabular-nums text-foreground">
            ${Number(balance).toLocaleString()}
            {frozen > 0 && (
              <span className="ml-1.5 font-medium text-amber-500">
                · frozen ${frozen.toLocaleString()}
              </span>
            )}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between rounded-lg bg-surface-sunken/70 px-3 py-2 text-[11px]">
        <span className="text-muted">Market</span>
        <span className="font-semibold text-foreground">
          BTCUSDT · <span className="text-brand-400">30m</span>
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
            Risk / trade
          </span>
          <span className="text-xs font-bold tabular-nums text-brand-500">
            {riskPercent}%
          </span>
        </div>
        <input
          type="range"
          min={0.25}
          max={5}
          step={0.25}
          value={riskPercent}
          onChange={(e) => setRiskPercent(Number(e.target.value))}
          className="leverage-slider w-full accent-brand-500"
        />
        <div className="flex gap-1">
          {RISK_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setRiskPercent(p)}
              className={`flex-1 rounded py-1 text-[9px] font-semibold tabular-nums transition ${
                riskPercent === p
                  ? "bg-brand-500 text-[#09090b]"
                  : "bg-surface-sunken text-muted hover:text-foreground"
              }`}
            >
              {p}%
            </button>
          ))}
        </div>
      </div>

      {sizingPreview && (
        <div className="space-y-1 rounded-lg bg-surface-sunken/60 px-3 py-2 text-[10px] text-muted">
          <div className="flex justify-between">
            <span>Risk budget</span>
            <span className="font-semibold tabular-nums text-foreground">
              ${sizingPreview.riskUsd.toFixed(2)}
            </span>
          </div>
          {sizingPreview.notional != null && sizingPreview.rDistPct != null ? (
            <>
              <div className="flex justify-between">
                <span>SL distance</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {sizingPreview.rDistPct.toFixed(2)}% (= 1R)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Est. notional</span>
                <span className="font-semibold tabular-nums text-foreground">
                  ${sizingPreview.notional.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
            </>
          ) : (
            <p className="text-muted/80" dir="rtl">
              با سیگنال فعال، حجم از فاصله SL محاسبه می‌شود.
            </p>
          )}
        </div>
      )}

      <Button
        onClick={handleStartAuto}
        variant={autoOn[tf] ? "danger" : "primary"}
        size="md"
        loading={autoLoading}
        disabled={
          !account ||
          (!autoOn[tf] &&
            (account.type === "real" || Number(account.balance) < 100))
        }
        className="w-full"
      >
        {autoOn[tf] ? "Stop Auto" : "Start Auto"}
      </Button>
      {account?.type === "real" && !autoOn[tf] && (
        <p className="text-[10px] text-muted" dir="rtl">
          حساب واقعی: ترید خودکار به‌زودی.
        </p>
      )}
      {account?.type === "demo" &&
        !autoOn[tf] &&
        Number(account.balance) < 100 && (
          <p className="text-[10px] text-amber-500" dir="rtl">
            حداقل $100 موجودی برای Start Auto لازم است.
          </p>
        )}

      {error && (
        <p className="text-[11px] text-loss-500" dir="rtl">
          {error}
        </p>
      )}
      {success && (
        <p className="text-[11px] text-profit-500" dir="rtl">
          {success}
        </p>
      )}

      {pendingBets.length > 0 && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-2.5 py-2">
          <p className="mb-1 text-[10px] font-medium text-amber-400">
            Pending ({pendingBets.length})
          </p>
          <div className="max-h-16 space-y-1 overflow-y-auto scroll-thin">
            {pendingBets.slice(0, 4).map((bet) => (
              <div
                key={bet.id}
                className="flex items-center justify-between text-[10px]"
              >
                <span className="tabular-nums text-muted">
                  risk ${Number(bet.amount)} · {bet.resolution}m
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await cancelBet(bet.id);
                      loadBets();
                    } catch {
                      setError("لغو نشد.");
                    }
                  }}
                  className="font-semibold text-loss-500 hover:underline"
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
