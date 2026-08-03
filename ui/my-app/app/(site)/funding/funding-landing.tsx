"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import {
  FUNDING_PERK_KEYS,
  FUNDING_PLANS,
  fmtFundingUsdt,
  type FundingPlanId,
} from "@/lib/funding-plans";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

export default function FundingLanding() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const router = useRouter();
  const [selected, setSelected] = useState<FundingPlanId>("pro");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);

  const active = useMemo(
    () => FUNDING_PLANS.find((p) => p.id === selected) ?? FUNDING_PLANS[2],
    [selected],
  );

  async function requestEntry(planId?: FundingPlanId) {
    const id = planId ?? active.id;
    setFlash(null);
    setBusy(true);
    try {
      await api.get("/auth/profile");
    } catch {
      setBusy(false);
      router.push("/login?next=/funding");
      return;
    }

    try {
      await api.post("/funding/request", { planId: id });
      setFlash({ ok: true, msg: t(lang, "funding.requestOk") });
      router.push("/funding/status");
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;
      setFlash({
        ok: false,
        msg:
          status === 409
            ? t(lang, "funding.requestConflict")
            : t(lang, "funding.requestErr"),
      });
    } finally {
      setBusy(false);
    }
  }

  const rules = [
    {
      label: t(lang, "funding.ruleCapital"),
      value: `${fmtFundingUsdt(active.capital)} USDT`,
    },
    {
      label: t(lang, "funding.rulePrice"),
      value: `${active.price} USDT`,
    },
    {
      label: t(lang, "funding.ruleProfit"),
      value: `${active.profitTargetPct}% (${fmtFundingUsdt(active.profitTargetUsdt)} USDT)`,
    },
    {
      label: t(lang, "funding.ruleDailyDd"),
      value: `${active.dailyDdPct}% (${fmtFundingUsdt(active.dailyDdUsdt)} USDT)`,
    },
    {
      label: t(lang, "funding.ruleMaxDd"),
      value: `${active.maxDdPct}% (${fmtFundingUsdt(active.maxDdUsdt)} USDT)`,
    },
    {
      label: t(lang, "funding.ruleMinDays"),
      value: t(lang, "funding.ruleDaysValue", { n: active.minTradingDays }),
    },
    {
      label: t(lang, "funding.ruleSplit"),
      value: t(lang, "funding.ruleSplitValue", {
        trader: active.profitSplitTraderPct,
        firm: active.profitSplitFirmPct,
      }),
    },
  ];

  return (
    <div className="relative bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_70%_80%_at_50%_-20%,rgba(4,172,121,0.16),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        {/* Compact intro — no full-bleed hero */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
              CELORAX · {t(lang, "funding.poolsTag")}
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.45rem,3.2vw,2rem)] font-semibold leading-tight tracking-tight text-white">
              {t(lang, "funding.headline")}
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-zinc-400 sm:text-[15px]">
              {t(lang, "funding.sub")}
            </p>
          </div>
          <Link
            href="/funding/status"
            className="shrink-0 border border-white/14 px-4 py-2 text-[12px] font-semibold text-white transition hover:border-brand-400/45 hover:bg-brand-500/10"
          >
            {t(lang, "funding.myStatus")}
          </Link>
        </header>

        {/* How it works — 3 steps, tight */}
        <ol className="mt-6 grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-3">
          {(
            [
              ["funding.step1Title", "funding.step1Body"],
              ["funding.step2Title", "funding.step2Body"],
              ["funding.step3Title", "funding.step3Body"],
            ] as const
          ).map(([title, body], i) => (
            <li key={title} className="bg-[#09090b] px-4 py-4 sm:px-5">
              <span className="font-mono text-[11px] tabular-nums text-brand-400">
                0{i + 1}
              </span>
              <h2 className="mt-1.5 text-[14px] font-semibold text-white">
                {t(lang, title)}
              </h2>
              <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
                {t(lang, body)}
              </p>
            </li>
          ))}
        </ol>

        {/* Plans + detail — main product surface */}
        <section id="prize-pools" className="mt-8 scroll-mt-20">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-white sm:text-xl">
                {t(lang, "funding.poolsTitle")}
              </h2>
              <p className="mt-1 text-[13px] text-zinc-500">
                {t(lang, "funding.poolsBody")}
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
            {/* Plan list / table */}
            <div className="border border-white/[0.08]">
              <div className="hidden grid-cols-[1fr_5.5rem_4.5rem_5.5rem] gap-2 border-b border-white/[0.07] bg-white/[0.03] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600 sm:grid">
                <span>{t(lang, "landing.poolsColPlan")}</span>
                <span className="text-end">
                  {t(lang, "landing.poolsColCapital")}
                </span>
                <span className="text-end">
                  {t(lang, "landing.poolsColEntry")}
                </span>
                <span className="text-end">{t(lang, "funding.ruleProfit")}</span>
              </div>

              <ul>
                {FUNDING_PLANS.map((pool) => {
                  const on = selected === pool.id;
                  return (
                    <li key={pool.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(pool.id)}
                        className={`grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-b border-white/[0.06] px-4 py-3.5 text-start transition last:border-b-0 sm:grid-cols-[1fr_5.5rem_4.5rem_5.5rem] ${
                          on
                            ? "bg-white/[0.05]"
                            : "hover:bg-white/[0.025]"
                        }`}
                        style={
                          on
                            ? {
                                boxShadow: `inset 3px 0 0 0 ${pool.accent}`,
                              }
                            : undefined
                        }
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0"
                            style={{ backgroundColor: pool.accent }}
                            aria-hidden
                          />
                          <span className="font-[family-name:var(--font-display)] text-[15px] font-semibold text-white">
                            {t(lang, pool.nameKey)}
                          </span>
                          {pool.popular ? (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-brand-400">
                              {t(lang, "funding.popular")}
                            </span>
                          ) : null}
                        </span>
                        <span className="font-mono text-[13px] tabular-nums text-zinc-300 sm:text-end">
                          {pool.capitalLabel}
                        </span>
                        <span className="col-span-2 flex justify-between gap-4 font-mono text-[12px] tabular-nums text-zinc-400 sm:col-span-1 sm:block sm:text-end sm:text-[13px] sm:text-white">
                          <span className="sm:hidden">
                            {pool.capitalLabel} · {pool.price} USDT
                          </span>
                          <span className="hidden sm:inline">{pool.price}</span>
                        </span>
                        <span className="hidden font-mono text-[13px] tabular-nums text-zinc-400 sm:block sm:text-end">
                          {fmtFundingUsdt(pool.profitTargetUsdt)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Sticky detail panel */}
            <aside className="border border-white/[0.08] bg-white/[0.02] lg:sticky lg:top-20 lg:self-start">
              <div
                className="border-b border-white/[0.06] px-4 py-3"
                style={{ backgroundColor: active.accentSoft }}
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  {t(lang, "funding.detailTag")}
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-base font-semibold text-white">
                  {t(lang, active.nameKey)}
                </p>
                <p className="mt-0.5 font-mono text-[13px] tabular-nums text-zinc-300">
                  {active.capitalLabel} USDT · {active.price} USDT
                </p>
              </div>

              <dl className="divide-y divide-white/[0.06] px-1">
                {rules.map((r) => (
                  <div
                    key={r.label}
                    className="flex items-baseline justify-between gap-3 px-3 py-2.5"
                  >
                    <dt className="text-[11px] text-zinc-500">{r.label}</dt>
                    <dd className="text-end font-mono text-[12px] tabular-nums text-zinc-200">
                      {r.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="border-t border-white/[0.06] p-4">
                {flash ? (
                  <p
                    className={`mb-3 text-[12px] ${
                      flash.ok ? "text-brand-400" : "text-loss-400"
                    }`}
                  >
                    {flash.msg}
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void requestEntry()}
                  className="flex h-11 w-full items-center justify-center text-[13px] font-semibold text-[#09090b] transition hover:brightness-110 disabled:opacity-60"
                  style={{ backgroundColor: active.accent }}
                >
                  {busy
                    ? t(lang, "funding.requesting")
                    : t(lang, "funding.requestPool")}
                </button>
                <p className="mt-2 text-center text-[11px] text-zinc-600">
                  {t(lang, "funding.selected")}: {active.price} USDT
                </p>
              </div>
            </aside>
          </div>
        </section>

        {/* Rules after pass + perks — compact two-col */}
        <section className="mt-10 grid gap-6 border-t border-white/[0.07] pt-8 lg:grid-cols-2">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-white">
              {t(lang, "funding.afterTitle")}
            </h2>
            <p className="mt-1 text-[12px] text-zinc-500">
              {t(lang, "funding.afterBody")}
            </p>
            <ul className="mt-4 space-y-2.5">
              {(
                [
                  "funding.afterSplit1",
                  "funding.afterSplit2",
                  "funding.afterMinPayout",
                  "funding.afterCadence",
                ] as const
              ).map((key) => (
                <li
                  key={key}
                  className="flex items-start gap-2 text-[13px] text-zinc-300"
                >
                  <span className="mt-1.5 h-1 w-1 shrink-0 bg-brand-400" />
                  {t(lang, key)}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-white">
              {t(lang, "funding.perksTitle")}
            </h2>
            <p className="mt-1 text-[12px] text-zinc-500">
              {t(lang, "funding.perksBody")}
            </p>
            <ul className="mt-4 space-y-2.5">
              {FUNDING_PERK_KEYS.map((key) => (
                <li
                  key={key}
                  className="flex items-start gap-2 text-[13px] text-zinc-300"
                >
                  <span className="text-brand-400" aria-hidden>
                    ✓
                  </span>
                  {t(lang, key)}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Bottom CTA — short */}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-6">
          <p className="max-w-md text-[13px] text-zinc-500">
            {t(lang, "funding.bottomBody")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void requestEntry()}
              className="inline-flex h-10 items-center bg-brand-500 px-5 text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-60"
            >
              {t(lang, "funding.requestPool")}
            </button>
            <Link
              href="/practice"
              className="inline-flex h-10 items-center px-3 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-300"
            >
              {t(lang, "funding.ctaPractice")}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
