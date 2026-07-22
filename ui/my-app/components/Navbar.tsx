"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, LogOut, User } from "lucide-react";
import { Logo } from "@/components/ui";
import LanguageSelector from "@/components/LanguageSelector";
import AiCreditsBadge from "@/components/AiCreditsBadge";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import { userLogout } from "@/app/(site)/logout/actions";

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
    { href: "/", label: t(lang, "nav.dashboard") },
    { href: "/history", label: t(lang, "nav.history") },
    { href: "/faq", label: t(lang, "nav.faq") },
  ];

  const authLinks = [
    { href: "/login", label: t(lang, "nav.signin") },
    { href: "/register", label: t(lang, "nav.getstarted") },
  ];

  return (
    <header className="relative z-40 shrink-0 border-b border-border-subtle bg-surface/80 backdrop-blur-xl">
      <nav className="flex h-16 w-full items-center justify-between px-4 sm:px-6">
        {/* Left — Logo */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Logo size={40} showWordmark />
        </Link>

        {/* Center — Nav links (desktop only) */}
        <ul className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className={`relative px-4 py-2 text-sm font-medium transition-colors ${
                  isActive(link.href)
                    ? "text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {link.label}
                {isActive(link.href) && (
                  <span className="absolute inset-x-4 -bottom-[1.05rem] h-0.5 rounded-full bg-gradient-to-r from-brand-600 via-brand-400 to-accent-500" />
                )}
              </Link>
            </li>
          ))}
        </ul>

        {/* Right — AI tokens + Language + Auth */}
        <div className="flex items-center gap-2">
          <AiCreditsBadge loggedIn={Boolean(user)} />
          <LanguageSelector />
          {user ? (
            <form action={userLogout}>
              <button
                type="submit"
                className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-muted transition-colors hover:text-foreground"
              >
                <User size={16} />
                <span className="hidden sm:inline">{user.name}</span>
                <LogOut size={14} className="opacity-60" />
              </button>
            </form>
          ) : (
            authLinks.map((link, i) => (
              <Link
                key={link.href}
                href={link.href}
                className={
                  i === 0
                    ? "rounded-full px-4 py-2 text-sm font-medium text-muted transition-colors hover:text-foreground"
                    : "rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90"
                }
              >
                {link.label}
              </Link>
            ))
          )}
        </div>

      
      </nav>

      
    </header>
  );
}