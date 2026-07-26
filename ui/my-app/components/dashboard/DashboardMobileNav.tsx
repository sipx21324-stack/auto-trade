"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  ChartCandlestick,
  Headphones,
  Home,
  Radio,
  Settings2,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const tabs = [
  { href: "/dashboard", labelKey: "dashNav.home" as const, icon: Home, exact: true },
  {
    href: "/dashboard/signals",
    labelKey: "dashNav.signals" as const,
    icon: Radio,
  },
  {
    href: "/dashboard/positions",
    labelKey: "dashNav.positions" as const,
    icon: ChartCandlestick,
  },
  {
    href: "/dashboard/trade",
    labelKey: "dashNav.trade" as const,
    icon: Settings2,
  },
  { href: "/dashboard/ai", labelKey: "dashNav.ai" as const, icon: Bot },
  {
    href: "/dashboard/support",
    labelKey: "dashNav.support" as const,
    icon: Headphones,
  },
];

export default function DashboardMobileNav() {
  const pathname = usePathname();
  const { lang } = useLanguage();

  return (
    <nav
      className="safe-pb shrink-0 border-t border-border-subtle bg-surface/95 backdrop-blur lg:hidden"
      aria-label="Dashboard"
    >
      <ul className="mx-auto flex max-w-lg items-stretch justify-around px-0.5 pt-1.5 pb-[max(0.35rem,env(safe-area-inset-bottom))]">
        {tabs.map((tab) => {
          const active = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="min-w-0 flex-1">
              <Link
                href={tab.href}
                className={`flex flex-col items-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[9px] font-semibold leading-tight transition ${
                  active
                    ? "text-brand-500"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <Icon size={18} strokeWidth={active ? 2.4 : 1.8} />
                <span className="truncate">{t(lang, tab.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
