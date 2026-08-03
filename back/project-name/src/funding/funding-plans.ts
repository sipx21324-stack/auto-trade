/** Shared CELORAX funding / prize-pool plan catalog (backend). */

export type FundingPlanId =
  | 'starter'
  | 'basic'
  | 'pro'
  | 'elite'
  | 'master';

export type FundingPlan = {
  id: FundingPlanId;
  name: string;
  capital: number;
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
};

export const FUNDING_PLANS: FundingPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    capital: 5_000,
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
  },
  {
    id: 'basic',
    name: 'Basic',
    capital: 10_000,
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
  },
  {
    id: 'pro',
    name: 'Pro',
    capital: 25_000,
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
  },
  {
    id: 'elite',
    name: 'Elite',
    capital: 50_000,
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
  },
  {
    id: 'master',
    name: 'Master',
    capital: 100_000,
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
  },
];

export const FUNDING_AFTER_PASS = {
  initialSplitTraderPct: 80,
  upgradedSplitTraderPct: 90,
  upgradeAfterPayouts: 3,
  minPayoutUsdt: 100,
  payoutCadenceDays: [14, 30] as const,
} as const;

export const FUNDING_PLAN_IDS = FUNDING_PLANS.map((p) => p.id);

export function getFundingPlan(id: string): FundingPlan | undefined {
  return FUNDING_PLANS.find((p) => p.id === id);
}
