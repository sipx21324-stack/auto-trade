"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { FUNDING_PLANS } from "@/lib/funding-plans";
import { fadeUp } from "@/lib/motion";
import { headingFontClass } from "@/lib/typography";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

const FLOW = [
  { n: "01", title: "landing.flow1Title", body: "landing.flow1Body", href: "/wallet" },
  { n: "02", title: "landing.flow2Title", body: "landing.flow2Body", href: "/futures" },
  { n: "03", title: "landing.flow3Title", body: "landing.flow3Body", href: "/funding" },
] as const;

const PRODUCTS = [
  { href: "/market", title: "landing.pillarMarketsTitle", body: "landing.pillarMarketsBody" },
  { href: "/futures", title: "landing.pillarFuturesTitle", body: "landing.pillarFuturesBody" },
  { href: "/spot", title: "landing.pillarSpotTitle", body: "landing.pillarSpotBody" },
  { href: "/wallet", title: "landing.pillarWalletTitle", body: "landing.pillarWalletBody" },
  { href: "/funding", title: "landing.pillarPoolsTitle", body: "landing.pillarPoolsBody" },
  { href: "/bonuses", title: "bonus.gold30.title", body: "bonus.gold30.sub" },
] as const;

function SectionHead({
  tag,
  title,
  body,
  headingFont,
}: {
  tag: string;
  title: string;
  body: string;
  headingFont: string;
}) {
  return (
    <header className="max-w-2xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
        {tag}
      </p>
      <h2
        className={`mt-3 ${headingFont} text-[clamp(1.5rem,3.4vw,2rem)] font-semibold tracking-tight text-white`}
      >
        {title}
      </h2>
      <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-zinc-500">
        {body}
      </p>
    </header>
  );
}

export default function HomeExchangeSections() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotion = useReducedMotion();
  const arrow = dir === "rtl" ? "←" : "→";
  const headingFont = headingFontClass(dir);

  return (
    <div className="bg-background text-zinc-200" dir={dir}>
      {/* Path: wallet → trade → funding */}
      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <motion.div
            initial={reduceMotion ? false : fadeUp.initial}
            whileInView={reduceMotion ? undefined : fadeUp.animate}
            viewport={{ once: true, margin: "-80px" }}
            transition={fadeUp.transition}
          >
            <SectionHead
              tag={t(lang, "landing.flowTag")}
              title={t(lang, "landing.flowTitle")}
              body={t(lang, "landing.flowBody")}
              headingFont={headingFont}
            />
          </motion.div>

          <ol className="mt-12 grid border-t border-white/[0.07] sm:grid-cols-3">
            {FLOW.map((step, i) => (
              <li
                key={step.n}
                className={`group border-b border-white/[0.07] py-8 sm:border-b-0 sm:px-7 sm:py-11 sm:first:ps-0 sm:last:pe-0 ${
                  i < FLOW.length - 1 ? "sm:border-e" : ""
                }`}
              >
                <Link href={step.href} className="block">
                  <span
                    className={`${headingFont} text-[1.75rem] font-bold tabular-nums tracking-tight text-brand-400/90 transition group-hover:text-brand-300`}
                  >
                    {step.n}
                  </span>
                  <h3
                    className={`mt-4 ${headingFont} text-lg font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                  >
                    {t(lang, step.title)}
                  </h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-zinc-400">
                    {t(lang, step.body)}
                  </p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-400/70 transition group-hover:text-brand-400">
                    {arrow}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Prize pools / funding ladder */}
      <section className="relative border-t border-white/[0.06] bg-surface-sunken">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_48%_65%_at_0%_100%,rgba(245,158,11,0.05),transparent_50%)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead
            tag={t(lang, "landing.poolsTag")}
            title={t(lang, "landing.poolsTitle")}
            body={t(lang, "landing.poolsBody")}
            headingFont={headingFont}
          />

          <div className="mt-10 overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            <div className="hidden grid-cols-[1fr_8rem_6.5rem] gap-6 border-b border-white/[0.07] px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600 sm:grid">
              <span>{t(lang, "landing.poolsColPlan")}</span>
              <span className="text-end">{t(lang, "landing.poolsColCapital")}</span>
              <span className="text-end">{t(lang, "landing.poolsColEntry")}</span>
            </div>
            {FUNDING_PLANS.map((pool) => (
              <Link
                key={pool.id}
                href="/funding#prize-pools"
                className={`group grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 border-b border-white/[0.07] px-5 py-5 last:border-b-0 transition hover:bg-white/[0.025] sm:grid-cols-[1fr_8rem_6.5rem] sm:gap-6 ${
                  pool.popular ? "bg-brand-500/[0.035]" : ""
                }`}
              >
                <span className="flex items-baseline gap-3">
                  <span
                    className={`${headingFont} text-base font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                  >
                    {t(lang, pool.nameKey)}
                  </span>
                  {pool.popular ? (
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-400">
                      {t(lang, "funding.popular")}
                    </span>
                  ) : null}
                </span>
                <span className="hidden font-mono text-[14px] tabular-nums text-zinc-300 sm:block sm:text-end">
                  {pool.capitalLabel}
                </span>
                <span className="text-end font-mono text-[15px] font-semibold tabular-nums text-white">
                  {pool.price}
                  <span className="ms-1 text-[11px] font-medium text-zinc-500">
                    USDT
                  </span>
                </span>
                <span className="col-span-2 font-mono text-[12px] tabular-nums text-zinc-500 sm:hidden">
                  {pool.capitalLabel} USDT
                </span>
              </Link>
            ))}
          </div>

          <div className="mt-8">
            <Link
              href="/funding"
              className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand-400 transition hover:text-brand-300"
            >
              {t(lang, "landing.poolsCta")}
              <span aria-hidden>{arrow}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Products index */}
      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead
            tag={t(lang, "landing.pillarsTag")}
            title={t(lang, "landing.pillarsTitle")}
            body={t(lang, "landing.pillarsBody")}
            headingFont={headingFont}
          />

          <ul className="mt-10 overflow-hidden rounded-2xl border border-white/[0.07] bg-surface">
            {PRODUCTS.map((item, i) => (
              <li
                key={item.href}
                className={i > 0 ? "border-t border-white/[0.07]" : undefined}
              >
                <Link
                  href={item.href}
                  className="group grid gap-2 px-5 py-6 transition hover:bg-white/[0.025] sm:grid-cols-[9.5rem_1fr_auto] sm:items-baseline sm:gap-10"
                >
                  <span
                    className={`${headingFont} text-[1.05rem] font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                  >
                    {t(lang, item.title)}
                  </span>
                  <span className="text-[14px] leading-relaxed text-zinc-400">
                    {t(lang, item.body)}
                  </span>
                  <span
                    aria-hidden
                    className="text-brand-400/45 transition group-hover:translate-x-0.5 group-hover:text-brand-400 rtl:group-hover:-translate-x-0.5"
                  >
                    {arrow}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="relative border-t border-white/[0.06]">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_90%_at_50%_110%,rgba(4,172,121,0.14),transparent_55%)]"
          aria-hidden
        />
        <div className="relative mx-auto flex max-w-6xl flex-col items-start px-5 py-16 sm:px-8 sm:py-24">
          <p className="font-latin-display text-sm font-semibold tracking-[0.22em] text-brand-400">
            CELORAX
          </p>
          <h2
            className={`mt-4 max-w-xl ${headingFont} text-[clamp(1.7rem,4vw,2.5rem)] font-semibold leading-[1.12] tracking-tight text-white`}
          >
            {t(lang, "landing.ctaTitle")}
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-zinc-400">
            {t(lang, "landing.ctaBody")}
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              href="/futures"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-500 px-8 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "landing.ctaPrimary")}
              <span aria-hidden>{arrow}</span>
            </Link>
            <Link
              href="/register"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-white/14 px-8 text-[13px] font-semibold text-white transition hover:border-brand-400/45 hover:bg-brand-500/10"
            >
              {t(lang, "landing.ctaRegister")}
            </Link>
            <Link
              href="/practice"
              className="inline-flex h-12 items-center px-3 text-[13px] font-medium text-zinc-500 transition hover:text-zinc-300"
            >
              {t(lang, "landing.ctaPractice")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
