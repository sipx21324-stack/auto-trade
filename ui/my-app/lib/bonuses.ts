/** Shared CELORAX welcome / trading bonuses catalog (UI). */

export type BonusId = "gold-30";

export type BonusOffer = {
  id: BonusId;
  titleKey: string;
  subtitleKey: string;
  bodyKey: string;
  /** Credited account size in USDT */
  amountUsdt: number;
  /** Market / instrument focus */
  marketKey: string;
  marketSymbol: string;
  tradeHref: string;
  badgeKey?: string;
  featured?: boolean;
  accent: string;
  accentSoft: string;
  ruleKeys: string[];
};

export const BONUS_OFFERS: BonusOffer[] = [
  {
    id: "gold-30",
    titleKey: "bonus.gold30.title",
    subtitleKey: "bonus.gold30.sub",
    bodyKey: "bonus.gold30.body",
    amountUsdt: 30,
    marketKey: "bonus.gold30.market",
    marketSymbol: "XAU-SWAP-USDT",
    tradeHref: "/futures?symbol=XAU-SWAP-USDT",
    badgeKey: "bonus.badge.first",
    featured: true,
    accent: "#D4AF37",
    accentSoft: "rgba(212,175,55,0.16)",
    ruleKeys: [
      "bonus.gold30.rule1",
      "bonus.gold30.rule2",
      "bonus.gold30.rule3",
    ],
  },
];
