import { Injectable, Logger } from '@nestjs/common';
import { IntelligenceService } from '../intelligence/intelligence.service';
import { PositionService } from '../position/position.service';
import { ModelRouterService } from './model-router.service';
import { User } from '../user/user.entity';

export type PortfolioIntelResult = {
  summary: string;
  risk: string;
  diversification: string;
  suggestions: string[];
  scores: {
    riskScore: number;
    diversificationScore: number;
    healthScore: number;
  };
  facts: Record<string, unknown>;
  model: string;
};

@Injectable()
export class PortfolioIntelligenceService {
  private readonly logger = new Logger(PortfolioIntelligenceService.name);

  constructor(
    private readonly intel: IntelligenceService,
    private readonly positions: PositionService,
    private readonly router: ModelRouterService,
  ) {}

  async analyze(opts: {
    user: User;
    locale?: string;
  }): Promise<PortfolioIntelResult> {
    const userId = opts.user.id;
    const [summary, risk, assets, open] = await Promise.all([
      this.intel.getSummary(userId),
      this.intel.getRisk(userId),
      this.intel.getAssets(userId),
      this.positions.findOpenForUser(userId),
    ]);

    const bySymbol = new Map<string, number>();
    for (const p of open) {
      const key = String(p.symbol || 'UNK').toUpperCase();
      bySymbol.set(
        key,
        (bySymbol.get(key) || 0) + Number(p.quantity) * Number(p.entryPrice),
      );
    }
    const exposure = [...bySymbol.entries()]
      .map(([symbol, notional]) => ({ symbol, notional }))
      .sort((a, b) => b.notional - a.notional);

    const facts = {
      summary,
      risk,
      assets,
      openCount: open.length,
      exposure,
      positions: open.slice(0, 20).map((p) => ({
        id: p.id,
        symbol: p.symbol,
        side: p.side,
        leverage: p.leverage,
        entry: Number(p.entryPrice),
        qty: Number(p.quantity),
        notional: Number(p.quantity) * Number(p.entryPrice),
      })),
    };

    const riskScore = Number(
      (summary as { riskScore?: number }).riskScore ??
        (risk as { score?: number }).score ??
        50,
    );
    const topShare =
      exposure[0] && summary.cash > 0
        ? exposure[0].notional / Math.max(summary.cash, 1)
        : exposure.length
          ? 1
          : 0;
    const diversificationScore = Math.max(
      0,
      Math.min(100, Math.round(100 - topShare * 40 - Math.max(0, open.length - 5) * 5)),
    );
    const healthScore = Math.max(
      0,
      Math.min(100, Math.round(100 - riskScore * 0.55 + diversificationScore * 0.2)),
    );

    const localeHint =
      opts.locale === 'fa'
        ? 'Reply fields in Persian (فارسی).'
        : opts.locale === 'en'
          ? 'Reply fields in English.'
          : 'Reply in Persian.';

    const parsed = await this.router.json<{
      summary?: string;
      risk?: string;
      diversification?: string;
      suggestions?: string[];
    }>(
      'analysis',
      `You are CELORAX Portfolio Intelligence. ${localeHint}
Return STRICT JSON:
{"summary":"2-3 sentences","risk":"risk narrative","diversification":"diversification narrative","suggestions":["...","...","..."]}`,
      JSON.stringify(facts).slice(0, 10000),
      { maxTokens: 900, temperature: 0.3 },
    );

    if (!parsed) {
      return {
        summary: `Net worth ≈ ${summary.netWorth} USDT, ${open.length} open positions, riskScore=${riskScore}.`,
        risk: riskScore >= 70 ? 'Portfolio risk is elevated.' : 'Risk looks moderate.',
        diversification:
          exposure[0]
            ? `Largest book: ${exposure[0].symbol} (~${exposure[0].notional.toFixed(0)} notional).`
            : 'No open futures exposure.',
        suggestions: [
          'Size positions to keep single-name exposure under 30% of equity',
          'Add stop-loss on leveraged books',
          'Review correlated BTC/ETH stacks',
        ],
        scores: { riskScore, diversificationScore, healthScore },
        facts,
        model: 'fallback',
      };
    }

    return {
      summary: parsed.summary || '',
      risk: parsed.risk || '',
      diversification: parsed.diversification || '',
      suggestions: Array.isArray(parsed.suggestions)
        ? parsed.suggestions.slice(0, 6)
        : [],
      scores: { riskScore, diversificationScore, healthScore },
      facts,
      model: this.router.resolve('analysis'),
    };
  }
}
