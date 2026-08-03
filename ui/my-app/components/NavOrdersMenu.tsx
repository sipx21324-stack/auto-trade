"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Bot,
  ClipboardList,
  FileText,
  History,
  Layers,
  RefreshCcw,
  ScrollText,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type OrderLink = {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;
  soon?: boolean;
};

const ORDER_LINKS: OrderLink[] = [
  {
    href: "/futures",
    labelKey: "orders.futures",
    icon: ScrollText,
  },
  {
    href: "/spot",
    labelKey: "orders.spot",
    icon: ArrowLeftRight,
  },
  {
    href: "/funding",
    labelKey: "orders.eventContracts",
    icon: FileText,
  },
  {
    href: "/bonuses",
    labelKey: "orders.prediction",
    icon: Sparkles,
    soon: true,
  },
  {
    href: "/spot",
    labelKey: "orders.dex",
    icon: Layers,
    soon: true,
  },
  {
    href: "/dashboard",
    labelKey: "orders.bots",
    icon: Bot,
  },
  {
    href: "/staking",
    labelKey: "orders.earn",
    icon: RefreshCcw,
  },
  {
    href: "/spot",
    labelKey: "orders.convert",
    icon: ArrowLeftRight,
  },
  {
    href: "/history",
    labelKey: "orders.purchaseHistory",
    icon: History,
  },
  {
    href: "/wallet",
    labelKey: "orders.depositWithdraw",
    icon: Wallet,
  },
];

export default function NavOrdersMenu() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative" dir={dir}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t(lang, "orders.title")}
        title={t(lang, "orders.title")}
        className={`grid h-9 w-9 place-items-center rounded-lg transition ${
          open
            ? "bg-white/[0.08] text-white"
            : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        <ClipboardList size={18} strokeWidth={1.75} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.55rem)] z-[80] w-[min(18.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-white/[0.08] bg-[#1a1a1c] shadow-[0_18px_50px_-20px_rgba(0,0,0,0.75)]"
        >
          <div className="border-b border-white/[0.06] px-4 py-3">
            <p className="text-[13px] font-medium text-zinc-400">
              {t(lang, "orders.title")}
            </p>
          </div>
          <ul className="max-h-[min(70vh,28rem)] overflow-y-auto py-1.5">
            {ORDER_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.labelKey}>
                  <Link
                    href={item.href}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-[13px] text-zinc-100 transition hover:bg-white/[0.05]"
                  >
                    <Icon
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0 text-zinc-300"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {t(lang, item.labelKey)}
                    </span>
                    {item.soon ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                        {t(lang, "nav.badgeSoon")}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
