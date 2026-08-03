/** Shared CELORAX funding / prize-pool plan catalog (UI). */

export type FundingPlanId =
  | "starter"
  | "basic"
  | "pro"
  | "elite"
  | "master";

export type FundingPlan = {
  id: FundingPlanId;
  nameKey: string;
  capital: number;
  capitalLabel: string;
  price: number;
  profitTargetPct: number;
  profitTargetUsdt: number;
  dailyDdPct: number;
  dailyDdUsdt: number;
  maxDdPct: number;
  maxDdUsdt: number;
  minTradingDays: number;
  profitSplitTraderPct: number;
  profitSplitFirmPct: number;
  popular?: boolean;
  accent: string;
  accentSoft: string;
};

export const FUNDING_PLANS: FundingPlan[] = [
  {
    id: "starter",
    nameKey: "funding.pool.starter",
    capital: 5_000,
    capitalLabel: "5,000",
    price: 29,
    profitTargetPct: 8,
    profitTargetUsdt: 400,
    dailyDdPct: 4,
    dailyDdUsdt: 200,
    maxDdPct: 8,
    maxDdUsdt: 400,
    minTradingDays: 5,
    profitSplitTraderPct: 80,
    profitSplitFirmPct: 20,
    accent: "#04ac79",
    accentSoft: "rgba(4,172,121,0.14)",
  },
  {
    id: "basic",
    nameKey: "funding.pool.basic",
    capital: 10_000,
    capitalLabel: "10,000",
    price: 59,
    profitTargetPct: 8,
    profitTargetUsdt: 800,
    dailyDdPct: 4,
    dailyDdUsdt: 400,
    maxDdPct: 8,
    maxDdUsdt: 800,
    minTradingDays: 5,
    profitSplitTraderPct: 80,
    profitSplitFirmPct: 20,
    accent: "#3b82f6",
    accentSoft: "rgba(59,130,246,0.14)",
  },
  {
    id: "pro",
    nameKey: "funding.pool.pro",
    capital: 25_000,
    capitalLabel: "25,000",
    price: 129,
    profitTargetPct: 8,
    profitTargetUsdt: 2_000,
    dailyDdPct: 4,
    dailyDdUsdt: 1_000,
    maxDdPct: 8,
    maxDdUsdt: 2_000,
    minTradingDays: 5,
    profitSplitTraderPct: 80,
    profitSplitFirmPct: 20,
    popular: true,
    accent: "#a855f7",
    accentSoft: "rgba(168,85,247,0.14)",
  },
  {
    id: "elite",
    nameKey: "funding.pool.elite",
    capital: 50_000,
    capitalLabel: "50,000",
    price: 249,
    profitTargetPct: 8,
    profitTargetUsdt: 4_000,
    dailyDdPct: 4,
    dailyDdUsdt: 2_000,
    maxDdPct: 8,
    maxDdUsdt: 4_000,
    minTradingDays: 5,
    profitSplitTraderPct: 80,
    profitSplitFirmPct: 20,
    accent: "#f59e0b",
    accentSoft: "rgba(245,158,11,0.14)",
  },
  {
    id: "master",
    nameKey: "funding.pool.master",
    capital: 100_000,
    capitalLabel: "100,000",
    price: 449,
    profitTargetPct: 8,
    profitTargetUsdt: 8_000,
    dailyDdPct: 4,
    dailyDdUsdt: 4_000,
    maxDdPct: 8,
    maxDdUsdt: 8_000,
    minTradingDays: 5,
    profitSplitTraderPct: 80,
    profitSplitFirmPct: 20,
    accent: "#f43f5e",
    accentSoft: "rgba(244,63,94,0.14)",
  },
];

export const FUNDING_AFTER_PASS = {
  initialSplitTraderPct: 80,
  upgradedSplitTraderPct: 90,
  upgradeAfterPayouts: 3,
  minPayoutUsdt: 100,
  payoutCadenceDays: [14, 30] as const,
} as const;

export const FUNDING_PERK_KEYS = [
  "funding.perk.onePhase",
  "funding.perk.noTimeLimit",
  "funding.perk.weekendHold",
  "funding.perk.eaAllowed",
  "funding.perk.hedgeAllowed",
  "funding.perk.scalpAllowed",
  "funding.perk.reset",
] as const;

export function getFundingPlan(id: string): FundingPlan | undefined {
  return FUNDING_PLANS.find((p) => p.id === id);
}

export function fmtFundingUsdt(n: number): string {
  return n.toLocaleString("en-US");
}
