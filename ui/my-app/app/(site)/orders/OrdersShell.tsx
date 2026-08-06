"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const TABS = [
  { href: "/orders/futures", key: "orders.tabFutures" },
  { href: "/orders/spot", key: "orders.tabSpot" },
] as const;

export default function OrdersShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { lang } = useLanguage();
  const pathname = usePathname();

  return (
    <main className="min-h-0 w-full flex-1 bg-[#09090b]">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-semibold text-white">
              {t(lang, "orders.title")}
            </h1>
            <p className="mt-1 text-[12px] text-zinc-500">
              {t(lang, "orders.subtitle")}
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/futures"
              className="rounded-lg border border-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-zinc-300 hover:border-sky-500/40 hover:text-white"
            >
              {t(lang, "orders.tradeFutures")}
            </Link>
            <Link
              href="/spot"
              className="rounded-lg border border-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-zinc-300 hover:border-sky-500/40 hover:text-white"
            >
              {t(lang, "orders.tradeSpot")}
            </Link>
          </div>
        </div>

        <div className="mt-5 flex gap-1 border-b border-white/[0.06]">
          {TABS.map((tab) => {
            const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`-mb-px border-b-2 px-3 py-2.5 text-[13px] font-semibold transition ${
                  active
                    ? "border-sky-500 text-white"
                    : "border-transparent text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {t(lang, tab.key)}
              </Link>
            );
          })}
        </div>

        <div className="mt-4">{children}</div>
      </div>
    </main>
  );
}
