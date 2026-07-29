"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { LogIn, LogOut, MoreVertical, User, UserPlus, Wallet } from "lucide-react";
import { userLogout } from "@/app/(site)/logout/actions";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

/**
 * App-bar overflow (⋯):
 * - signed in → edit profile, withdraw, log out
 * - guest → sign in / create account
 *
 * Menu is portaled + fixed so it is not clipped by scaffold overflow-hidden
 * or buried under page content.
 */
export default function MobileAppBarMenu({
  loggedIn: loggedInProp,
}: {
  loggedIn?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(
    loggedInProp === undefined ? null : loggedInProp,
  );
  const [coords, setCoords] = useState<{ top: number; right: number } | null>(
    null,
  );
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { lang } = useLanguage();

  useEffect(() => {
    if (loggedInProp !== undefined) {
      setLoggedIn(loggedInProp);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const res = await api.get<{ id?: number }>("/auth/profile");
        if (alive) setLoggedIn(Boolean(res.data?.id));
      } catch {
        if (alive) setLoggedIn(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loggedInProp]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) {
      setCoords(null);
      return;
    }
    const place = () => {
      const r = btnRef.current!.getBoundingClientRect();
      setCoords({
        top: r.bottom + 6,
        right: Math.max(8, window.innerWidth - r.right),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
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

  const menu =
    open &&
    coords &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        ref={menuRef}
        role="menu"
        style={{ top: coords.top, right: coords.right }}
        className="fixed z-[200] w-56 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-floating"
      >
        {loggedIn === null ? (
          <div className="px-3 py-3 text-xs text-muted">…</div>
        ) : loggedIn ? (
          <>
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
          </>
        ) : (
          <div className="p-1.5">
            <Link
              href="/login?next=/dashboard"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-foreground transition hover:bg-surface-sunken"
            >
              <LogIn size={15} className="text-muted" />
              {t(lang, "nav.signin")}
            </Link>
            <Link
              href="/register"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-brand-600 transition hover:bg-brand-500/10"
            >
              <UserPlus size={15} />
              {t(lang, "dash.createAccount")}
            </Link>
          </div>
        )}
      </div>,
      document.body,
    );

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t(lang, "menu.account")}
        className={`grid h-9 w-9 place-items-center rounded-lg transition ${
          open
            ? "bg-surface-sunken text-foreground"
            : "text-muted hover:bg-surface-sunken/60 hover:text-foreground"
        }`}
      >
        <MoreVertical size={18} strokeWidth={2} />
      </button>
      {menu}
    </div>
  );
}
