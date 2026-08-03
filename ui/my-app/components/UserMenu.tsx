"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  ChevronRight,
  Copy,
  Gift,
  KeyRound,
  LogOut,
  Shield,
  Sparkles,
  Ticket,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { userLogout } from "@/app/(site)/logout/actions";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

export type UserMenuProfile = {
  name: string;
  email?: string | null;
  id?: number | null;
  kycStatus?: string | null;
};

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain || !local) return email;
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

function kycLabel(lang: Parameters<typeof t>[0], status?: string | null) {
  const s = (status ?? "none").toLowerCase();
  if (s === "approved" || s === "verified") return t(lang, "menu.kycVerified");
  if (s === "pending" || s === "review") return t(lang, "menu.kycPending");
  return t(lang, "menu.kycUnverified");
}

function kycTone(status?: string | null) {
  const s = (status ?? "none").toLowerCase();
  if (s === "approved" || s === "verified")
    return "border-brand-500/30 bg-brand-500/10 text-brand-300";
  if (s === "pending" || s === "review")
    return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-white/10 bg-white/[0.04] text-zinc-400";
}

type MenuItem = {
  href: string;
  labelKey: string;
  icon: typeof Shield;
  badge?: string;
  soon?: boolean;
};

const MENU_ITEMS: MenuItem[] = [
  { href: "/profile#security", labelKey: "menu.security", icon: Shield },
  { href: "/profile#kyc", labelKey: "menu.identity", icon: BadgeCheck },
  {
    href: "/bonuses",
    labelKey: "menu.vouchers",
    icon: Ticket,
    badge: "0",
  },
  { href: "/bonuses", labelKey: "menu.events", icon: Gift },
  { href: "/partners", labelKey: "menu.invite", icon: Sparkles },
  { href: "/developers", labelKey: "menu.api", icon: KeyRound },
  {
    href: "/profile#accounts",
    labelKey: "menu.subAccounts",
    icon: Users,
    soon: true,
  },
];

export default function UserMenu({
  name,
  email,
  id,
  kycStatus,
}: UserMenuProfile) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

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

  async function copyUid() {
    if (id == null) return;
    try {
      await navigator.clipboard.writeText(String(id));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  }

  const displayEmail = email ? maskEmail(email) : name;

  return (
    <div ref={rootRef} className="relative" dir={dir}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t(lang, "menu.account")}
        className={`grid h-9 w-9 place-items-center rounded-full transition ${
          open
            ? "bg-white/[0.1] text-white"
            : "bg-brand-500/15 text-brand-400 hover:bg-brand-500/25"
        }`}
      >
        <User size={16} strokeWidth={1.85} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.55rem)] z-[80] w-[min(20rem,calc(100vw-1.25rem))] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#1a1a1c] shadow-[0_22px_60px_-24px_rgba(0,0,0,0.8)]"
        >
          <div className="border-b border-white/[0.06] px-4 py-3.5">
            <p className="truncate text-[14px] font-semibold text-white">
              {displayEmail}
            </p>
            {id != null ? (
              <button
                type="button"
                onClick={() => void copyUid()}
                className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-500 transition hover:text-zinc-300"
              >
                UID {id}
                <Copy size={11} strokeWidth={2} />
                {copied ? (
                  <span className="text-brand-400">{t(lang, "menu.copied")}</span>
                ) : null}
              </button>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href="/profile#kyc"
                onClick={() => setOpen(false)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:brightness-110 ${kycTone(kycStatus)}`}
              >
                {kycLabel(lang, kycStatus)}
                <ChevronRight size={12} className={dir === "rtl" ? "rotate-180" : ""} />
              </Link>
              <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                {t(lang, "menu.regularUser")}
              </span>
            </div>
          </div>

          <Link
            href="/funding"
            onClick={() => setOpen(false)}
            className="mx-3 mt-3 block overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-brand-500/15 via-[#141416] to-[#141416] p-3 transition hover:border-brand-500/30"
          >
            <p className="text-[12px] font-semibold text-white">
              {t(lang, "menu.vipTitle")}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
              <div className="h-full w-[18%] rounded-full bg-brand-400" />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
              {t(lang, "menu.vipHint")}
            </p>
          </Link>

          <div className="mt-2 max-h-[min(48vh,20rem)] overflow-y-auto px-1.5 py-1">
            {MENU_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.labelKey}
                  href={item.href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-zinc-100 transition hover:bg-white/[0.05]"
                >
                  <Icon size={16} strokeWidth={1.75} className="shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1 truncate">
                    {t(lang, item.labelKey)}
                  </span>
                  {item.badge != null ? (
                    <span className="rounded-md bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-brand-300">
                      {item.badge}
                    </span>
                  ) : null}
                  {item.soon ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                      {t(lang, "nav.badgeSoon")}
                    </span>
                  ) : null}
                </Link>
              );
            })}
            <Link
              href="/withdraw"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-zinc-100 transition hover:bg-white/[0.05]"
            >
              <Wallet size={16} strokeWidth={1.75} className="shrink-0 text-zinc-400" />
              {t(lang, "menu.withdraw")}
            </Link>
          </div>

          <div className="border-t border-white/[0.06] p-1.5">
            <form action={userLogout}>
              <button
                type="submit"
                role="menuitem"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-rose-400 transition hover:bg-rose-500/10"
              >
                <LogOut size={16} strokeWidth={1.75} />
                {t(lang, "menu.logout")}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
