"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { LogoutButton } from "../logout-button";

export type AdminNavItem = {
  href: string;
  label: string;
  badgeKey?: "funding" | "support";
};

type Props = {
  items: AdminNavItem[];
  email: string;
  roleLabel: string;
  canSeeFunding: boolean;
  canSeeSupport: boolean;
};

export default function AdminSidebar({
  items,
  email,
  roleLabel,
  canSeeFunding,
  canSeeSupport,
}: Props) {
  const pathname = usePathname();
  const [fundingPending, setFundingPending] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);

  const refreshBadges = useCallback(async () => {
    try {
      if (canSeeSupport) {
        const res = await api.get<{ unread?: number }>("/support/unread");
        setSupportUnread(Number(res.data?.unread ?? 0) || 0);
      }
    } catch {
      /* ignore */
    }
    try {
      if (canSeeFunding) {
        const res = await api.get<{ pending?: number }>(
          "/funding/admin/summary",
        );
        setFundingPending(Number(res.data?.pending ?? 0) || 0);
      }
    } catch {
      /* ignore */
    }
  }, [canSeeFunding, canSeeSupport]);

  useEffect(() => {
    void refreshBadges();
    const t = window.setInterval(() => void refreshBadges(), 20_000);
    return () => window.clearInterval(t);
  }, [refreshBadges]);

  // Refresh when navigating between admin pages
  useEffect(() => {
    void refreshBadges();
  }, [pathname, refreshBadges]);

  function badgeFor(key?: AdminNavItem["badgeKey"]) {
    if (key === "funding" && fundingPending > 0) return fundingPending;
    if (key === "support" && supportUnread > 0) return supportUnread;
    return 0;
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-white/[.08] bg-white/[.02] p-4">
      <Link
        href="/adminpanel"
        className="mb-8 flex items-center gap-2 px-2 text-lg font-bold text-zinc-50"
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-sm font-black text-white">
          A
        </span>
        Admin
      </Link>

      <nav className="flex flex-col gap-1">
        {items.map((item) => {
          const active =
            item.href === "/adminpanel"
              ? pathname === "/adminpanel"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const count = badgeFor(item.badgeKey);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? "bg-white/[.08] text-zinc-50"
                  : "text-zinc-400 hover:bg-white/[.06] hover:text-zinc-50"
              }`}
            >
              <span>{item.label}</span>
              {count > 0 ? (
                <span className="relative inline-flex items-center gap-1.5">
                  <span className="absolute -start-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-[#f6465d] shadow-[0_0_8px_rgba(246,70,93,0.8)]" />
                  <span className="ms-2 inline-grid min-w-[1.25rem] place-items-center rounded-full bg-[#f6465d] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {count > 99 ? "99+" : count}
                  </span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-4">
        <p className="px-3 text-xs text-zinc-500">{email}</p>
        <p className="mt-0.5 px-3 text-[11px] text-zinc-600">{roleLabel}</p>
        <div className="mt-3 px-1">
          <LogoutButton />
        </div>
      </div>
    </aside>
  );
}
