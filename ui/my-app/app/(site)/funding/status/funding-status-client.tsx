"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { useAppAlert } from "@/lib/use-app-alert";
import {
  FUNDING_PLANS,
  fmtFundingUsdt,
  getFundingPlan,
  type FundingPlanId,
} from "@/lib/funding-plans";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type ChallengeStatus =
  | "pending"
  | "challenge"
  | "passed"
  | "funded"
  | "failed"
  | "reset";

type Challenge = {
  id: number;
  planId: FundingPlanId;
  status: ChallengeStatus;
  accountId: number | null;
  feePaid: boolean;
  capital: string;
  entryFee: string;
  profitTargetUsdt: string;
  dailyDdUsdt: string;
  maxDdUsdt: string;
  minTradingDays: number;
  equity: string | null;
  pnlUsdt: string;
  pnlPct: string;
  dailyDdUsedUsdt: string;
  maxDdUsedUsdt: string;
  tradingDays: number;
  successfulPayouts: number;
  profitSplitTraderPct: number;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
};

function n(v: string | null | undefined): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

function pct(used: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, (used / max) * 100));
}

function statusClass(s: ChallengeStatus): string {
  switch (s) {
    case "pending":
      return "bg-amber-500/15 text-amber-300";
    case "challenge":
      return "bg-sky-500/15 text-sky-300";
    case "passed":
      return "bg-brand-500/15 text-brand-300";
    case "funded":
      return "bg-brand-500/25 text-brand-200";
    case "failed":
      return "bg-loss-500/15 text-loss-400";
    case "reset":
      return "bg-zinc-500/15 text-zinc-400";
    default:
      return "bg-zinc-500/15 text-zinc-400";
  }
}

function ProgressBar({
  value,
  tone = "brand",
}: {
  value: number;
  tone?: "brand" | "warn" | "loss";
}) {
  const color =
    tone === "loss"
      ? "bg-loss-500"
      : tone === "warn"
        ? "bg-amber-400"
        : "bg-brand-500";
  return (
    <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-white/[0.06]">
      <div
        className={`h-full transition-all ${color}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export default function FundingStatusClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const alert = useAppAlert();
  const [rows, setRows] = useState<Challenge[] | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  const fundingAlert = useCallback(
    (message: string, tone: "success" | "error" | "info" | "warning" = "info") => {
      alert(message, tone, {
        title: t(lang, "notif.funding.title"),
        category: "funding",
        href: "/funding/status",
      });
    },
    [alert, lang],
  );

  const load = useCallback(async () => {
    try {
      const res = await api.get<Challenge[]>("/funding/mine");
      const list = Array.isArray(res.data) ? res.data : [];
      // Never show cancelled/reset to the user (failed stays)
      setRows(list.filter((r) => r.status !== "reset"));
    } catch {
      fundingAlert(t(lang, "funding.requestErr"), "error");
      setRows([]);
    }
  }, [lang, fundingAlert]);

  useEffect(() => {
    void load();
  }, [load]);

  async function syncChallenge(id: number) {
    setSyncingId(id);
    try {
      await api.post(`/funding/mine/${id}/sync`);
      await load();
    } catch {
      fundingAlert(t(lang, "funding.requestErr"), "error");
    } finally {
      setSyncingId(null);
    }
  }

  async function cancelPending(id: number) {
    setCancellingId(id);
    try {
      await api.post(`/funding/mine/${id}/cancel`);
      fundingAlert(t(lang, "funding.cancelOk"), "success");
      await load();
    } catch {
      fundingAlert(t(lang, "funding.cancelErr"), "error");
    } finally {
      setCancellingId(null);
    }
  }

  async function requestPlan(planId: FundingPlanId) {
    setBusyPlan(planId);
    try {
      await api.post("/funding/request", { planId });
      fundingAlert(t(lang, "funding.requestOk"), "success");
      await load();
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;
      fundingAlert(
        status === 409
          ? t(lang, "funding.requestConflict")
          : t(lang, "funding.requestErr"),
        "error",
      );
    } finally {
      setBusyPlan(null);
    }
  }

  const activePlanIds = new Set(
    (rows ?? [])
      .filter((r) =>
        ["pending", "challenge", "passed", "funded"].includes(r.status),
      )
      .map((r) => r.planId),
  );

  const deskAccountId =
    (rows ?? []).find(
      (r) =>
        (r.status === "challenge" || r.status === "funded") &&
        r.accountId != null,
    )?.accountId ?? null;
  const tradeHref =
    deskAccountId != null
      ? `/futures?accountId=${deskAccountId}`
      : "/futures";

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-14" dir={dir}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
            CELORAX
          </p>
          <h1 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(1.5rem,3.5vw,2.2rem)] font-semibold tracking-tight text-white">
            {t(lang, "funding.statusTitle")}
          </h1>
          <p className="mt-2 max-w-xl text-[14px] text-zinc-400">
            {t(lang, "funding.statusSub")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={tradeHref}
            className="bg-brand-500 px-4 py-2.5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
          >
            {t(lang, "funding.ctaTrade")}
          </Link>
          <Link
            href="/funding"
            className="border border-white/14 px-4 py-2.5 text-[13px] font-semibold text-zinc-300 transition hover:border-brand-400/40 hover:text-white"
          >
            {t(lang, "funding.statusBack")}
          </Link>
        </div>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-2 lg:items-start">
        {/* ── Accounts / challenges ── */}
        <section className="min-w-0">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold text-white">
            {t(lang, "funding.statusColAccounts")}
          </h2>

          {rows === null ? (
            <p className="text-center text-sm text-zinc-500">…</p>
          ) : rows.length === 0 ? (
            <div className="border border-dashed border-white/[0.1] px-5 py-10 text-center">
              <p className="text-sm text-zinc-400">
                {t(lang, "funding.statusEmpty")}
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {rows.map((c) => {
                const plan = getFundingPlan(c.planId);
                const target = n(c.profitTargetUsdt);
                const pnl = n(c.pnlUsdt);
                const dailyMax = n(c.dailyDdUsdt);
                const maxDd = n(c.maxDdUsdt);
                const profitProgress = pct(Math.max(0, pnl), target);
                const dailyUsed = pct(n(c.dailyDdUsedUsdt), dailyMax);
                const maxUsed = pct(n(c.maxDdUsedUsdt), maxDd);
                const daysProgress = pct(c.tradingDays, c.minTradingDays);
                const isPending = c.status === "pending";

                return (
                  <li
                    key={c.id}
                    className="border border-white/[0.08] bg-white/[0.02] px-4 py-4 sm:px-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-[family-name:var(--font-display)] text-base font-semibold text-white">
                          {plan
                            ? t(lang, plan.nameKey)
                            : c.planId.toUpperCase()}{" "}
                          · {fmtFundingUsdt(n(c.capital))} USDT
                        </p>
                        <p className="mt-1 font-mono text-[12px] text-zinc-500">
                          {c.entryFee} USDT · #{c.id}
                          {c.accountId != null
                            ? ` · ${t(lang, "funding.accountLabel")} #${c.accountId}`
                            : ""}
                        </p>
                        <p
                          className={`mt-1 text-[11px] ${
                            c.feePaid ? "text-brand-400" : "text-zinc-600"
                          }`}
                        >
                          {c.feePaid
                            ? t(lang, "funding.feePaid")
                            : t(lang, "funding.feeUnpaid")}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${statusClass(c.status)}`}
                        >
                          {t(lang, `funding.status.${c.status}`)}
                        </span>
                        {isPending ? (
                          <button
                            type="button"
                            disabled={cancellingId === c.id}
                            onClick={() => void cancelPending(c.id)}
                            className="border border-loss-500/40 px-3 py-1.5 text-[11px] font-semibold text-loss-400 transition hover:bg-loss-500/10 disabled:opacity-50"
                          >
                            {cancellingId === c.id
                              ? t(lang, "funding.cancelling")
                              : t(lang, "funding.cancelRequest")}
                          </button>
                        ) : null}
                        {(c.status === "challenge" || c.status === "funded") &&
                        c.accountId != null ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            <Link
                              href={`/futures?accountId=${c.accountId}`}
                              className="bg-brand-500 px-3 py-1.5 text-[11px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                            >
                              {t(lang, "funding.tradeDesk")}
                            </Link>
                            <button
                              type="button"
                              disabled={syncingId === c.id}
                              onClick={() => void syncChallenge(c.id)}
                              className="border border-white/14 px-3 py-1.5 text-[11px] font-semibold text-zinc-300 transition hover:border-brand-400/40 disabled:opacity-50"
                            >
                              {syncingId === c.id
                                ? "…"
                                : t(lang, "funding.refreshMetrics")}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {!isPending && c.status !== "reset" ? (
                      <>
                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                          <div>
                            <div className="flex justify-between text-[12px] text-zinc-500">
                              <span>
                                {t(lang, "funding.metricProfitProgress")}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {fmtFundingUsdt(pnl)} / {fmtFundingUsdt(target)}
                              </span>
                            </div>
                            <ProgressBar value={profitProgress} />
                          </div>
                          <div>
                            <div className="flex justify-between text-[12px] text-zinc-500">
                              <span>{t(lang, "funding.metricDays")}</span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {c.tradingDays} / {c.minTradingDays}
                              </span>
                            </div>
                            <ProgressBar value={daysProgress} />
                          </div>
                          <div>
                            <div className="flex justify-between text-[12px] text-zinc-500">
                              <span>{t(lang, "funding.metricDailyDd")}</span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {fmtFundingUsdt(n(c.dailyDdUsedUsdt))} /{" "}
                                {fmtFundingUsdt(dailyMax)}
                              </span>
                            </div>
                            <ProgressBar
                              value={dailyUsed}
                              tone={dailyUsed >= 80 ? "loss" : "warn"}
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[12px] text-zinc-500">
                              <span>{t(lang, "funding.metricMaxDd")}</span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {fmtFundingUsdt(n(c.maxDdUsedUsdt))} /{" "}
                                {fmtFundingUsdt(maxDd)}
                              </span>
                            </div>
                            <ProgressBar
                              value={maxUsed}
                              tone={maxUsed >= 80 ? "loss" : "warn"}
                            />
                          </div>
                        </div>

                        <dl className="mt-4 grid gap-3 border-t border-white/[0.06] pt-3 text-[12px] sm:grid-cols-2">
                          <div>
                            <dt className="text-zinc-500">
                              {t(lang, "funding.metricEquity")}
                            </dt>
                            <dd className="mt-0.5 font-mono tabular-nums text-zinc-200">
                              {c.equity != null
                                ? `${fmtFundingUsdt(n(c.equity))} USDT`
                                : "—"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-zinc-500">
                              {t(lang, "funding.metricPnl")}
                            </dt>
                            <dd
                              className={`mt-0.5 font-mono tabular-nums ${
                                pnl >= 0 ? "text-brand-400" : "text-loss-400"
                              }`}
                            >
                              {pnl >= 0 ? "+" : ""}
                              {fmtFundingUsdt(pnl)} USDT (
                              {n(c.pnlPct).toFixed(2)}%)
                            </dd>
                          </div>
                        </dl>
                      </>
                    ) : null}

                    {c.adminNote && c.status !== "reset" ? (
                      <p className="mt-3 border-t border-white/[0.06] pt-3 text-[12px] text-zinc-400">
                        <span className="font-semibold text-zinc-500">
                          {t(lang, "funding.adminNote")}:{" "}
                        </span>
                        {c.adminNote}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Plans ── */}
        <section className="min-w-0 lg:sticky lg:top-20">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold text-white">
            {t(lang, "funding.statusColPlans")}
          </h2>
          <ul className="divide-y divide-white/[0.06] border border-white/[0.08] bg-white/[0.02]">
            {FUNDING_PLANS.map((p) => {
              const blocked = activePlanIds.has(p.id);
              return (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white">
                      {t(lang, p.nameKey)} · {p.capitalLabel} USDT
                    </p>
                    <p className="mt-0.5 font-mono text-[12px] text-zinc-500">
                      {p.price} USDT
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-600">
                      {p.profitTargetPct}% target · {p.dailyDdPct}% daily DD ·{" "}
                      {p.maxDdPct}% max DD
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={blocked || busyPlan === p.id}
                    onClick={() => void requestPlan(p.id)}
                    className="h-9 shrink-0 px-4 text-[12px] font-semibold text-[#09090b] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                    style={{
                      backgroundColor: blocked ? "#52525b" : p.accent,
                    }}
                  >
                    {busyPlan === p.id
                      ? t(lang, "funding.requesting")
                      : blocked
                        ? t(lang, "funding.requestConflict")
                        : t(lang, "funding.requestPool")}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
