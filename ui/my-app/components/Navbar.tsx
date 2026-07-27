"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/ui";
import LanguageSelector from "@/components/LanguageSelector";
import AiCreditsBadge from "@/components/AiCreditsBadge";
import UserMenu from "@/components/UserMenu";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type NavbarUser = {
  name: string;
} | null;

export default function Navbar({ user }: { user?: NavbarUser }) {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const links = [
    { href: "/dashboard", label: t(lang, "nav.dashboard") },
    { href: "/history", label: t(lang, "nav.history") },
    { href: "/faq", label: t(lang, "nav.faq") },
  ];

  const authLinks = [
    { href: "/login", label: t(lang, "nav.signin") },
    { href: "/register", label: t(lang, "nav.getstarted") },
  ];

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  return (
    <header
      data-site-navbar="1"
      className="relative z-40 shrink-0 border-b border-border-subtle bg-background/70 backdrop-blur-2xl"
    >
      <nav className="flex h-14 w-full min-w-0 items-center justify-between gap-2 px-3 sm:px-6">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
          <Logo size={32} showWordmark wordmarkClassName="hidden sm:flex" />
        </Link>

        <ul className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className={`relative px-3.5 py-2 text-[13px] font-medium tracking-wide transition-colors ${
                  isActive(link.href)
                    ? "text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {link.label}
                {isActive(link.href) && (
                  <span className="absolute inset-x-3.5 -bottom-[0.85rem] h-px rounded-full bg-gradient-to-r from-transparent via-brand-400 to-transparent" />
                )}
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden min-w-0 items-center gap-1.5 sm:gap-2 md:flex">
          <AiCreditsBadge loggedIn={Boolean(user)} />
          <LanguageSelector />
          {user ? (
            <UserMenu name={user.name} />
          ) : (
            authLinks.map((link, i) => (
              <Link
                key={link.href}
                href={link.href}
                className={
                  i === 0
                    ? "rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:text-foreground"
                    : "rounded-lg bg-brand-500 px-3.5 py-2 text-[13px] font-semibold text-[#09090b] shadow-[0_0_20px_-6px_rgb(4_172_121_/_0.45)] transition hover:bg-brand-400"
                }
              >
                {link.label}
              </Link>
            ))
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 md:hidden">
          <AiCreditsBadge loggedIn={Boolean(user)} compact />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="site-mobile-nav"
            aria-label={t(lang, "nav.menu")}
            className="grid h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-surface-sunken/60 hover:text-foreground"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <>
          <button
            type="button"
            aria-label={t(lang, "nav.menu")}
            className="fixed inset-0 z-40 bg-[#09090b]/55 backdrop-blur-[2px] md:hidden"
            onClick={() => setMobileOpen(false)}
          />
          <div
            id="site-mobile-nav"
            className="absolute inset-x-0 top-full z-50 border-b border-border-subtle bg-background/95 px-3 pb-4 pt-2 shadow-floating backdrop-blur-2xl md:hidden"
          >
            <ul className="flex flex-col gap-0.5">
              {links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`block rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive(link.href)
                        ? "bg-surface-sunken text-foreground"
                        : "text-muted hover:bg-surface-sunken/60 hover:text-foreground"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
              <LanguageSelector />
              {user ? (
                <UserMenu name={user.name} />
              ) : (
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  {authLinks.map((link, i) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      className={
                        i === 0
                          ? "rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:text-foreground"
                          : "rounded-lg bg-brand-500 px-3.5 py-2 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                      }
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </header>
  );
}
