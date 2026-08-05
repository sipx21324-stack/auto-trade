import { Injectable, Logger } from '@nestjs/common';
import { runLeanBacktest, type OhlcvBar } from './lean-backtest.engine';
import type { LeanAiReview, LeanStrategySpec } from './lean.types';
import {
  runMonteCarlo,
  type MonteCarloResult,
  type WalkForwardResult,
} from './monte-carlo';
import { LeanPipelineService } from './lean-pipeline.service';
import { LeanOptimizerService } from './lean-optimizer.service';
import { ModelRouterService } from '../ai/model-router.service';
import { PositionService } from '../position/position.service';
import { AccountService } from '../account/account.service';
import { User } from '../user/user.entity';

export type QuantAgentResult = {
  prompt: string;
  spec: LeanStrategySpec;
  backtestMetrics: Record<string, unknown>;
  equityCurve?: Array<{ t: string; equity: number }>;
  leanLogic?: string;
  optimization: {
    bestScore: number;
    iterations: number;
    improved: boolean;
  };
  monteCarlo: MonteCarloResult;
  walkForward: WalkForwardResult;
  report: string;
  review: LeanAiReview;
  paper?: { ok: boolean; positionId?: number; detail?: string };
  runId?: number;
  architecture?: { brain: string; engine: string };
};

@Injectable()
export class QuantAgentService {
  private readonly logger = new Logger(QuantAgentService.name);

  constructor(
    private readonly pipeline: LeanPipelineService,
    private readonly optimizer: LeanOptimizerService,
    private readonly router: ModelRouterService,
    private readonly positions: PositionService,
    private readonly accounts: AccountService,
  ) {}

  async run(opts: {
    prompt: string;
    symbol?: string;
    user?: User | null;
    deployDemo?: boolean;
    locale?: string;
  }): Promise<QuantAgentResult> {
    const symbol = opts.symbol || 'btc_usdt';
    const opt = await this.optimizer.optimize({
      prompt: opts.prompt,
      symbol,
      userId: opts.user?.id ?? null,
      maxIterations: 3,
    });
    const spec = opt.best.spec;
    const bars = await this.pipeline.fetchBars(spec);
    const bt = runLeanBacktest(bars, spec);
    const monteCarlo = runMonteCarlo(bt.sampleTrades, 200);
    const walkForward = this.walkForward(bars, spec);

    const review: LeanAiReview = {
      verdict:
        opt.best.score >= 42 && walkForward.robustness !== 'weak'
          ? 'deploy_demo'
          : opt.best.score >= 30
            ? 'iterate'
            : 'reject',
      score: Math.min(10, Math.round(opt.best.score / 8)),
      summary: `Opt score ${opt.best.score.toFixed(1)}; MC p50=${monteCarlo.p50}; WF=${walkForward.robustness}`,
      strengths: ['Optimized params', 'Monte Carlo + walk-forward'],
      weaknesses: walkForward.robustness === 'weak' ? ['Weak OOS robustness'] : [],
      nextTweaks: ['Publish to marketplace', 'Deploy demo'],
    };

    const localeHint =
      opts.locale === 'fa' ? 'Write the report in Persian.' : 'Write the report in English.';
    let report = `Strategy ${spec.name}: pnl ${bt.metrics.totalPnlPct.toFixed(2)}%, WR ${bt.metrics.winRate.toFixed(1)}%, MC p50=${monteCarlo.p50}, WF=${walkForward.robustness}.`;
    try {
      const res = await this.router.chat(
        'optimize',
        [
          {
            role: 'system',
            content: `You are CELORAX Quant Agent. ${localeHint} Produce a crisp research report (max 180 words): setup, backtest, optimization, Monte Carlo, walk-forward, deploy recommendation.`,
          },
          {
            role: 'user',
            content: JSON.stringify({
              prompt: opts.prompt,
              spec,
              metrics: bt.metrics,
              optimization: {
                bestScore: opt.best.score,
                iterations: opt.iterations.length,
              },
              monteCarlo,
              walkForward,
              review,
            }).slice(0, 7000),
          },
        ],
        { maxTokens: 600, temperature: 0.3 },
      );
      if (res.content?.trim()) report = res.content.trim();
    } catch (err) {
      this.logger.warn(`quant report: ${(err as Error).message}`);
    }

    const persisted = await this.pipeline.persistRun({
      prompt: `[quant-agent] ${opts.prompt}`,
      userId: opts.user?.id ?? null,
      spec,
      backtest: bt,
      review,
    });

    let paper: QuantAgentResult['paper'];
    if (
      opts.deployDemo &&
      opts.user &&
      (review.verdict === 'deploy_demo' || opt.best.score >= 42)
    ) {
      paper = await this.deployDemo(opts.user, spec);
    }

    return {
      prompt: opts.prompt,
      spec,
      backtestMetrics: bt.metrics as unknown as Record<string, unknown>,
      equityCurve: bt.equityCurve,
      leanLogic: this.toLeanLogic(spec),
      optimization: {
        bestScore: opt.best.score,
        iterations: opt.iterations.length,
        improved: opt.improved,
      },
      monteCarlo,
      walkForward,
      report,
      review,
      paper,
      runId: persisted.id,
      architecture: {
        brain: 'LLM (DeepSeek/OpenRouter) — understands prompt, designs rules, writes the human report',
        engine: 'CELORAX Lean Engine — runs candles, computes equity/trades/metrics (not an LLM)',
      },
    };
  }

  /** Readable Lean-style rules the user can inspect (not QuantConnect C# binary). */
  private toLeanLogic(spec: LeanStrategySpec): string {
    const ind = spec.entry.indicator;
    const lines = [
      `// CELORAX Lean Strategy — ${spec.name}`,
      `symbol = ${spec.symbol}`,
      `resolution = ${spec.resolution}m`,
      `leverage = ${spec.leverage}`,
      `sideBias = ${spec.sideBias}`,
      '',
      `// Entry (${ind})`,
    ];
    if (ind === 'ichimoku_cloud') {
      lines.push(
        'if price > cloudTop and tenkan > kijun and rsi < 70: BUY',
        'if price < cloudBot and tenkan < kijun and rsi > 30: SELL',
      );
    } else if (ind === 'ema_cross') {
      lines.push(
        `if ema(${spec.entry.emaFast ?? 9}) crosses above ema(${spec.entry.emaSlow ?? 21}): BUY`,
        `if ema(${spec.entry.emaFast ?? 9}) crosses below ema(${spec.entry.emaSlow ?? 21}): SELL`,
      );
    } else if (ind === 'macd') {
      lines.push(
        'if macd_hist crosses above 0: BUY',
        'if macd_hist crosses below 0: SELL',
      );
    } else if (ind === 'ha_trend') {
      lines.push(
        'if heikin_ashi bullish (2 bars) and rsi < 65: BUY',
        'if heikin_ashi bearish (2 bars) and rsi > 35: SELL',
      );
    } else {
      lines.push(
        `if rsi <= ${spec.entry.rsiBuyBelow ?? 30}: BUY`,
        `if rsi >= ${spec.entry.rsiSellAbove ?? 70}: SELL`,
      );
    }
    lines.push(
      '',
      '// Exit',
      `take_profit = ${spec.exit.takeProfitPct}%`,
      `stop_loss = ${spec.exit.stopLossPct}%`,
      `// + signal exits / EOD close`,
    );
    return lines.join('\n');
  }

  walkForward(bars: OhlcvBar[], spec: LeanStrategySpec): WalkForwardResult {
    const folds: WalkForwardResult['folds'] = [];
    const n = bars.length;
    if (n < 120) {
      const full = runLeanBacktest(bars, spec).metrics;
      return {
        folds: [],
        avgTestPnlPct: full.totalPnlPct,
        avgTestWinRate: full.winRate,
        robustness: 'weak',
      };
    }
    const foldSize = Math.floor(n / 3);
    for (let i = 0; i < 2; i++) {
      const trainStart = i * Math.floor(foldSize / 2);
      const trainEnd = trainStart + foldSize;
      const testEnd = Math.min(n, trainEnd + Math.floor(foldSize / 2));
      const trainBars = bars.slice(trainStart, trainEnd);
      const testBars = bars.slice(trainEnd, testEnd);
      if (trainBars.length < 40 || testBars.length < 20) continue;
      folds.push({
        trainBars: trainBars.length,
        testBars: testBars.length,
        train: runLeanBacktest(trainBars, spec).metrics,
        test: runLeanBacktest(testBars, spec).metrics,
      });
    }
    const avgTestPnlPct =
      folds.reduce((s, f) => s + f.test.totalPnlPct, 0) / Math.max(1, folds.length);
    const avgTestWinRate =
      folds.reduce((s, f) => s + f.test.winRate, 0) / Math.max(1, folds.length);
    const robustness: WalkForwardResult['robustness'] =
      avgTestPnlPct > 1 && avgTestWinRate >= 45
        ? 'strong'
        : avgTestPnlPct > -2
          ? 'mixed'
          : 'weak';
    return {
      folds,
      avgTestPnlPct: Number(avgTestPnlPct.toFixed(3)),
      avgTestWinRate: Number(avgTestWinRate.toFixed(2)),
      robustness,
    };
  }

  async deployDemo(
    user: User,
    spec: LeanStrategySpec,
  ): Promise<{ ok: boolean; positionId?: number; detail?: string }> {
    try {
      const accounts = await this.accounts.findAllByUser(user.id);
      const demo =
        accounts.find((a) => a.type === 'demo' && a.isActive) ||
        accounts.find((a) => a.type === 'demo');
      if (!demo) return { ok: false, detail: 'No demo account' };

      const mark = await this.positions.getMarkPrice(spec.symbol);
      if (!(mark > 0)) return { ok: false, detail: 'No mark price' };

      const marginBudget = Math.min(50, Number(demo.balance) * 0.05);
      const lev = Math.min(5, Math.max(1, spec.leverage || 5));
      const notional = marginBudget * lev;
      const quantity = notional / mark;
      if (!(quantity > 0)) return { ok: false, detail: 'Size too small' };

      const side =
        spec.sideBias === 'short'
          ? 'short'
          : spec.sideBias === 'long'
            ? 'long'
            : 'long';
      const base = spec.symbol.replace(/_usdt$/i, '').toUpperCase();
      const symbol = `${base}/USDT`;
      const opened = await this.positions.open(
        {
          symbol,
          side,
          quantity,
          leverage: lev,
          accountId: demo.id,
          orderType: 'market',
        },
        user,
      );
      return {
        ok: true,
        positionId: opened.id,
        detail: `Paper ${side} ${symbol} qty=${quantity.toFixed(6)}`,
      };
    } catch (err) {
      return { ok: false, detail: (err as Error).message };
    }
  }
}
