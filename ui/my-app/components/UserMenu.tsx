"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  LogOut,
  User,
  Wallet,
} from "lucide-react";
import { userLogout } from "@/app/(site)/logout/actions";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type Props = {
  name: string;
};

export default function UserMenu({ name }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { lang } = useLanguage();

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
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
          open
            ? "bg-surface-sunken text-foreground"
            : "text-muted hover:bg-surface-sunken/60 hover:text-foreground"
        }`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500/15 text-brand-400">
          <User size={14} />
        </span>
        <span className="hidden max-w-[9rem] truncate sm:inline">{name}</span>
        <ChevronDown
          size={14}
          className={`opacity-60 transition ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.5rem)] z-[60] w-56 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-floating"
        >
          <div className="border-b border-border-subtle px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-foreground">
              {name}
            </p>
            <p className="text-[11px] text-muted">{t(lang, "menu.account")}</p>
          </div>

          <div className="p-1.5">
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-foreground transition hover:bg-surface-sunken"
            >
              <User size={15} className="text-muted" />
              {t(lang, "menu.editProfile")}
            </Link>
            <Link
              href="/withdraw"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-foreground transition hover:bg-surface-sunken"
            >
              <Wallet size={15} className="text-muted" />
              {t(lang, "menu.withdraw")}
            </Link>
          </div>

          <div className="border-t border-border-subtle p-1.5">
            <form action={userLogout}>
              <button
                type="submit"
                role="menuitem"
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-loss-500 transition hover:bg-loss-500/10"
              >
                <LogOut size={15} />
                {t(lang, "menu.logout")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
