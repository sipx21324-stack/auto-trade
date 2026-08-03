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
  /** Inside dashboard rail / mobile — compact chrome */
  embedded?: boolean;
  onAccountChange?: (account: Account | null) => void;
  demoOnly?: boolean;
}

/**
 * Trade ticket rail — compact account strip + PnL + order ticket.
 */
export default function DashboardSidebar({
  user,
  accounts,
  embedded = false,
  onAccountChange,
  demoOnly = false,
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
            ? "flex flex-col gap-2"
            : "flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto scroll-thin p-3 sm:p-4"
        }
      >
        {!user ? (
          <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-sunken/40 px-2.5 py-2">
            <p className="min-w-0 flex-1 text-[11px] text-muted" dir={dir}>
              {t(lang, "dash.notSignedIn")}
            </p>
            <Link
              href="/login"
              className="shrink-0 rounded-md bg-brand-500 px-2.5 py-1 text-[11px] font-semibold text-[#09090b]"
            >
              {t(lang, "dash.signin")}
            </Link>
          </div>
        ) : (
          <>
            {/* Identity only on full rail — embedded already has page chrome */}
            {!embedded && (
              <div className="flex items-center gap-2 px-0.5">
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-brand-500/15 text-[11px] font-bold text-brand-500">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-foreground">
                    {user.name}
                  </p>
                  <p className="truncate text-[10px] text-muted">{user.email}</p>
                </div>
              </div>
            )}

            <TodayPnlCard userId={userId} compact />
            <TradingSidebar
              accounts={accounts.filter(
                (a) => Number(a.userId) === Number(user.id),
              )}
              userId={userId}
              onAccountChange={onAccountChange}
              demoOnly={demoOnly}
            />
          </>
        )}
      </div>
    </aside>
  );
}
