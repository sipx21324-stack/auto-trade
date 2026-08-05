import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LBankService } from '../lbank/lbank.service';
import { OpenRouterService } from '../ai/openrouter.service';
import { LeanRun } from './lean-run.entity';
import {
  defaultStrategyFromPrompt,
  runLeanBacktest,
  type OhlcvBar,
} from './lean-backtest.engine';
import type {
  LeanAiReview,
  LeanBacktestResult,
  LeanPipelineResult,
  LeanStrategySpec,
} from './lean.types';

@Injectable()
export class LeanPipelineService {
  private readonly logger = new Logger(LeanPipelineService.name);

  constructor(
    private readonly lbank: LBankService,
    private readonly ai: OpenRouterService,
    @InjectRepository(LeanRun)
    private readonly runs: Repository<LeanRun>,
  ) {}

  async generateStrategy(
    prompt: string,
    symbol = 'btc_usdt',
  ): Promise<LeanStrategySpec> {
    const fallback = defaultStrategyFromPrompt(prompt, symbol);
    if (!this.ai.isConfigured) return fallback;

    try {
      const res = await this.ai.chat(
        [
          {
            role: 'system',
            content:
              'You are a quant strategy designer for CELORAX Lean Engine. Return STRICT JSON only for LeanStrategySpec.',
          },
          {
            role: 'user',
            content: `User request: ${prompt}
Default symbol: ${symbol}
Return JSON:
{
  "name":"string",
  "symbol":"${symbol}",
  "resolution":"15"|"60"|"5",
  "bars":300,
  "sideBias":"long"|"short"|"both",
  "entry":{"indicator":"rsi"|"ema_cross"|"ichimoku_cloud"|"macd"|"ha_trend","rsiBuyBelow":30,"rsiSellAbove":70,"emaFast":9,"emaSlow":21},
  "exit":{"takeProfitPct":2.2,"stopLossPct":1.2,"rsiExitLongAbove":70,"rsiExitShortBelow":30},
  "leverage":5,
  "rationale":"1-2 sentences"
}`,
          },
        ],
        {
          maxTokens: 700,
          temperature: 0.2,
          responseFormat: { type: 'json_object' },
        },
      );
      const parsed = JSON.parse(res.content) as Partial<LeanStrategySpec>;
      return {
        ...fallback,
        ...parsed,
        symbol: parsed.symbol || symbol,
        entry: { ...fallback.entry, ...(parsed.entry || {}) },
        exit: { ...fallback.exit, ...(parsed.exit || {}) },
        bars: Math.min(500, Math.max(80, Number(parsed.bars) || 300)),
        leverage: Math.min(20, Math.max(1, Number(parsed.leverage) || 5)),
      };
    } catch (err) {
      this.logger.warn(`strategy generate fallback: ${(err as Error).message}`);
      return fallback;
    }
  }

  async backtest(spec: LeanStrategySpec) {
    const bars = await this.fetchBars(spec);
    return runLeanBacktest(bars, spec);
  }

  async fetchBars(spec: Pick<LeanStrategySpec, 'symbol' | 'resolution' | 'bars'>): Promise<OhlcvBar[]> {
    const barsRaw = await this.lbank.getKlines(
      spec.symbol,
      spec.resolution || '15',
      Math.min(500, Math.max(80, spec.bars || 300)),
    );
    const bars: OhlcvBar[] = (barsRaw || []).map((b: any) => ({
      time: b.time ?? b.timestamp ?? b.t,
      open: Number(b.open),
      high: Number(b.high),
      low: Number(b.low),
      close: Number(b.close),
      volume: Number(b.volume ?? 0),
    }));
    if (bars.length < 40) {
      throw new Error(`Not enough candles for backtest (${bars.length})`);
    }
    return bars;
  }

  async persistRun(opts: {
    prompt: string;
    userId?: number | null;
    spec: LeanStrategySpec;
    backtest: LeanBacktestResult;
    review: LeanAiReview;
  }) {
    return this.runs.save(
      this.runs.create({
        userId: opts.userId ?? null,
        prompt: opts.prompt,
        symbol: opts.spec.symbol,
        spec: opts.spec as unknown as Record<string, unknown>,
        metrics: opts.backtest.metrics as unknown as Record<string, unknown>,
        review: opts.review as unknown as Record<string, unknown>,
        equityCurve: opts.backtest.equityCurve,
        sampleTrades: opts.backtest.sampleTrades,
        status: 'completed',
      }),
    );
  }

  async review(
    prompt: string,
    spec: LeanStrategySpec,
    metrics: Record<string, unknown>,
  ): Promise<LeanAiReview> {
    const fallback: LeanAiReview = {
      verdict:
        Number(metrics.trades) >= 5 && Number(metrics.winRate) >= 45
          ? 'deploy_demo'
          : Number(metrics.trades) >= 3
            ? 'iterate'
            : 'reject',
      score: Math.min(
        10,
        Math.max(
          1,
          Math.round(
            Number(metrics.winRate || 0) / 12 +
              Math.max(0, Number(metrics.totalPnlPct || 0)) / 5,
          ),
        ),
      ),
      summary: `Backtest ${metrics.trades} trades, winRate ${Number(metrics.winRate || 0).toFixed(1)}%, pnl ${Number(metrics.totalPnlPct || 0).toFixed(2)}%.`,
      strengths: ['Rules are explicit and testable'],
      weaknesses: ['Engine is simplified vs full QuantConnect Lean'],
      nextTweaks: ['Adjust TP/SL', 'Try another timeframe'],
    };
    if (!this.ai.isConfigured) return fallback;

    try {
      const res = await this.ai.chat(
        [
          {
            role: 'system',
            content:
              'You are a risk-aware quant reviewer. Return STRICT JSON for LeanAiReview.',
          },
          {
            role: 'user',
            content: `User prompt: ${prompt}
Strategy: ${JSON.stringify(spec)}
Metrics: ${JSON.stringify(metrics)}
Return JSON:
{"verdict":"deploy_demo"|"iterate"|"reject","score":1-10,"summary":"...","strengths":["..."],"weaknesses":["..."],"nextTweaks":["..."]}`,
          },
        ],
        {
          maxTokens: 600,
          temperature: 0.2,
          responseFormat: { type: 'json_object' },
        },
      );
      const parsed = JSON.parse(res.content) as LeanAiReview;
      return { ...fallback, ...parsed };
    } catch (err) {
      this.logger.warn(`AI review fallback: ${(err as Error).message}`);
      return fallback;
    }
  }

  /**
   * Full pipeline: AI strategy → Lean backtest → AI review.
   * `fast: true` skips LLM generate/review (MCP/copilot) to avoid gateway 504s.
   */
  async runPipeline(opts: {
    prompt: string;
    symbol?: string;
    userId?: number | null;
    fast?: boolean;
  }): Promise<LeanPipelineResult> {
    const symbol = opts.symbol || 'btc_usdt';
    const spec = opts.fast
      ? defaultStrategyFromPrompt(opts.prompt, symbol)
      : await this.generateStrategy(opts.prompt, symbol);
    const backtest = await this.backtest(spec);
    const metrics = backtest.metrics as unknown as Record<string, unknown>;
    const review = opts.fast
      ? this.heuristicReview(metrics)
      : await this.review(opts.prompt, spec, metrics);

    const row = await this.persistRun({
      prompt: opts.prompt,
      userId: opts.userId ?? null,
      spec,
      backtest,
      review,
    });

    return {
      runId: row.id,
      prompt: opts.prompt,
      spec,
      backtest,
      review,
    };
  }

  private heuristicReview(metrics: Record<string, unknown>): LeanAiReview {
    return {
      verdict:
        Number(metrics.trades) >= 5 && Number(metrics.winRate) >= 45
          ? 'deploy_demo'
          : Number(metrics.trades) >= 3
            ? 'iterate'
            : 'reject',
      score: Math.min(
        10,
        Math.max(
          1,
          Math.round(
            Number(metrics.winRate || 0) / 12 +
              Math.max(0, Number(metrics.totalPnlPct || 0)) / 5,
          ),
        ),
      ),
      summary: `Backtest ${metrics.trades} trades, winRate ${Number(metrics.winRate || 0).toFixed(1)}%, pnl ${Number(metrics.totalPnlPct || 0).toFixed(2)}%.`,
      strengths: ['Rules are explicit and testable'],
      weaknesses: ['Fast mode skipped LLM refinement'],
      nextTweaks: [
        'Open /intelligence/quant for full AI optimize',
        'Adjust TP/SL',
      ],
    };
  }

  async getRun(id: number) {
    return this.runs.findOne({ where: { id } });
  }

  async listRuns(userId?: number | null, limit = 20) {
    const qb = this.runs
      .createQueryBuilder('r')
      .orderBy('r.createdAt', 'DESC')
      .take(Math.min(50, Math.max(1, limit)));
    if (userId != null) qb.andWhere('r.userId = :userId', { userId });
    return qb.getMany();
  }
}
