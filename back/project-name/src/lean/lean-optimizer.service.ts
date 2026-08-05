import { Injectable, Logger } from '@nestjs/common';
import {
  runLeanBacktest,
  type OhlcvBar,
} from './lean-backtest.engine';
import type {
  LeanBacktestResult,
  LeanStrategySpec,
} from './lean.types';
import { ModelRouterService } from '../ai/model-router.service';
import { LeanPipelineService } from './lean-pipeline.service';

export type OptimizeIteration = {
  iteration: number;
  tweak: string;
  spec: LeanStrategySpec;
  metrics: LeanBacktestResult['metrics'];
  score: number;
};

export type OptimizeResult = {
  prompt: string;
  iterations: OptimizeIteration[];
  best: OptimizeIteration;
  improved: boolean;
};

function scoreMetrics(m: LeanBacktestResult['metrics']): number {
  const wr = Number(m.winRate || 0);
  const pnl = Number(m.totalPnlPct || 0);
  const dd = Number(m.maxDrawdownPct || 0);
  const trades = Number(m.trades || 0);
  const pf = Number(m.profitFactor || 0);
  return (
    wr * 0.35 +
    Math.max(-20, Math.min(40, pnl)) * 1.2 +
    Math.max(0, 25 - dd) * 0.8 +
    Math.min(15, trades) * 0.5 +
    Math.min(10, pf * 3)
  );
}

function mutateGrid(base: LeanStrategySpec): LeanStrategySpec[] {
  const out: LeanStrategySpec[] = [];
  const tps = [1.2, 1.8, 2.2, 3.0];
  const sls = [0.8, 1.2, 1.8];
  const rsiBuys = [25, 30, 35];
  for (const tp of tps) {
    for (const sl of sls) {
      if (tp / sl < 1.1) continue;
      out.push({
        ...base,
        exit: { ...base.exit, takeProfitPct: tp, stopLossPct: sl },
        entry: {
          ...base.entry,
          rsiBuyBelow: rsiBuys[out.length % rsiBuys.length],
        },
        name: `${base.name} tp${tp}_sl${sl}`,
      });
    }
  }
  return out.slice(0, 12);
}

@Injectable()
export class LeanOptimizerService {
  private readonly logger = new Logger(LeanOptimizerService.name);

  constructor(
    private readonly pipeline: LeanPipelineService,
    private readonly router: ModelRouterService,
  ) {}

  async optimize(opts: {
    prompt: string;
    symbol?: string;
    userId?: number | null;
    maxIterations?: number;
  }): Promise<OptimizeResult> {
    const maxIter = Math.min(6, Math.max(2, opts.maxIterations ?? 4));
    const symbol = opts.symbol || 'btc_usdt';
    let spec = await this.pipeline.generateStrategy(opts.prompt, symbol);
    const bars = await this.pipeline.fetchBars(spec);
    const iterations: OptimizeIteration[] = [];

    let best: OptimizeIteration | null = null;

    // Seed + grid search (fast, no LLM per candidate)
    const candidates = [spec, ...mutateGrid(spec)];
    const gridN = Math.min(candidates.length, Math.max(3, maxIter + 1));
    for (let i = 0; i < gridN; i++) {
      const c = candidates[i]!;
      const bt = runLeanBacktest(bars, c);
      const row: OptimizeIteration = {
        iteration: i,
        tweak: i === 0 ? 'baseline' : `grid:${c.name}`,
        spec: c,
        metrics: bt.metrics,
        score: scoreMetrics(bt.metrics),
      };
      iterations.push(row);
      if (!best || row.score > best.score) best = row;
    }

    // Optional single AI tweak (skip if maxIterations < 4 to keep latency low)
    if (maxIter >= 4) {
      const tweak = await this.suggestTweak(opts.prompt, best!.spec, best!.metrics);
      if (tweak) {
        const next = {
          ...best!.spec,
          ...tweak.spec,
          entry: { ...best!.spec.entry, ...tweak.spec.entry },
          exit: { ...best!.spec.exit, ...tweak.spec.exit },
        };
        const bt = runLeanBacktest(bars, next);
        const row: OptimizeIteration = {
          iteration: iterations.length,
          tweak: tweak.note,
          spec: next,
          metrics: bt.metrics,
          score: scoreMetrics(bt.metrics),
        };
        iterations.push(row);
        if (row.score > best!.score) best = row;
      }
    }

    const bestBt = runLeanBacktest(bars, best!.spec);
    const reviewScore = Math.min(10, Math.round(best!.score / 8));
    await this.pipeline.persistRun({
      prompt: `[optimize] ${opts.prompt}`,
      userId: opts.userId ?? null,
      spec: best!.spec,
      backtest: bestBt,
      review: {
        verdict: best!.score >= 40 ? 'deploy_demo' : 'iterate',
        score: reviewScore,
        summary: `Optimized over ${iterations.length} iterations; best score ${best!.score.toFixed(1)}`,
        strengths: ['Parameter search'],
        weaknesses: ['In-sample optimization risk'],
        nextTweaks: ['Run walk-forward / Monte Carlo'],
      },
    });

    return {
      prompt: opts.prompt,
      iterations,
      best: best!,
      improved: best!.iteration > 0,
    };
  }

  private async suggestTweak(
    prompt: string,
    spec: LeanStrategySpec,
    metrics: LeanBacktestResult['metrics'],
  ): Promise<{ note: string; spec: Partial<LeanStrategySpec> & { entry?: LeanStrategySpec['entry']; exit?: LeanStrategySpec['exit'] } } | null> {
    const parsed = await this.router.json<{
      note?: string;
      entry?: LeanStrategySpec['entry'];
      exit?: LeanStrategySpec['exit'];
      leverage?: number;
      resolution?: string;
    }>(
      'optimize',
      'You improve LeanStrategySpec. Return STRICT JSON {"note":"...","entry":{...},"exit":{...},"leverage":n,"resolution":"15"|"60"}. Small tweaks only.',
      `Goal: ${prompt}\nCurrent: ${JSON.stringify(spec)}\nMetrics: ${JSON.stringify(metrics)}`,
      { maxTokens: 500, temperature: 0.35 },
    );
    if (!parsed) return null;
    return {
      note: parsed.note || 'ai_tweak',
      spec: {
        entry: parsed.entry,
        exit: parsed.exit,
        leverage: parsed.leverage,
        resolution: parsed.resolution,
      },
    };
  }
}
