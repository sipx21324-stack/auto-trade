import {
  Bot,
  Briefcase,
  ChartCandlestick,
  Coins,
  GraduationCap,
  History,
  Landmark,
  Layers,
  Newspaper,
  Radar,
  Sparkles,
  Store,
  Trophy,
  UserCog,
  Users,
} from "lucide-react";
import { t, type Lang } from "@/lib/i18n/register";
import type { NavItem } from "@/components/nav/types";

/** Exchange-grade primary IA — see docs/design/SITE-MAP.md */
export function buildNavItems(lang: Lang): NavItem[] {
  return [
    {
      type: "mega",
      id: "trade",
      label: t(lang, "nav.trade"),
      panel: "markets",
      children: [
        {
          href: "/spot",
          label: t(lang, "nav.spot"),
          desc: t(lang, "nav.spotDesc"),
          icon: Coins,
        },
        {
          href: "/futures",
          label: t(lang, "nav.futuresLeverage"),
          desc: t(lang, "nav.futuresLeverageDesc"),
          icon: ChartCandlestick,
          badge: "new",
        },
        {
          href: "/practice",
          label: t(lang, "nav.practice"),
          desc: t(lang, "nav.practiceDesc"),
          icon: GraduationCap,
        },
        {
          href: "/market",
          label: t(lang, "nav.marketsLink"),
          desc: t(lang, "nav.marketsDesc"),
          icon: Layers,
        },
        {
          href: "/market-scanner",
          label: t(lang, "scanner.nav"),
          desc: t(lang, "nav.scannerDesc"),
          icon: Radar,
          badge: "new",
        },
        {
          href: "/funding",
          label: t(lang, "nav.futuresFunding"),
          desc: t(lang, "nav.futuresFundingDesc"),
          icon: Landmark,
        },
      ],
    },
    {
      type: "mega",
      id: "earn",
      label: t(lang, "nav.earn"),
      panel: "earn",
      children: [
        {
          href: "/staking",
          label: t(lang, "nav.staking"),
          desc: t(lang, "nav.stakingDesc"),
          icon: Layers,
        },
        {
          href: "/portfolios",
          label: t(lang, "nav.portfolios"),
          desc: t(lang, "nav.portfoliosDesc"),
          icon: Briefcase,
        },
        {
          href: "/bonuses",
          label: t(lang, "nav.bonuses"),
          desc: t(lang, "nav.bonusesDesc"),
          icon: Trophy,
        },
      ],
    },
    {
      type: "mega",
      id: "ai",
      label: t(lang, "nav.ai"),
      panel: "ai",
      children: [
        {
          href: "/intelligence",
          label: t(lang, "nav.intelligence"),
          desc: t(lang, "nav.intelligenceDesc"),
          icon: Sparkles,
        },
        {
          href: "/intelligence/quant",
          label: t(lang, "intel.nav.quant"),
          desc: t(lang, "nav.strategyLabDesc"),
          icon: Bot,
        },
        {
          href: "/marketplace",
          label: t(lang, "nav.marketplace"),
          desc: t(lang, "nav.marketplaceDesc"),
          icon: Store,
        },
        {
          href: "/dashboard",
          label: t(lang, "nav.autotradeDesk"),
          desc: t(lang, "nav.autotradeDeskDesc"),
          icon: Bot,
        },
        {
          href: "/market-scanner",
          label: t(lang, "scanner.nav"),
          desc: t(lang, "nav.scannerDesc"),
          icon: Radar,
        },
      ],
    },
    {
      type: "mega",
      id: "copy",
      label: t(lang, "nav.copyTrade"),
      panel: "copytrade",
      children: [
        {
          href: "/copy-trade",
          label: t(lang, "nav.copyFollow"),
          desc: t(lang, "nav.copyFollowDesc"),
          icon: Users,
        },
        {
          href: "/copy-trade/history",
          label: t(lang, "copy.historyLink"),
          desc: t(lang, "copy.historySub"),
          icon: History,
        },
        {
          href: "/copy-trade/become",
          label: t(lang, "nav.copyBeLead"),
          desc: t(lang, "nav.copyBeLeadDesc"),
          icon: UserCog,
        },
      ],
    },
    {
      type: "mega",
      id: "more",
      label: t(lang, "nav.more"),
      panel: "company",
      children: [
        {
          href: "/news",
          label: t(lang, "nav.news"),
          desc: t(lang, "nav.newsDesc"),
          icon: Newspaper,
        },
        {
          href: "/blog",
          label: t(lang, "nav.blog"),
          desc: t(lang, "nav.blogDesc"),
          icon: History,
        },
        {
          href: "/about",
          label: t(lang, "nav.about"),
          desc: t(lang, "nav.aboutDesc"),
          icon: Landmark,
        },
        {
          href: "/developers",
          label: t(lang, "nav.api"),
          desc: t(lang, "nav.apiDesc"),
          icon: Coins,
        },
        {
          href: "/partners",
          label: t(lang, "nav.becomeBroker"),
          desc: t(lang, "nav.partnersDesc"),
          icon: Users,
        },
        {
          href: "/faq",
          label: t(lang, "nav.faq"),
          desc: t(lang, "nav.faqDesc"),
          icon: Newspaper,
        },
      ],
    },
  ];
}
