"use client";

import Link from "next/link";
import ContentShell from "@/components/ContentShell";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function AboutClient() {
  const { lang } = useLanguage();

  const pillars = [
    ["about.p1Title", "about.p1Body"],
    ["about.p2Title", "about.p2Body"],
    ["about.p3Title", "about.p3Body"],
  ] as const;

  return (
    <ContentShell
      eyebrow={`CELORAX · ${t(lang, "nav.about")}`}
      title={t(lang, "about.headline")}
      subtitle={t(lang, "about.sub")}
    >
      <div className="space-y-8 text-[15px] leading-relaxed text-zinc-400">
        <p>{t(lang, "about.body1")}</p>
        <p>{t(lang, "about.body2")}</p>
      </div>

      <ol className="mt-10 grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-3">
        {pillars.map(([title, body], i) => (
          <li key={title} className="bg-[#09090b] px-5 py-5">
            <span className="font-mono text-[11px] text-brand-400">0{i + 1}</span>
            <h2 className="mt-2 text-[14px] font-semibold text-white">
              {t(lang, title)}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">
              {t(lang, body)}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href="/partners"
          className="bg-brand-500 px-4 py-2.5 text-[13px] font-semibold text-black transition hover:bg-brand-400"
        >
          {t(lang, "nav.partners")}
        </Link>
        <Link
          href="/developers"
          className="border border-white/14 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-brand-400/45"
        >
          {t(lang, "nav.api")}
        </Link>
        <a
          href="mailto:info@celorax.com"
          className="border border-white/14 px-4 py-2.5 text-[13px] font-semibold text-zinc-300 transition hover:text-white"
        >
          info@celorax.com
        </a>
      </div>
    </ContentShell>
  );
}
