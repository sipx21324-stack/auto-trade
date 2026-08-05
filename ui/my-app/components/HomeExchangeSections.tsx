"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { FUNDING_PLANS } from "@/lib/funding-plans";
import {
  fadeUp,
  fadeUpViewport,
  listItem,
  listStagger,
  motionEase,
} from "@/lib/motion";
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
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-400">
        {tag}
      </p>
      <h2
        className={`mt-2 ${headingFont} text-[clamp(1.55rem,3.4vw,2.05rem)] font-semibold tracking-tight text-white`}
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
      <section className="bg-surface-sunken">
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

          <motion.ol
            className="mt-10 grid gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-3"
            initial="initial"
            whileInView="animate"
            viewport={{ once: true, margin: "-40px" }}
            variants={reduceMotion ? undefined : listStagger}
          >
            {FLOW.map((step) => (
              <motion.li
                key={step.n}
                className="bg-[#0c0c0e]"
                variants={reduceMotion ? undefined : listItem}
              >
                <Link
                  href={step.href}
                  className="group flex h-full flex-col px-5 py-6 transition hover:bg-white/[0.025]"
                >
                  <span
                    className={`${headingFont} text-[1.35rem] font-bold tabular-nums tracking-tight text-brand-400 transition group-hover:text-brand-300`}
                  >
                    {step.n}
                  </span>
                  <h3
                    className={`mt-4 ${headingFont} text-[1.05rem] font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                  >
                    {t(lang, step.title)}
                  </h3>
                  <p className="mt-2.5 flex-1 text-[13px] leading-relaxed text-zinc-400">
                    {t(lang, step.body)}
                  </p>
                  <motion.span
                    className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-400"
                    whileHover={reduceMotion ? undefined : { x: dir === "rtl" ? -4 : 4 }}
                    transition={{ duration: 0.2, ease: motionEase }}
                  >
                    {arrow}
                  </motion.span>
                </Link>
              </motion.li>
            ))}
          </motion.ol>
        </div>
      </section>

      <section className="relative">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_48%_65%_at_0%_100%,rgba(245,158,11,0.05),transparent_50%)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <motion.div
            initial={reduceMotion ? false : fadeUpViewport.initial}
            whileInView={reduceMotion ? undefined : fadeUpViewport.whileInView}
            viewport={fadeUpViewport.viewport}
            transition={fadeUpViewport.transition}
          >
            <SectionHead
              tag={t(lang, "landing.poolsTag")}
              title={t(lang, "landing.poolsTitle")}
              body={t(lang, "landing.poolsBody")}
              headingFont={headingFont}
            />
          </motion.div>

          <motion.div
            className="mt-10 overflow-hidden rounded-lg border border-white/[0.06] bg-[#0c0c0e]"
            initial="initial"
            whileInView="animate"
            viewport={{ once: true, margin: "-40px" }}
            variants={reduceMotion ? undefined : listStagger}
          >
            <div className="hidden grid-cols-[1fr_8rem_6.5rem] gap-6 border-b border-white/[0.06] px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500 sm:grid">
              <span>{t(lang, "landing.poolsColPlan")}</span>
              <span className="text-end">{t(lang, "landing.poolsColCapital")}</span>
              <span className="text-end">{t(lang, "landing.poolsColEntry")}</span>
            </div>
            {FUNDING_PLANS.map((pool, i) => (
              <motion.div key={pool.id} variants={reduceMotion ? undefined : listItem}>
                <Link
                  href="/funding#prize-pools"
                  className={`group grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 px-5 py-4 transition hover:bg-white/[0.025] sm:grid-cols-[1fr_8rem_6.5rem] sm:gap-6 ${
                    i > 0 ? "border-t border-white/[0.04]" : ""
                  } ${pool.popular ? "bg-brand-500/[0.04]" : ""}`}
                >
                  <span className="flex items-baseline gap-3">
                    <span
                      className={`${headingFont} text-[15px] font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                    >
                      {t(lang, pool.nameKey)}
                    </span>
                    {pool.popular ? (
                      <span className="rounded-sm bg-brand-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-400">
                        {t(lang, "funding.popular")}
                      </span>
                    ) : null}
                  </span>
                  <span className="hidden font-mono text-[13px] tabular-nums text-zinc-300 sm:block sm:text-end">
                    {pool.capitalLabel}
                  </span>
                  <span className="text-end font-mono text-[14px] font-semibold tabular-nums text-white">
                    {pool.price}
                    <span className="ms-1 text-[11px] font-medium text-zinc-500">
                      USDT
                    </span>
                  </span>
                  <span className="col-span-2 font-mono text-[12px] tabular-nums text-zinc-500 sm:hidden">
                    {pool.capitalLabel} USDT
                  </span>
                </Link>
              </motion.div>
            ))}
          </motion.div>

          <motion.div
            className="mt-6"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.3, ease: motionEase, delay: 0.1 }}
          >
            <Link
              href="/funding"
              className="inline-flex items-center gap-2 rounded-md border border-brand-500/25 bg-brand-500/10 px-3.5 py-2 text-[13px] font-semibold text-brand-400 transition hover:border-brand-500/40 hover:bg-brand-500/15"
            >
              {t(lang, "landing.poolsCta")}
              <span aria-hidden>{arrow}</span>
            </Link>
          </motion.div>
        </div>
      </section>

      <section className="bg-surface-sunken">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <motion.div
            initial={reduceMotion ? false : fadeUpViewport.initial}
            whileInView={reduceMotion ? undefined : fadeUpViewport.whileInView}
            viewport={fadeUpViewport.viewport}
            transition={fadeUpViewport.transition}
          >
            <SectionHead
              tag={t(lang, "landing.pillarsTag")}
              title={t(lang, "landing.pillarsTitle")}
              body={t(lang, "landing.pillarsBody")}
              headingFont={headingFont}
            />
          </motion.div>

          <motion.ul
            className="mt-10 grid gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-2 lg:grid-cols-3"
            initial="initial"
            whileInView="animate"
            viewport={{ once: true, margin: "-40px" }}
            variants={reduceMotion ? undefined : listStagger}
          >
            {PRODUCTS.map((item) => (
              <motion.li
                key={item.href}
                className="bg-[#0c0c0e]"
                variants={reduceMotion ? undefined : listItem}
                whileHover={
                  reduceMotion ? undefined : { backgroundColor: "rgba(255,255,255,0.03)" }
                }
              >
                <Link
                  href={item.href}
                  className="group flex h-full flex-col px-5 py-5 transition hover:bg-white/[0.025]"
                >
                  <span
                    className={`${headingFont} text-[15px] font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
                  >
                    {t(lang, item.title)}
                  </span>
                  <span className="mt-2 flex-1 text-[13px] leading-relaxed text-zinc-400">
                    {t(lang, item.body)}
                  </span>
                  <span
                    aria-hidden
                    className="mt-4 text-[13px] text-brand-400/70 transition group-hover:text-brand-400"
                  >
                    {arrow}
                  </span>
                </Link>
              </motion.li>
            ))}
          </motion.ul>
        </div>
      </section>

      <section className="relative">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_90%_at_50%_110%,rgba(4,172,121,0.14),transparent_55%)]"
          aria-hidden
        />
        <motion.div
          className="relative mx-auto flex max-w-6xl flex-col items-start px-5 py-16 sm:px-8 sm:py-24"
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5, ease: motionEase }}
        >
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
            <motion.div
              whileHover={reduceMotion ? undefined : { scale: 1.03 }}
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
            >
              <Link
                href="/futures"
                className="inline-flex h-11 items-center gap-2 rounded-md bg-brand-500 px-6 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
              >
                {t(lang, "landing.ctaPrimary")}
                <span aria-hidden>{arrow}</span>
              </Link>
            </motion.div>
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center rounded-md border border-white/[0.12] bg-transparent px-6 text-[13px] font-semibold text-white transition hover:border-white/20 hover:bg-white/[0.05]"
            >
              {t(lang, "landing.ctaRegister")}
            </Link>
            <Link
              href="/practice"
              className="inline-flex h-11 items-center px-3 text-[13px] font-medium text-zinc-500 transition hover:text-zinc-300"
            >
              {t(lang, "landing.ctaPractice")}
            </Link>
          </div>
        </motion.div>
      </section>
    </div>
  );
}
