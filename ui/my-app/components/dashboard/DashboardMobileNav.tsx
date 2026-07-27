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
import { useDashboardNavBadges } from "@/lib/useDashboardNavBadges";

const tabs = [
  { href: "/dashboard", labelKey: "dashNav.home" as const, icon: Home, exact: true },
  {
    href: "/dashboard/signals",
    labelKey: "dashNav.signals" as const,
    icon: Radio,
    badge: "signal" as const,
  },
  {
    href: "/dashboard/positions",
    labelKey: "dashNav.positions" as const,
    icon: ChartCandlestick,
    badge: "positions" as const,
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

function NavPulse({ tone }: { tone: "warn" | "profit" }) {
  const color =
    tone === "warn" ? "bg-warn-500" : "bg-profit-500";
  return (
    <span
      className="pointer-events-none absolute -end-0.5 -top-0.5 flex h-2 w-2"
      aria-hidden
    >
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${color}`}
      />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

export default function DashboardMobileNav() {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const { signalAlarm, hasOpenPositions } = useDashboardNavBadges();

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
          const showSignal = tab.badge === "signal" && signalAlarm;
          const showPos = tab.badge === "positions" && hasOpenPositions;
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
                <span className="relative inline-flex">
                  <Icon size={18} strokeWidth={active ? 2.4 : 1.8} />
                  {showSignal && <NavPulse tone="warn" />}
                  {showPos && <NavPulse tone="profit" />}
                </span>
                <span className="truncate">{t(lang, tab.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
