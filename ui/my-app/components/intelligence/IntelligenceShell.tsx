"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

const NAV = [
  { href: "/intelligence", key: "intel.nav.home", exact: true },
  { href: "/intelligence/performance", key: "intel.nav.performance" },
  { href: "/intelligence/assets", key: "intel.nav.assets" },
  { href: "/intelligence/positions", key: "intel.nav.positions" },
  { href: "/intelligence/agents", key: "intel.nav.agents" },
  { href: "/intelligence/quant", key: "intel.nav.quant" },
  { href: "/market-scanner", key: "scanner.nav" },
  { href: "/intelligence/risk", key: "intel.nav.risk" },
  { href: "/intelligence/analytics", key: "intel.nav.analytics" },
  { href: "/intelligence/calendar", key: "intel.nav.calendar" },
  { href: "/intelligence/statistics", key: "intel.nav.statistics" },
  { href: "/intelligence/insights", key: "intel.nav.insights" },
  { href: "/intelligence/achievements", key: "intel.nav.achievements" },
  { href: "/intelligence/leaderboard", key: "intel.nav.leaderboard" },
] as const;

export default function IntelligenceShell({
  title,
  subtitle,
  children,
  actions,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const pathname = usePathname();

  return (
    <div className="relative min-h-0 flex-1 bg-[#09090b] text-zinc-200" dir={dir}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_70%_80%_at_40%_-20%,rgba(4,172,121,0.14),transparent_70%)]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
              CELORAX · {t(lang, "nav.intelligence")}
            </p>
            <h1 className="mt-1.5 font-[family-name:var(--font-display)] text-[clamp(1.45rem,3vw,2rem)] font-semibold tracking-tight text-white">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-zinc-500">
                {subtitle}
              </p>
            ) : null}
          </div>
          {actions}
        </header>

        <nav className="mt-6 flex gap-1 overflow-x-auto border-b border-white/[0.06] pb-2">
          {NAV.map((item) => {
            const active =
              "exact" in item && item.exact
                ? pathname === item.href
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 rounded-lg px-3 py-2 text-[12px] font-medium transition ${
                  active
                    ? "bg-white/[0.1] text-white"
                    : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"
                }`}
              >
                {t(lang, item.key)}
              </Link>
            );
          })}
        </nav>

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
