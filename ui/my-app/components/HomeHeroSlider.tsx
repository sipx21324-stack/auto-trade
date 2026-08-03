"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import HeroSlideArt, {
  type HeroSlideArtId,
} from "@/components/home/HeroSlideArt";
import { motionEase } from "@/lib/motion";
import { headingFontClass } from "@/lib/typography";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t, type Lang } from "@/lib/i18n/register";

type Slide = {
  id: HeroSlideArtId;
  href: string;
};

const SLIDES: Slide[] = [
  { id: "bonus", href: "/bonuses" },
  { id: "trade", href: "/futures" },
  { id: "forex", href: "/futures" },
  { id: "funding", href: "/funding" },
  { id: "staking", href: "/staking" },
  { id: "portfolios", href: "/portfolios" },
  { id: "copy", href: "/copy-trade" },
  { id: "algo", href: "/dashboard" },
];

function slideCopy(lang: Lang, id: HeroSlideArtId) {
  switch (id) {
    case "bonus":
      return {
        title: t(lang, "home.slide.bonus.title"),
        sub: t(lang, "home.slide.bonus.sub"),
        cta: t(lang, "home.slide.bonus.cta"),
      };
    case "trade":
      return {
        title: t(lang, "home.slide.trade.title"),
        sub: t(lang, "home.slide.trade.sub"),
        cta: t(lang, "home.slide.trade.cta"),
      };
    case "forex":
      return {
        title: t(lang, "home.slide.forex.title"),
        sub: t(lang, "home.slide.forex.sub"),
        cta: t(lang, "home.slide.forex.cta"),
      };
    case "funding":
      return {
        title: t(lang, "home.slide.funding.title"),
        sub: t(lang, "home.slide.funding.sub"),
        cta: t(lang, "home.slide.funding.cta"),
      };
    case "staking":
      return {
        title: t(lang, "home.slide.staking.title"),
        sub: t(lang, "home.slide.staking.sub"),
        cta: t(lang, "home.slide.staking.cta"),
      };
    case "portfolios":
      return {
        title: t(lang, "home.slide.portfolios.title"),
        sub: t(lang, "home.slide.portfolios.sub"),
        cta: t(lang, "home.slide.portfolios.cta"),
      };
    case "copy":
      return {
        title: t(lang, "home.slide.copy.title"),
        sub: t(lang, "home.slide.copy.sub"),
        cta: t(lang, "home.slide.copy.cta"),
      };
    case "algo":
      return {
        title: t(lang, "home.slide.algo.title"),
        sub: t(lang, "home.slide.algo.sub"),
        cta: t(lang, "home.slide.algo.cta"),
      };
  }
}

const INTERVAL_MS = 6500;

export default function HomeHeroSlider() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotionPref = useReducedMotion();
  const headingFont = headingFontClass(dir);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const reduceMotion = !mounted || Boolean(reduceMotionPref);

  const go = useCallback((next: number) => {
    setIndex(((next % SLIDES.length) + SLIDES.length) % SLIDES.length);
  }, []);

  useEffect(() => {
    if (!mounted || paused || reduceMotionPref) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % SLIDES.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [mounted, paused, reduceMotionPref]);

  const slide = SLIDES[index]!;
  const copy = slideCopy(lang, slide.id);
  const secondaryHref = slide.id === "bonus" ? "/futures" : "/bonuses";
  const secondaryLabel =
    slide.id === "bonus"
      ? t(lang, "home.ctaTrade")
      : t(lang, "home.ctaBonus");

  return (
    <div
      className="relative mx-auto flex min-h-[min(100dvh,920px)] w-full max-w-6xl flex-col justify-between px-5 pb-0 pt-10 sm:px-8 sm:pt-14"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-10">
        <div className="max-w-xl">
          <p className="font-latin-display text-[clamp(2.75rem,12vw,5.5rem)] font-bold leading-[0.9] tracking-[0.08em] text-white">
            CELORAX
          </p>
          <p className="mt-3 font-latin-display text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
            BUILD BEYOND LIMITS
          </p>

          <div className="relative mt-6 min-h-[9.5rem] sm:min-h-[8.5rem]">
            {mounted && !reduceMotion ? (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={slide.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35, ease: motionEase }}
                >
                  <h1
                    className={`${headingFont} text-[clamp(1.35rem,3.6vw,2rem)] font-semibold leading-snug tracking-tight text-zinc-100`}
                  >
                    {copy.title}
                  </h1>
                  <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zinc-400">
                    {copy.sub}
                  </p>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div>
                <h1
                  className={`${headingFont} text-[clamp(1.35rem,3.6vw,2rem)] font-semibold leading-snug tracking-tight text-zinc-100`}
                >
                  {copy.title}
                </h1>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zinc-400">
                  {copy.sub}
                </p>
              </div>
            )}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href={slide.href}
              className="landing-cta-pulse inline-flex h-12 min-w-[9.5rem] items-center justify-center rounded-xl bg-brand-500 px-7 text-[14px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {copy.cta}
            </Link>
            <Link
              href={secondaryHref}
              className="inline-flex h-12 min-w-[9.5rem] items-center justify-center rounded-xl border border-white/16 bg-white/[0.04] px-7 text-[14px] font-semibold text-white backdrop-blur-sm transition hover:border-brand-400/50 hover:bg-brand-500/10"
            >
              {secondaryLabel}
            </Link>
          </div>

          <div className="mt-8 flex items-center gap-3">
            <button
              type="button"
              aria-label={t(lang, "home.slide.prev")}
              onClick={() => go(index - 1)}
              className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.05] text-zinc-400 transition hover:bg-white/[0.1] hover:text-white"
            >
              {dir === "rtl" ? (
                <ChevronRight size={16} />
              ) : (
                <ChevronLeft size={16} />
              )}
            </button>
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label="Hero slides"
            >
              {SLIDES.map((s, i) => {
                const active = i === index;
                const label = slideCopy(lang, s.id).title;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={label}
                    onClick={() => go(i)}
                    className={`h-1.5 rounded-full transition-all ${
                      active
                        ? "w-7 bg-brand-500"
                        : "w-1.5 bg-white/20 hover:bg-white/40"
                    }`}
                  />
                );
              })}
            </div>
            <button
              type="button"
              aria-label={t(lang, "home.slide.next")}
              onClick={() => go(index + 1)}
              className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.05] text-zinc-400 transition hover:bg-white/[0.1] hover:text-white"
            >
              {dir === "rtl" ? (
                <ChevronLeft size={16} />
              ) : (
                <ChevronRight size={16} />
              )}
            </button>
            <span className="ms-1 font-mono text-[11px] tabular-nums text-zinc-600">
              {String(index + 1).padStart(2, "0")} /{" "}
              {String(SLIDES.length).padStart(2, "0")}
            </span>
          </div>
        </div>

        <div className="relative w-full">
          {mounted && !reduceMotion ? (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={slide.id}
                initial={{ opacity: 0, scale: 0.98, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.99, y: -10 }}
                transition={{ duration: 0.4, ease: motionEase }}
              >
                <HeroSlideArt id={slide.id} />
              </motion.div>
            </AnimatePresence>
          ) : (
            <HeroSlideArt id={slide.id} />
          )}
        </div>
      </div>

      {mounted && !reduceMotionPref ? (
        <div className="pointer-events-none absolute inset-x-5 bottom-3 h-0.5 overflow-hidden rounded-full bg-white/[0.06] sm:inset-x-8 lg:bottom-6">
          <motion.div
            key={`progress-${index}-${paused}`}
            className="h-full bg-brand-500/80"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: paused ? 0 : 1 }}
            transition={
              paused
                ? { duration: 0 }
                : { duration: INTERVAL_MS / 1000, ease: "linear" }
            }
            style={{ transformOrigin: dir === "rtl" ? "right" : "left" }}
          />
        </div>
      ) : null}
    </div>
  );
}
