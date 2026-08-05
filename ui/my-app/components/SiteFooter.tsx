"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

/** Full-viewport trading desks — no marketing footer. */
function isTradingDeskPath(pathname: string): boolean {
  if (/^\/(futures|practice)(\/|$)/.test(pathname)) return true;
  // /spot/BTCUSDT etc. — not /spot alone (market list)
  if (/^\/spot\/[^/]+/.test(pathname)) return true;
  return false;
}

const COLS: {
  titleKey: string;
  links: Array<{ href: string; key: string }>;
}[] = [
  {
    titleKey: "footer.colProduct",
    links: [
      { href: "/spot", key: "nav.spot" },
      { href: "/futures", key: "nav.futures" },
      { href: "/staking", key: "nav.staking" },
      { href: "/portfolios", key: "nav.portfolios" },
      { href: "/intelligence", key: "nav.intelligence" },
      { href: "/bonuses", key: "nav.bonuses" },
      { href: "/news", key: "nav.news" },
      { href: "/funding", key: "nav.futuresFunding" },
      { href: "/wallet", key: "nav.wallet" },
    ],
  },
  {
    titleKey: "footer.colCompany",
    links: [
      { href: "/about", key: "nav.about" },
      { href: "/partners", key: "nav.partners" },
      { href: "/blog", key: "nav.blog" },
      { href: "/faq", key: "nav.faq" },
    ],
  },
  {
    titleKey: "footer.colDevelopers",
    links: [
      { href: "/developers", key: "nav.api" },
      { href: "/partners", key: "nav.becomeBroker" },
    ],
  },
];

export default function SiteFooter() {
  const pathname = usePathname();
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  if (isTradingDeskPath(pathname)) return null;

  return (
    <footer
      dir={dir}
      className="shrink-0 border-t border-white/[0.06] bg-[#09090b] px-5 py-10 sm:px-8"
    >
      <div className="mx-auto grid max-w-6xl gap-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.22em] text-white">
            CELORAX
          </p>
          <p className="mt-1.5 text-[10px] font-semibold tracking-[0.22em] text-brand-400/85">
            BUILD BEYOND LIMITS
          </p>
          <p className="mt-4 max-w-xs text-[12px] leading-relaxed text-zinc-500">
            {t(lang, "landing.footerBlurb")}
          </p>
        </div>

        {COLS.map((col) => (
          <div key={col.titleKey}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              {t(lang, col.titleKey)}
            </p>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href + l.key}>
                  <Link
                    href={l.href}
                    className="text-[13px] text-zinc-400 transition hover:text-white"
                  >
                    {t(lang, l.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mx-auto mt-10 flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-6 text-[12px] text-zinc-600">
        <p>{t(lang, "landing.footer")}</p>
        <a
          href="mailto:info@celorax.com"
          className="transition hover:text-brand-400"
        >
          info@celorax.com
        </a>
      </div>
    </footer>
  );
}
