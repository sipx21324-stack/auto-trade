"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import EnamadBadge from "@/components/EnamadBadge";

export default function LandingHero() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  return (
    <div className="relative bg-background" dir={dir}>
      {/* ── Hero: one composition ─────────────────────────────── */}
      <section className="relative flex min-h-[calc(100dvh-3.5rem)] flex-col overflow-hidden">
        <div className="absolute inset-0">
          <Image
            src="/brand/celorax-mascot.jpg"
            alt=""
            fill
            priority
            className="landing-hero-media object-cover object-[center_28%] sm:object-[center_22%]"
            sizes="100vw"
          />
          <div
            className="absolute inset-0 bg-[linear-gradient(180deg,rgb(9_9_11_/_0.2)_0%,rgb(9_9_11_/_0.45)_38%,rgb(9_9_11_/_0.88)_72%,#09090b_100%)]"
            aria-hidden
          />
          <div
            className="absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgb(4_172_121_/_0.18),transparent_58%)]"
            aria-hidden
          />
          <div
            className="landing-scanline pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/70 to-transparent"
            aria-hidden
          />
        </div>

        <div className="relative z-10 mt-auto mx-auto flex w-full max-w-6xl flex-col items-start px-6 pb-14 pt-28 sm:px-10 sm:pb-20 lg:pb-24">
          <p className="landing-fade-up font-[family-name:var(--font-display)] text-[clamp(3.25rem,12vw,7rem)] font-bold leading-[0.88] tracking-[0.16em] text-foreground">
            CELORAX
          </p>

          <div className="landing-fade-up landing-delay-1 mt-5 h-px w-24 bg-gradient-to-r from-brand-400 to-transparent sm:w-32" />

          <h1 className="landing-fade-up landing-delay-1 mt-6 max-w-2xl font-[family-name:var(--font-display)] text-[clamp(1.25rem,3.2vw,1.9rem)] font-semibold leading-snug tracking-tight text-foreground/95">
            {t(lang, "landing.headline")}
          </h1>

          <p className="landing-fade-up landing-delay-2 mt-4 max-w-lg text-[15px] leading-relaxed text-zinc-300/85 sm:text-base">
            {t(lang, "landing.sub")}
          </p>

          <div className="landing-fade-up landing-delay-3 mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="landing-cta-pulse inline-flex items-center justify-center rounded-lg bg-brand-500 px-6 py-3 text-[13px] font-semibold tracking-wide text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "landing.ctaPrimary")}
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center justify-center rounded-lg border border-white/14 bg-black/25 px-6 py-3 text-[13px] font-semibold tracking-wide text-foreground backdrop-blur-sm transition hover:border-brand-400/45 hover:bg-brand-500/10"
            >
              {t(lang, "landing.ctaSecondary")}
            </Link>
          </div>
        </div>
      </section>

      {/* ── One job: what the terminal is ─────────────────────── */}
      <section className="relative overflow-hidden border-t border-border-subtle">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_80%_at_100%_50%,rgb(4_172_121_/_0.08),transparent_55%),radial-gradient(ellipse_40%_60%_at_0%_80%,rgb(56_189_248_/_0.05),transparent_50%)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-6 py-20 sm:px-10 sm:py-28">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
            {t(lang, "landing.tag")}
          </p>
          <h2 className="mt-4 max-w-3xl font-[family-name:var(--font-display)] text-[clamp(1.6rem,4vw,2.6rem)] font-semibold leading-[1.15] tracking-tight text-foreground">
            {t(lang, "landing.sectionTitle")}
          </h2>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted sm:text-base">
            {t(lang, "landing.sectionBody")}
          </p>
        </div>
      </section>

      {/* ── One job: open the desk ───────────────────────────── */}
      <section className="relative border-t border-border-subtle">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 py-20 sm:px-10 sm:py-24">
          <h2 className="max-w-xl font-[family-name:var(--font-display)] text-[clamp(1.45rem,3.4vw,2.1rem)] font-semibold tracking-tight text-foreground">
            {t(lang, "landing.ctaTitle")}
          </h2>
          <p className="max-w-lg text-[15px] leading-relaxed text-muted">
            {t(lang, "landing.ctaBody")}
          </p>
          <Link
            href="/dashboard"
            className="mt-1 inline-flex items-center gap-2 rounded-lg bg-brand-500 px-6 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
          >
            {t(lang, "landing.ctaPrimary")}
            <span aria-hidden className="text-base leading-none">
              {dir === "rtl" ? "←" : "→"}
            </span>
          </Link>
          <div className="gold-rule mt-6 w-full max-w-sm" aria-hidden />
        </div>
      </section>

      <footer className="border-t border-border-subtle px-6 py-8 sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.2em] text-foreground">
              CELORAX
            </p>
            <p className="mt-1 text-[11px] tracking-[0.18em] text-brand-400/80">
              BUILD BEYOND LIMITS
            </p>
          </div>
          <p className="text-[12px] text-muted">{t(lang, "landing.footer")}</p>
        </div>
      </footer>

      <EnamadBadge />
    </div>
  );
}
