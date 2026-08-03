"use client";

import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta } from "@/lib/i18n/register";

export default function ContentShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  return (
    <div className="relative bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_70%_80%_at_50%_-20%,rgba(4,172,121,0.14),transparent_70%)]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[clamp(1.6rem,3.5vw,2.25rem)] font-semibold leading-tight tracking-tight text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-zinc-400">
            {subtitle}
          </p>
        )}
        <div className="mt-10">{children}</div>
      </div>
    </div>
  );
}
