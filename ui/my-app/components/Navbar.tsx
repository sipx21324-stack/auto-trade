"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/history", label: "History" },
];

const authLinks = [
  { href: "/login", label: "Sign in" },
  { href: "/register", label: "Get started" },
];

export default function Navbar() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header className="relative z-50 w-full shrink-0 border-b border-border-subtle bg-surface/80 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={34} />
          <span className="text-lg font-bold tracking-tight text-foreground">
            AutoTrade
          </span>
        </Link>

        <div className="flex items-center gap-1">
          <ul className="flex items-center gap-1 rounded-full border border-border-subtle bg-surface-sunken p-1">
            {links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    isActive(link.href)
                      ? "bg-gradient-to-r from-brand-500 to-accent-500 text-white shadow-sm"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>

          <div className="ml-3 hidden items-center gap-2 sm:flex">
            {authLinks.map((link, i) => (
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
            ))}
          </div>
        </div>
      </nav>
    </header>
  );
}
