"use client";

import Link from "next/link";
import { langMeta, t } from "@/lib/i18n/register";
import { useLanguage } from "@/lib/i18n/context";
import TradingSidebar from "@/components/TradingSidebar";
import TodayPnlCard from "@/components/TodayPnlCard";
import type { Account } from "@/lib/types";

type ProfileUser = {
  id: number;
  name: string;
  email: string;
  role?: { name: string; slug: string } | null;
};

interface DashboardSidebarProps {
  user: ProfileUser | null;
  accounts: Account[];
  /** Inside dashboard rail / mobile sheet — no duplicate chrome */
  embedded?: boolean;
}

/**
 * Trade ticket rail — account, session P&L, place order.
 */
export default function DashboardSidebar({
  user,
  accounts,
  embedded = false,
}: DashboardSidebarProps) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const userId = user ? `u:${user.id}` : null;

  return (
    <aside
      className={`flex w-full flex-col ${
        embedded
          ? "h-auto"
          : "h-full min-h-0 overflow-hidden border-border-subtle sm:border-l"
      }`}
    >
      <div
        className={
          embedded
            ? "flex flex-col gap-3"
            : "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-thin p-3 sm:p-4"
        }
      >
        {user ? (
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-xs font-bold text-brand-500">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-foreground">
                {user.name}
              </p>
              <p className="truncate text-[10px] text-muted">{user.email}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-sunken/40 p-3">
            <p className="text-sm text-foreground/80" dir={dir}>
              {t(lang, "dash.notSignedIn")}
            </p>
            <div className="flex gap-2">
              <Link
                href="/login"
                className="flex-1 rounded-lg bg-brand-500 py-2 text-center text-xs font-semibold text-[#09090b]"
              >
                {t(lang, "dash.signin")}
              </Link>
              <Link
                href="/register"
                className="flex-1 rounded-lg bg-surface py-2 text-center text-xs font-medium text-foreground"
              >
                {t(lang, "dash.createAccount")}
              </Link>
            </div>
          </div>
        )}

        {user && (
          <>
            <TodayPnlCard userId={userId} />
            <div className="rounded-xl border border-border-subtle bg-surface-sunken/30 p-3">
              <TradingSidebar accounts={accounts} userId={userId} />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
