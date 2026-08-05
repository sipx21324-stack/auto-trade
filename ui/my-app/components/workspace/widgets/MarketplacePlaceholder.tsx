"use client";

import { memo } from "react";

function MarketplacePlaceholder({
  title,
  blurb,
}: {
  title: string;
  blurb: string;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-3 bg-[#0b0b0d] px-4 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-brand-500/25 bg-brand-500/10">
        <span className="text-[11px] font-bold tracking-wider text-brand-400">
          MX
        </span>
      </div>
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-300">
          {title}
        </p>
        <p className="max-w-[240px] text-[11px] leading-relaxed text-zinc-600">
          {blurb}
        </p>
      </div>
      <span className="rounded-sm border border-white/[0.1] bg-white/[0.03] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
        Coming soon · Marketplace
      </span>
    </div>
  );
}

function makeMarketplaceWidget(title: string, blurb: string) {
  const Comp = memo(function MarketplaceWidget() {
    return <MarketplacePlaceholder title={title} blurb={blurb} />;
  });
  Comp.displayName = `Marketplace:${title}`;
  return Comp;
}

export const AiAnalystWidget = makeMarketplaceWidget(
  "AI Market Analyst",
  "Live bias, levels, and scenario notes for the active contract.",
);

export const WhaleAlertWidget = makeMarketplaceWidget(
  "Whale Alerts",
  "Large transfers and exchange flows tied to this market.",
);

export const LiquidationMapWidget = makeMarketplaceWidget(
  "Liquidation Map",
  "Heatmap of clustered liquidations across nearby prices.",
);

export const FundingScannerWidget = makeMarketplaceWidget(
  "Funding Scanner",
  "Cross-venue funding extremes and basis opportunities.",
);

export const SmartMoneyWidget = makeMarketplaceWidget(
  "Smart Money",
  "Wallet cohorts and positioning cues around the symbol.",
);

export const EconomicCalendarWidget = makeMarketplaceWidget(
  "Economic Calendar",
  "Macro events ranked by likely impact on this desk.",
);
