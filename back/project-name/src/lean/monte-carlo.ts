import type { LeanBacktestMetrics, LeanTrade } from './lean.types';

export type MonteCarloResult = {
  simulations: number;
  meanFinalEquity: number;
  p5: number;
  p50: number;
  p95: number;
  probProfit: number;
  worstDrawdownPct: number;
};

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 1;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[i]!;
}

/**
 * Bootstrap Monte Carlo on trade PnL sequence (reshuffle with replacement).
 */
export function runMonteCarlo(
  trades: LeanTrade[],
  simulations = 500,
): MonteCarloResult {
  const pnls = trades.map((t) => t.pnlPct / 100);
  if (!pnls.length) {
    return {
      simulations: 0,
      meanFinalEquity: 1,
      p5: 1,
      p50: 1,
      p95: 1,
      probProfit: 0,
      worstDrawdownPct: 0,
    };
  }

  const finals: number[] = [];
  let worstDd = 0;
  for (let s = 0; s < simulations; s++) {
    let equity = 1;
    let peak = 1;
    for (let i = 0; i < pnls.length; i++) {
      const pick = pnls[Math.floor(Math.random() * pnls.length)]!;
      equity *= 1 + pick;
      if (equity > peak) peak = equity;
      const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      if (dd > worstDd) worstDd = dd;
    }
    finals.push(equity);
  }
  finals.sort((a, b) => a - b);
  const mean = finals.reduce((a, b) => a + b, 0) / finals.length;
  const profitN = finals.filter((e) => e > 1).length;

  return {
    simulations,
    meanFinalEquity: Number(mean.toFixed(4)),
    p5: Number(percentile(finals, 5).toFixed(4)),
    p50: Number(percentile(finals, 50).toFixed(4)),
    p95: Number(percentile(finals, 95).toFixed(4)),
    probProfit: Number(((profitN / finals.length) * 100).toFixed(2)),
    worstDrawdownPct: Number(worstDd.toFixed(2)),
  };
}

export type WalkForwardFold = {
  trainBars: number;
  testBars: number;
  train: LeanBacktestMetrics;
  test: LeanBacktestMetrics;
};

export type WalkForwardResult = {
  folds: WalkForwardFold[];
  avgTestPnlPct: number;
  avgTestWinRate: number;
  robustness: 'strong' | 'mixed' | 'weak';
};
