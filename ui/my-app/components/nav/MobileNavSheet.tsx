"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import LanguageSelector from "@/components/LanguageSelector";
import UserMenu from "@/components/UserMenu";
import { pathMatches } from "@/components/nav/pathMatches";
import type { MegaChild, NavItem, NavbarUser } from "@/components/nav/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const EASE = [0.22, 1, 0.36, 1] as const;

function MobileMegaGroup({
  label,
  items,
  defaultOpen,
  onNavigate,
}: {
  label: string;
  items: MegaChild[];
  defaultOpen: boolean;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { lang } = useLanguage();

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-foreground"
      >
        {label}
        <ChevronDown
          size={16}
          className={`text-muted transition ${open ? "rotate-180" : ""}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.ul
            key="group"
            initial={
              reduceMotion
                ? { opacity: 1 }
                : { opacity: 0, height: 0 }
            }
            animate={{ opacity: 1, height: "auto" }}
            exit={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, height: 0 }
            }
            transition={{ duration: reduceMotion ? 0.1 : 0.2, ease: EASE }}
            className="mb-2 space-y-1.5 overflow-hidden px-1 pb-1"
          >
            {items.map((child) => {
              const Icon = child.icon;
              const childActive = pathMatches(child.href, pathname);
              return (
                <li key={`${label}-${child.href}`}>
                  <Link
                    href={child.href}
                    onClick={onNavigate}
                    className={`flex items-start gap-3.5 rounded-lg px-3.5 py-3 transition-colors duration-75 ${
                      childActive
                        ? "bg-surface-sunken"
                        : "hover:bg-surface-sunken/60"
                    }`}
                  >
                    <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-md bg-white/[0.04] text-brand-400 ring-1 ring-white/[0.08]">
                      <Icon size={18} strokeWidth={1.7} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-foreground">
                        {child.label}
                        {child.badge === "new" && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#09090b]"
                            style={{ background: "#F7A600" }}
                          >
                            {t(lang, "nav.badgeNew")}
                          </span>
                        )}
                        {child.badge === "soon" && (
                          <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold text-muted">
                            {t(lang, "nav.badgeSoon")}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block text-[13px] leading-relaxed text-muted">
                        {child.desc}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

export function MobileNavSheet({
  open,
  onClose,
  items,
  user,
  authLinks,
}: {
  open: boolean;
  onClose: () => void;
  items: NavItem[];
  user?: NavbarUser;
  authLinks: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.button
            key="mobile-dim"
            type="button"
            aria-label={t(lang, "nav.menu")}
            className="fixed inset-0 z-40 bg-[#09090b]/55 backdrop-blur-[2px] md:hidden"
            onClick={onClose}
            initial={{ opacity: reduceMotion ? 1 : 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.16 }}
          />
          <motion.div
            key="mobile-sheet"
            id="site-mobile-nav"
            className="absolute inset-x-0 top-full z-50 max-h-[min(80vh,640px)] overflow-y-auto border-b border-border-subtle bg-background/95 px-3 pb-4 pt-2 shadow-floating backdrop-blur-2xl md:hidden"
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.2, ease: EASE }}
          >
            <ul className="flex flex-col gap-0.5">
              {items.map((item) => {
                if (item.type === "link") {
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                          pathname === item.href ||
                          pathname.startsWith(`${item.href}/`)
                            ? "bg-surface-sunken text-foreground"
                            : "text-muted hover:bg-surface-sunken/60 hover:text-foreground"
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                }
                return (
                  <MobileMegaGroup
                    key={item.id}
                    label={item.label}
                    items={item.children}
                    defaultOpen={item.children.some((c) =>
                      pathMatches(c.href, pathname),
                    )}
                    onNavigate={onClose}
                  />
                );
              })}
            </ul>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
              <LanguageSelector />
              {user ? (
                <UserMenu
                  name={user.name}
                  email={user.email}
                  id={user.id}
                  kycStatus={user.kycStatus}
                />
              ) : (
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  {authLinks.map((link, i) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={onClose}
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
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
