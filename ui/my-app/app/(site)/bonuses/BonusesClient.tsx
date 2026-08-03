"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Gift } from "lucide-react";
import { api } from "@/lib/api-client";
import { BONUS_OFFERS, type BonusOffer } from "@/lib/bonuses";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

function BonusCard({
  offer,
  lang,
  dir,
  busy,
  onClaim,
}: {
  offer: BonusOffer;
  lang: ReturnType<typeof useLanguage>["lang"];
  dir: "rtl" | "ltr";
  busy: boolean;
  onClaim: () => void;
}) {
  const Chevron = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <article
      className="relative overflow-hidden border border-white/[0.08] bg-[#0c0c0e]"
      style={{
        boxShadow: offer.featured
          ? `inset 0 0 0 1px ${offer.accent}33`
          : undefined,
      }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-40"
        style={{
          background: `radial-gradient(ellipse 80% 100% at 50% -30%, ${offer.accentSoft}, transparent 70%)`,
        }}
        aria-hidden
      />

      <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-stretch sm:p-7">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            {offer.badgeKey ? (
              <span
                className="rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  backgroundColor: offer.accentSoft,
                  color: offer.accent,
                }}
              >
                {t(lang, offer.badgeKey)}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
              <Gift size={13} strokeWidth={2} style={{ color: offer.accent }} />
              {t(lang, "bonus.tag")}
            </span>
          </div>

          <h2 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(1.25rem,2.8vw,1.65rem)] font-semibold leading-tight text-white">
            {t(lang, offer.titleKey)}
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-zinc-400">
            {t(lang, offer.subtitleKey)}
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-zinc-500">
            {t(lang, offer.bodyKey)}
          </p>

          <ul className="mt-5 space-y-2 border-t border-white/[0.06] pt-4">
            {offer.ruleKeys.map((key) => (
              <li
                key={key}
                className="flex gap-2 text-[13px] leading-relaxed text-zinc-400"
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: offer.accent }}
                />
                {t(lang, key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex w-full shrink-0 flex-col justify-between gap-4 border-t border-white/[0.06] pt-5 sm:w-[220px] sm:border-s sm:border-t-0 sm:ps-6 sm:pt-0">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              {t(lang, "bonus.accountSize")}
            </p>
            <p
              className="mt-1 font-mono text-[2rem] font-semibold tabular-nums leading-none"
              style={{ color: offer.accent }}
            >
              ${offer.amountUsdt}
            </p>
            <p className="mt-1 text-[12px] text-zinc-500">USDT</p>

            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              {t(lang, "bonus.market")}
            </p>
            <p className="mt-1.5 text-[14px] font-semibold text-white">
              {t(lang, offer.marketKey)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
              {offer.marketSymbol}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClaim}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold text-[#09090b] transition hover:brightness-110 disabled:opacity-50"
              style={{ backgroundColor: offer.accent }}
            >
              {busy ? t(lang, "bonus.claiming") : t(lang, "bonus.claim")}
              <Chevron size={15} strokeWidth={2.5} />
            </button>
            <Link
              href={offer.tradeHref}
              className="inline-flex items-center justify-center border border-white/14 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-white/30"
            >
              {t(lang, "bonus.tradeCta")}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function BonusesClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );

  async function claimBonus(offer: BonusOffer) {
    setFlash(null);
    setBusyId(offer.id);
    try {
      await api.get("/auth/profile");
    } catch {
      setBusyId(null);
      router.push(`/login?next=/bonuses`);
      return;
    }

    // Claim API lands later — for now guide the user to the gold desk.
    setFlash({ ok: true, msg: t(lang, "bonus.claimSoon") });
    setBusyId(null);
    router.push(offer.tradeHref);
  }

  return (
    <div className="relative bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_70%_80%_at_50%_-20%,rgba(212,175,55,0.14),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
        <header className="border-b border-white/[0.07] pb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            CELORAX · {t(lang, "nav.bonuses")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.5rem,3.4vw,2.15rem)] font-semibold leading-tight tracking-tight text-white">
            {t(lang, "bonus.headline")}
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-zinc-400 sm:text-[15px]">
            {t(lang, "bonus.sub")}
          </p>
        </header>

        {flash ? (
          <p
            className={`mt-5 border px-3 py-2 text-[13px] ${
              flash.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {flash.msg}
          </p>
        ) : null}

        <section className="mt-8 space-y-4">
          {BONUS_OFFERS.map((offer) => (
            <BonusCard
              key={offer.id}
              offer={offer}
              lang={lang}
              dir={dir}
              busy={busyId === offer.id}
              onClaim={() => void claimBonus(offer)}
            />
          ))}
        </section>

        <ol className="mt-10 grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-3">
          {(
            [
              ["bonus.how1Title", "bonus.how1Body"],
              ["bonus.how2Title", "bonus.how2Body"],
              ["bonus.how3Title", "bonus.how3Body"],
            ] as const
          ).map(([title, body], i) => (
            <li key={title} className="bg-[#09090b] px-4 py-4 sm:px-5">
              <span className="font-mono text-[11px] tabular-nums text-[#D4AF37]">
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
      </div>
    </div>
  );
}
