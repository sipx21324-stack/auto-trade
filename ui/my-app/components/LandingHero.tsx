"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import EnamadBadge from "@/components/EnamadBadge";
import LandingDeskPreview from "@/components/LandingDeskPreview";
import { api } from "@/lib/api-client";
import { FUNDING_PLANS } from "@/lib/funding-plans";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { headingFontClass } from "@/lib/typography";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";

/* ─── Final wireframe data ──────────────────────────────────── */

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
] as const;

const ASSETS = [
  "landing.assetCrypto",
  "landing.assetMetals",
  "landing.assetStocks",
  "landing.assetForex",
] as const;

type TickerRow = {
  symbol: string;
  underlying: string;
  last: number | null;
  change24hPct: number | null;
};

function shortLabel(symbol: string, underlying?: string) {
  const u = (underlying ?? "").trim().toUpperCase();
  if (u) return u;
  return symbol.replace(/-SWAP-USDT$/i, "").replace(/USDT$/i, "") || symbol;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
      {children}
    </p>
  );
}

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
      <SectionLabel>{tag}</SectionLabel>
      <h2
        className={`mt-4 ${headingFont} text-[clamp(1.8rem,4.4vw,2.85rem)] font-semibold leading-[1.08] tracking-tight text-white`}
      >
        {title}
      </h2>
      <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-zinc-400 sm:text-[16px]">
        {body}
      </p>
    </header>
  );
}

function LiveTape() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [rows, setRows] = useState<TickerRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await api.get<{ rows?: TickerRow[] }>(
          "/toobit/market/overview",
          { params: { limit: 12, assetClass: "crypto", status: "TRADING" } },
        );
        if (!cancelled && Array.isArray(res.data?.rows)) {
          setRows(res.data.rows.slice(0, 8));
        }
      } catch {
        /* empty */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const tape = rows.length > 0 ? [...rows, ...rows] : [];

  return (
    <div className="landing-fade-in-soft">
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 sm:px-10">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className="landing-board-live h-1.5 w-1.5 rounded-full bg-brand-400"
                aria-hidden
              />
              <SectionLabel>{t(lang, "landing.liveMarkets")}</SectionLabel>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {ASSETS.map((key) => (
                <Link
                  key={key}
                  href="/market"
                  className="text-[12px] font-semibold tracking-[0.1em] text-zinc-500 transition hover:text-white"
                >
                  {t(lang, key)}
                </Link>
              ))}
            </div>
          </div>
          <Link
            href="/market"
            className="text-[12px] font-semibold text-brand-400 transition hover:text-brand-300"
          >
            {t(lang, "landing.liveMarketsCta")}
            <span aria-hidden className="ms-1.5">
              {dir === "rtl" ? "←" : "→"}
            </span>
          </Link>
        </div>
      </div>

      {tape.length > 0 ? (
        <div className="relative mt-7 overflow-hidden border-y border-white/[0.06] bg-white/[0.015]">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-14 bg-gradient-to-r from-[#09090b] to-transparent"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-[#09090b] to-transparent"
            aria-hidden
          />
          <ul className="market-marquee flex w-max gap-0">
            {tape.map((r, i) => {
              const up =
                r.change24hPct != null && Number.isFinite(r.change24hPct)
                  ? r.change24hPct >= 0
                  : null;
              return (
                <li
                  key={`${r.symbol}-${i}`}
                  className="shrink-0 border-e border-white/[0.05]"
                >
                  <Link
                    href={`/futures?symbol=${encodeURIComponent(r.symbol)}`}
                    className="group flex items-baseline gap-3 px-5 py-3.5 transition hover:bg-white/[0.03]"
                  >
                    <span className="text-[11px] font-semibold tracking-wide text-zinc-500 transition group-hover:text-zinc-300">
                      {shortLabel(r.symbol, r.underlying)}
                    </span>
                    <span className="font-mono text-[13px] tabular-nums text-white">
                      {fmtMarketPrice(r.last)}
                    </span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        up == null
                          ? "text-zinc-600"
                          : up
                            ? "text-brand-400"
                            : "text-loss-500"
                      }`}
                    >
                      {fmtMarketPct(r.change24hPct)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="mx-auto mt-7 h-[52px] max-w-6xl border-y border-dashed border-white/[0.08]" />
      )}
    </div>
  );
}

export default function LandingHero() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const arrow = dir === "rtl" ? "←" : "→";
  const headingFont = headingFontClass(dir);

  return (
    <div
      className="landing-root relative bg-[#09090b] text-zinc-200"
      dir={dir}
      style={
        {
          "--landing-ink": "#09090b",
          "--landing-brand": "#04ac79",
        } as React.CSSProperties
      }
    >
      {/* ════════════════════════════════════════════════════════
          1 · HERO — brand · headline · CTA · full-bleed media
          ════════════════════════════════════════════════════════ */}
      <section className="relative z-0 flex min-h-[calc(100dvh-3.5rem)] flex-col overflow-hidden">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <Image
            src="/brand/celorax-hero.jpg"
            alt=""
            fill
            priority
            className="landing-hero-media object-cover object-[72%_center] sm:object-[68%_38%]"
            sizes="100vw"
          />
          <div className="absolute inset-0 bg-[linear-gradient(105deg,rgb(9_9_11_/_0.92)_0%,rgb(9_9_11_/_0.72)_38%,rgb(9_9_11_/_0.35)_62%,rgb(9_9_11_/_0.55)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(9_9_11_/_0.35)_0%,transparent_28%,rgb(9_9_11_/_0.55)_72%,#09090b_100%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_45%_at_20%_80%,rgb(4_172_121_/_0.16),transparent_55%)]" />
          <div className="landing-scanline absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/80 to-transparent" />
        </div>

        <div className="relative z-0 mx-auto mt-auto flex w-full max-w-6xl flex-col items-start px-6 pb-16 pt-28 sm:px-10 sm:pb-24">
          <p className="landing-fade-up font-latin-display text-[clamp(3.6rem,14vw,7.75rem)] font-bold leading-[0.84] tracking-[0.14em] text-white">
            CELORAX
          </p>

          <div
            className="landing-fade-up landing-delay-1 mt-5 flex items-center gap-3"
            aria-hidden
          >
            <div className="h-px w-16 bg-gradient-to-r from-brand-400 to-transparent sm:w-28" />
            <span className="text-[10px] font-semibold tracking-[0.28em] text-brand-400/90">
              BUILD BEYOND LIMITS
            </span>
          </div>

          <h1
            className={`landing-fade-up landing-delay-1 mt-7 max-w-xl ${headingFont} text-[clamp(1.4rem,3.7vw,2.15rem)] font-semibold leading-snug tracking-tight text-white`}
          >
            {t(lang, "landing.headline")}
          </h1>

          <p className="landing-fade-up landing-delay-2 mt-4 max-w-md text-[15px] leading-relaxed text-zinc-300/90 sm:text-base">
            {t(lang, "landing.sub")}
          </p>

          <div className="landing-fade-up landing-delay-3 mt-9 flex flex-wrap items-center gap-3">
            <Link
              href="/futures"
              className="landing-cta-pulse inline-flex h-12 items-center justify-center bg-brand-500 px-8 text-[13px] font-semibold tracking-wide text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "landing.ctaPrimary")}
            </Link>
            <Link
              href="/wallet"
              className="inline-flex h-12 items-center justify-center border border-white/18 bg-black/35 px-8 text-[13px] font-semibold tracking-wide text-white backdrop-blur-[3px] transition hover:border-brand-400/55 hover:bg-brand-500/10"
            >
              {t(lang, "landing.ctaSecondary")}
            </Link>
          </div>
        </div>
      </section>

      {/* ════════════════════════════════════════════════════════
          2 · MARKETS — live marquee tape
          ════════════════════════════════════════════════════════ */}
      <section className="border-t border-white/[0.06] py-12 sm:py-14">
        <LiveTape />
      </section>

      {/* ════════════════════════════════════════════════════════
          3 · PATH — wallet → trade → pool
          ════════════════════════════════════════════════════════ */}
      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-10 sm:py-24">
          <SectionHead
            tag={t(lang, "landing.flowTag")}
            title={t(lang, "landing.flowTitle")}
            body={t(lang, "landing.flowBody")}
            headingFont={headingFont}
          />

          <ol className="mt-14 grid border-t border-white/[0.07] sm:grid-cols-3">
            {FLOW.map((step, i) => (
              <li
                key={step.n}
                className={`group border-b border-white/[0.07] py-9 sm:border-b-0 sm:px-8 sm:py-12 sm:first:ps-0 sm:last:pe-0 ${
                  i < FLOW.length - 1 ? "sm:border-e" : ""
                }`}
              >
                <Link href={step.href} className="block">
                  <span
                    className={`${headingFont} text-[1.85rem] font-bold tabular-nums tracking-tight text-brand-400/90 transition group-hover:text-brand-300`}
                  >
                    {step.n}
                  </span>
                  <h3
                    className={`mt-5 ${headingFont} text-lg font-semibold tracking-tight text-white transition group-hover:text-brand-300`}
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

      {/* ════════════════════════════════════════════════════════
          4 · DESK — product visual anchor
          ════════════════════════════════════════════════════════ */}
      <section className="relative border-t border-white/[0.06]">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_70%_at_100%_10%,rgb(4_172_121_/_0.09),transparent_55%)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-6 py-16 sm:px-10 sm:py-24">
          <SectionHead
            tag={t(lang, "landing.deskTag")}
            title={t(lang, "landing.deskTitle")}
            body={t(lang, "landing.deskBody")}
            headingFont={headingFont}
          />
          <div className="landing-fade-in-soft mt-11">
            <LandingDeskPreview />
          </div>
          <div className="mt-8">
            <Link
              href="/futures"
              className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand-400 transition hover:text-brand-300"
            >
              {t(lang, "landing.deskCta")}
              <span aria-hidden>{arrow}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ════════════════════════════════════════════════════════
          5 · PRIZE POOLS — capital ladder
          ════════════════════════════════════════════════════════ */}
      <section className="relative border-t border-white/[0.06]">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_48%_65%_at_0%_100%,rgba(245,158,11,0.055),transparent_50%)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-6 py-16 sm:px-10 sm:py-24">
          <SectionHead
            tag={t(lang, "landing.poolsTag")}
            title={t(lang, "landing.poolsTitle")}
            body={t(lang, "landing.poolsBody")}
            headingFont={headingFont}
          />

          <div className="mt-12 border-y border-white/[0.07]">
            <div className="hidden grid-cols-[1fr_8rem_6.5rem] gap-6 border-b border-white/[0.07] py-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600 sm:grid">
              <span>{t(lang, "landing.poolsColPlan")}</span>
              <span className="text-end">{t(lang, "landing.poolsColCapital")}</span>
              <span className="text-end">{t(lang, "landing.poolsColEntry")}</span>
            </div>
            {FUNDING_PLANS.map((pool) => (
              <Link
                key={pool.id}
                href="/funding#prize-pools"
                className={`group grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 border-b border-white/[0.07] py-5 last:border-b-0 transition hover:bg-white/[0.025] sm:grid-cols-[1fr_8rem_6.5rem] sm:gap-6 ${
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

      {/* ════════════════════════════════════════════════════════
          6 · PRODUCTS — platform index
          ════════════════════════════════════════════════════════ */}
      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-10 sm:py-24">
          <SectionHead
            tag={t(lang, "landing.pillarsTag")}
            title={t(lang, "landing.pillarsTitle")}
            body={t(lang, "landing.pillarsBody")}
            headingFont={headingFont}
          />

          <ul className="mt-12 border-y border-white/[0.07]">
            {PRODUCTS.map((item, i) => (
              <li
                key={item.href}
                className={i > 0 ? "border-t border-white/[0.07]" : undefined}
              >
                <Link
                  href={item.href}
                  className="group grid gap-2 py-7 transition sm:grid-cols-[9.5rem_1fr_auto] sm:items-baseline sm:gap-10"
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

      {/* ════════════════════════════════════════════════════════
          7 · CLOSE CTA
          ════════════════════════════════════════════════════════ */}
      <section className="relative border-t border-white/[0.06]">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_90%_at_50%_110%,rgba(4,172,121,0.15),transparent_55%)]"
          aria-hidden
        />
        <div className="relative mx-auto flex max-w-6xl flex-col items-start px-6 py-20 sm:px-10 sm:py-28">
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
              className="inline-flex h-12 items-center gap-2 bg-brand-500 px-8 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "landing.ctaPrimary")}
              <span aria-hidden>{arrow}</span>
            </Link>
            <Link
              href="/register"
              className="inline-flex h-12 items-center justify-center border border-white/14 px-8 text-[13px] font-semibold text-white transition hover:border-brand-400/45 hover:bg-brand-500/10"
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

      {/* ════════════════════════════════════════════════════════
          FOOTER
          ════════════════════════════════════════════════════════ */}
      <footer className="border-t border-white/[0.06] px-6 py-10 sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-latin-display text-sm font-semibold tracking-[0.22em] text-white">
              CELORAX
            </p>
            <p className="mt-1.5 text-[10px] font-semibold tracking-[0.22em] text-brand-400/85">
              BUILD BEYOND LIMITS
            </p>
            <p className="mt-4 max-w-xs text-[12px] leading-relaxed text-zinc-500">
              {t(lang, "landing.footerBlurb")}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:items-end">
            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-zinc-500">
              {(
                [
                  ["/about", "nav.about"],
                  ["/developers", "nav.api"],
                  ["/partners", "nav.becomeBroker"],
                  ["/blog", "nav.blog"],
                  ["/faq", "nav.faq"],
                  ["/register", "nav.getstarted"],
                ] as const
              ).map(([href, key]) => (
                <Link
                  key={href}
                  href={href}
                  className="transition hover:text-white"
                >
                  {t(lang, key)}
                </Link>
              ))}
            </nav>
            <p className="text-[12px] text-zinc-600">
              {t(lang, "landing.footer")}
            </p>
          </div>
        </div>
      </footer>

      <EnamadBadge />
    </div>
  );
}
