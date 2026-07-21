"use client";

import Link from "next/link";
import { t } from "@/lib/i18n/register";
import { useLanguage } from "@/lib/i18n/context";
import TradingSidebar from "@/components/TradingSidebar";
import SidebarOrderBook from "@/components/SidebarOrderBook";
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
}

export default function DashboardSidebar({ user, accounts }: DashboardSidebarProps) {
  const { lang } = useLanguage();

  return (
    <aside className="order-1 flex flex-col justify-between p-6 sm:order-2 sm:w-80 lg:w-96 overflow-y-auto">
      <div className="flex flex-col gap-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center bg-brand-500 text-white font-bold rounded-lg">
            A
          </div>
          <span className="text-base font-semibold tracking-tight text-foreground">
            Auto&nbsp;Trade
          </span>
        </div>

        {/* Profile / Auth */}
        <div className="rounded-2xl p-5 bg-surface shadow-sm">
          {user ? (
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center bg-brand-500 text-xl font-bold text-white rounded-2xl">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold text-foreground">
                    {user.name}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {user.email}
                  </p>
                </div>
              </div>

              {user.role && (
                <span className="w-fit bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-600 dark:text-brand-300">
                  {user.role.name}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl bg-surface-sunken p-4">
                <p className="text-sm text-foreground/70">
                  {t(lang, "dash.notSignedIn")}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {t(lang, "dash.signinHint")}
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <Link
                  href="/login"
                  className="rounded-xl bg-brand-500 px-4 py-2.5 text-center text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t(lang, "dash.signin")}
                </Link>
                <Link
                  href="/register"
                  className="rounded-xl bg-surface-sunken px-4 py-2.5 text-center text-sm font-medium text-foreground transition-colors hover:bg-brand-500/5"
                >
                  {t(lang, "dash.createAccount")}
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Trading: Account + Bet Panel + Leverage */}
        {user && (
          <div className="rounded-2xl p-5 bg-surface shadow-sm">
            <TradingSidebar accounts={accounts} userId={user ? `u:${user.id}` : null} />
          </div>
        )}

        {/* Order Book */}
        <div className="rounded-2xl mt-6 order-2 p-5 bg-surface shadow-sm">
          <SidebarOrderBook />
        </div>
      </div>

      <div className="mt-6 pt-4">
        <p className="text-xs text-muted">
          {t(lang, "dash.copyright").replace("{year}", String(new Date().getFullYear()))}
        </p>
      </div>
    </aside>
  );
}