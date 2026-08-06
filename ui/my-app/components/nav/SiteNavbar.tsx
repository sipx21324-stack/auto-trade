"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { Logo } from "@/components/ui";
import LanguageSelector from "@/components/LanguageSelector";
import WalletBalanceBadge from "@/components/WalletBalanceBadge";
import UserMenu from "@/components/UserMenu";
import NavOrdersMenu from "@/components/NavOrdersMenu";
import NavNotifications from "@/components/NavNotifications";
import SymbolSearch from "@/components/SymbolSearch";
import { DesktopMega } from "@/components/nav/DesktopMega";
import NavAiBingo from "@/components/nav/NavAiBingo";
import NavDownloadApp from "@/components/nav/NavDownloadApp";
import { MobileNavSheet } from "@/components/nav/MobileNavSheet";
import { buildNavItems } from "@/components/nav/nav.config";
import { pathMatches } from "@/components/nav/pathMatches";
import type { NavbarUser } from "@/components/nav/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function SiteNavbar({ user }: { user?: NavbarUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [symbolSearchOpen, setSymbolSearchOpen] = useState(false);

  const items = useMemo(() => buildNavItems(lang), [lang]);

  const openSymbolSearch = useCallback(() => {
    setMobileOpen(false);
    setSymbolSearchOpen(true);
  }, []);

  const onSymbolSelect = useCallback(
    (symbol: string) => {
      router.push(`/futures?symbol=${encodeURIComponent(symbol)}`);
    },
    [router],
  );

  const authLinks = useMemo(
    () => [
      { href: "/login", label: t(lang, "nav.signin") },
      { href: "/register", label: t(lang, "nav.getstarted") },
    ],
    [lang],
  );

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      openSymbolSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSymbolSearch]);

  const navLinks = (
    <ul className="flex items-center gap-0.5">
      {items.map((item) => {
        if (item.type === "link") {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`relative rounded-xl px-2.5 py-2 text-[13px] font-medium tracking-wide transition-colors duration-150 xl:px-3.5 ${
                  active
                    ? "bg-white/[0.08] text-foreground"
                    : "text-muted hover:bg-white/[0.05] hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        }
        // Scanner is Trade-primary; AI only deep-links it (don't dual-highlight).
        const groupActive = item.children.some((c) => {
          if (item.id === "ai" && c.href === "/market-scanner") return false;
          return pathMatches(c.href, pathname);
        });
        return (
          <DesktopMega
            key={item.id}
            id={item.id}
            label={item.label}
            items={item.children}
            panel={item.panel}
            active={groupActive}
          />
        );
      })}
    </ul>
  );

  return (
    <header
      data-site-navbar="1"
      className="relative z-[200] shrink-0 border-b border-border-subtle bg-background backdrop-blur-2xl"
    >
      <nav className="flex h-14 w-full min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
          <Logo size={32} showWordmark wordmarkClassName="hidden sm:flex" />
        </Link>

        <div className="hidden min-w-0 shrink-0 items-center md:flex">
          {navLinks}
        </div>

        <div className="ms-auto hidden min-w-0 shrink-0 items-center gap-1.5 md:flex sm:gap-2">
          <button
            type="button"
            onClick={openSymbolSearch}
            className="group flex h-9 w-[180px] shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-start transition hover:border-white/16 hover:bg-white/[0.05] lg:w-[200px]"
            aria-label={t(lang, "symbolSearch.title")}
          >
            <Search
              size={14}
              className="shrink-0 text-zinc-500 transition group-hover:text-zinc-300"
            />
            <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-500 group-hover:text-zinc-400">
              {t(lang, "nav.symbolSearch")}
            </span>
            <kbd className="shrink-0 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
              /
            </kbd>
          </button>
          <LanguageSelector />
          <NavNotifications />
          <NavOrdersMenu />
          <WalletBalanceBadge loggedIn={Boolean(user)} />
          {user ? (
            <UserMenu
              name={user.name}
              email={user.email}
              id={user.id}
              kycStatus={user.kycStatus}
            />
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
          <NavDownloadApp />
          <NavAiBingo />
        </div>

        <div className="ms-auto flex shrink-0 items-center gap-0.5 md:hidden">
          <button
            type="button"
            onClick={openSymbolSearch}
            aria-label={t(lang, "symbolSearch.title")}
            className="grid h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-surface-sunken/60 hover:text-foreground"
          >
            <Search size={18} />
          </button>
          <WalletBalanceBadge loggedIn={Boolean(user)} compact />
          <NavOrdersMenu />
          <NavNotifications />
          <NavDownloadApp />
          <NavAiBingo />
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

      <MobileNavSheet
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        items={items}
        user={user}
        authLinks={authLinks}
      />

      <SymbolSearch
        open={symbolSearchOpen}
        onOpenChange={setSymbolSearchOpen}
        onSelect={onSymbolSelect}
      />
    </header>
  );
}
