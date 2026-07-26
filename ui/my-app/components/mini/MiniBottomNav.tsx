"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, Home, UserRound } from "lucide-react";

const tabs = [
  { href: "/m", label: "Home", icon: Home, exact: true },
  { href: "/m/positions", label: "Positions", icon: Briefcase },
  { href: "/m/profile", label: "Profile", icon: UserRound },
];

export default function MiniBottomNav() {
  const path = usePathname();

  return (
    <nav className="safe-pb sticky bottom-0 z-40 border-t border-white/10 bg-[#0b0d12]/95 backdrop-blur">
      <ul className="mx-auto flex max-w-lg items-stretch justify-around px-2 py-2">
        {tabs.map((t) => {
          const active = t.exact
            ? path === t.href
            : path === t.href || path.startsWith(t.href + "/");
          const Icon = t.icon;
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition ${
                  active ? "text-[#3dd68c]" : "text-white/45 hover:text-white/80"
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
