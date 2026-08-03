"use client";

import type { ReactNode } from "react";
import MobileAppBarMenu from "@/components/dashboard/MobileAppBarMenu";
import PullToRefresh from "@/components/dashboard/PullToRefresh";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type TitleKey =
  | "dashNav.home"
  | "dashNav.signals"
  | "dashNav.positions"
  | "dashNav.trade"
  | "dashNav.tradeFull"
  | "dashNav.ai"
  | "dashNav.support"
  | "nav.practice";

/**
 * Standard mobile app bar — title + optional actions.
 * Desktop (lg+) hides the bar; page content still fills the shell.
 */
export function MobileAppBar({
  title,
  titleKey,
  subtitle,
  actions,
  brand = false,
  loggedIn,
}: {
  title?: ReactNode;
  titleKey?: TitleKey;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Small CELORAX eyebrow above the title (home desk) */
  brand?: boolean;
  /** When known, avoids a flash of wrong ⋯ menu items */
  loggedIn?: boolean;
}) {
  const { lang } = useLanguage();
  const heading = title ?? (titleKey ? t(lang, titleKey) : null);

  return (
    <header className="relative z-40 flex w-full min-w-0 max-w-full shrink-0 items-center gap-1.5 overflow-x-clip border-b border-border-subtle bg-background/90 px-3 py-2.5 pe-[max(0.75rem,env(safe-area-inset-right))] ps-[max(0.75rem,env(safe-area-inset-left))] backdrop-blur lg:hidden">
      <div className="min-w-0 flex-1 overflow-hidden">
        {brand && (
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            CELORAX
          </p>
        )}
        {heading != null && (
          <h1
            className={`min-w-0 truncate font-semibold text-foreground ${
              brand ? "mt-0.5 text-sm" : "text-[15px]"
            }`}
          >
            {heading}
          </h1>
        )}
        {subtitle != null && (
          <div className="mt-0.5 min-w-0 truncate text-[11px] text-muted">
            {subtitle}
          </div>
        )}
      </div>
      {/* Actions may shrink/clip; ⋯ stays outside so it never leaves the viewport */}
      {actions != null && (
        <div className="flex min-w-0 max-w-[42%] shrink items-center justify-end gap-0.5 overflow-hidden">
          {actions}
        </div>
      )}
      <div className="shrink-0">
        <MobileAppBarMenu loggedIn={loggedIn} />
      </div>
    </header>
  );
}

/**
 * Mobile page scaffold: app bar + content region.
 * Use on every dashboard route so chrome stays consistent.
 */
export default function MobileAppScaffold({
  title,
  titleKey,
  subtitle,
  actions,
  brand = false,
  loggedIn,
  scroll = true,
  padded = true,
  pullToRefresh = true,
  children,
}: {
  title?: ReactNode;
  titleKey?: TitleKey;
  subtitle?: ReactNode;
  actions?: ReactNode;
  brand?: boolean;
  loggedIn?: boolean;
  /** Scrollable body (default). Set false for full-height embeds. */
  scroll?: boolean;
  padded?: boolean;
  /** Pull down to refresh (mobile). Off when scroll is disabled. */
  pullToRefresh?: boolean;
  children: ReactNode;
}) {
  const bodyClass = `min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overscroll-y-contain ${
    scroll
      ? "overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      : "flex flex-col overflow-hidden"
  } ${padded ? "px-3 py-3" : ""}`;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background">
      <MobileAppBar
        title={title}
        titleKey={titleKey}
        subtitle={subtitle}
        actions={actions}
        brand={brand}
        loggedIn={loggedIn}
      />
      {scroll && pullToRefresh ? (
        <PullToRefresh className={bodyClass}>{children}</PullToRefresh>
      ) : (
        <div className={bodyClass}>{children}</div>
      )}
    </div>
  );
}
