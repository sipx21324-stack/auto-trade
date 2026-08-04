"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Gift } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { cn } from "@/lib/utils";

type Promo = {
  id: string;
  href: string;
  icon?: "gift";
  titleKey: string;
};

const PROMOS: Promo[] = [
  { id: "bonus", href: "/bonuses", icon: "gift", titleKey: "home.promo.bonus" },
  { id: "funding", href: "/funding", titleKey: "home.promo.funding" },
  { id: "forex", href: "/futures", titleKey: "home.promo.forex" },
  { id: "staking", href: "/staking", titleKey: "home.promo.staking" },
  { id: "copy", href: "/copy-trade", titleKey: "home.promo.copy" },
  { id: "tradfi", href: "/market", titleKey: "home.promo.tradfi" },
];

const INTERVAL_MS = 4500;

/** Narrow announcement strip under the navbar — text slides only, no SVG art. */
export default function HomePromoTicker() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted || reduceMotion) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % PROMOS.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [mounted, reduceMotion]);

  const promo = PROMOS[index]!;

  return (
    <div
      className="relative z-[1] border-b border-white/[0.06] bg-[#0a0a0c]"
      dir={dir}
    >
      <div className="mx-auto flex h-9 max-w-6xl items-center justify-center gap-2 px-4 sm:px-8">
        <div className="relative h-5 min-w-0 flex-1 overflow-hidden text-center sm:max-w-2xl">
          {mounted && !reduceMotion ? (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={promo.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28 }}
                className="absolute inset-0 flex items-center justify-center"
              >
                <Link
                  href={promo.href}
                  className="inline-flex max-w-full items-center gap-1.5 truncate text-[12px] font-medium text-zinc-300 transition hover:text-white"
                >
                  {promo.icon === "gift" ? (
                    <Gift size={13} className="shrink-0 text-brand-400" />
                  ) : null}
                  <span className="truncate">{t(lang, promo.titleKey)}</span>
                  <span className="shrink-0 text-zinc-600">›</span>
                </Link>
              </motion.div>
            </AnimatePresence>
          ) : (
            <Link
              href={promo.href}
              className="inline-flex max-w-full items-center gap-1.5 truncate text-[12px] font-medium text-zinc-300"
            >
              {promo.icon === "gift" ? (
                <Gift size={13} className="shrink-0 text-brand-400" />
              ) : null}
              <span className="truncate">{t(lang, promo.titleKey)}</span>
            </Link>
          )}
        </div>
        <div className="hidden shrink-0 items-center gap-1 sm:flex">
          {PROMOS.map((p, i) => (
            <button
              key={p.id}
              type="button"
              aria-label={t(lang, p.titleKey)}
              onClick={() => setIndex(i)}
              className={cn(
                "h-1 rounded-full transition",
                i === index ? "w-3 bg-brand-500" : "w-1 bg-white/20 hover:bg-white/40",
              )}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
