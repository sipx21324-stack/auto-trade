"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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

  return (
    <header
      data-site-navbar="1"
      className="relative z-40 shrink-0 border-b border-border-subtle bg-background/70 backdrop-blur-2xl"
    >
      <nav className="flex h-14 w-full items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Logo size={40} showWordmark />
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

        <div className="flex items-center gap-1.5 sm:gap-2">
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
      </nav>
    </header>
  );
}
