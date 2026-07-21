import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OpenRouterService } from './openrouter.service';
import { QuantService } from '../quant/quant.service';
import { RedisService } from '../redis/redis.service';
import { AiAnalysis } from './ai-analysis.entity';
import type { QuantSnapshot } from '../quant/dto/quant-analysis.dto';
import type { AiTradingAnalysis } from './dto/ai.dto';

const SYSTEM_PROMPT = `You are a professional cryptocurrency quantitative analyst AI. You analyze market data provided as structured JSON and produce precise trading assessments.

You MUST respond with a valid JSON object matching this exact schema:
{
  "signal": "BUY" | "SELL" | "HOLD" | "STRONG_BUY" | "STRONG_SELL",
  "confidence": <0-100>,
  "signalScore": <integer 1-10>,
  "priceTarget": <absolute BTC/USDT price number or null>,
  "entryPrice": <number or null>,
  "stopLoss": <number or null>,
  "takeProfit1": <number or null>,
  "takeProfit2": <number or null>,
  "takeProfit3": <number or null>,
  "riskRewardRatio": <number or null>,
  "timeframe": "<string>",
  "reasoning": "<detailed reasoning>",
  "keyFactors": ["<factor1>", "<factor2>", ...],
  "riskLevel": "LOW" | "MEDIUM" | "HIGH" | "EXTREME",
  "departureScore": <0-100>,
  "trendStrength": <0-100>,
  "continuationProbability": <0-100>,
  "fakeSignalProbability": <0-100>,
  "expectedMove": "<e.g. +1.2% or 1.8 ATR>",
  "stopLossQuality": <0-100>,
  "marketStructure": "<description>",
  "momentumAnalysis": "<description>",
  "volumeAnalysis": "<description>",
  "indicatorConfluence": "<description>",
  "warnings": ["<warning1>", ...]
}

ANALYSIS GUIDELINES:
- Evaluate ALL indicators holistically — Heikin-Ashi, Ichimoku, RSI, MACD, ATR, Volume, EMA, Market Structure, S/R
- Cross-reference higher timeframes (HTF) provided in the snapshot
- Weight market structure (HH/HL/LH/LL, BOS, CHOCH) heavily
- Check for divergences between price and indicators
- Assess volume confirmation for moves
- Consider the trading session (Asian/London/NY) for volatility expectations
- Flag potential fake signals or traps
- Be conservative — prefer HOLD over uncertain entries
- signalScore (1-10): overall quality of the current direction / setup for traders
- priceTarget: realistic absolute price the move can reach from current/entry context
- expectedMove: short human text (% or ATR)
- Rate stop loss quality based on ATR and S/R proximity`;

export type EnsureContext = {
  symbol?: string;
  resolution: string;
  signalType?: string;
  price?: number;
  signalId?: number;
  candleTime?: string;
  model?: string;
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly openRouter: OpenRouterService,
    private readonly quantService: QuantService,
    private readonly redis: RedisService,
    @InjectRepository(AiAnalysis)
    private readonly analysisRepo: Repository<AiAnalysis>,
  ) {}

  /**
   * Run a full AI analysis: build quant snapshot → send to OpenRouter → parse result.
   */
  async analyze(
    symbol = 'btc_usdt',
    resolution = '5',
    model?: string,
    ctx?: {
      signalId?: number | null;
      candleTime?: string | null;
      signalType?: string | null;
      price?: number | null;
    },
  ): Promise<AiAnalysis> {
    this.logger.log(`Starting AI analysis for ${symbol} @ ${resolution}m`);

    const snapshot = await this.quantService.buildSnapshot(symbol, resolution);
    const userPrompt = this.formatPrompt(snapshot, symbol, resolution, ctx);

    const response = await this.openRouter.prompt(
      SYSTEM_PROMPT,
      userPrompt,
      {
        model,
        maxTokens: 4096,
        temperature: 0.2,
        responseFormat: { type: 'json_object' },
      },
    );

    let analysis: AiTradingAnalysis | null = null;
    let parsed = false;
    let error: string | null = null;

    try {
      analysis = this.parseResponse(response.content);
      parsed = true;
    } catch (parseErr) {
      error = `Parse error: ${(parseErr as Error).message}`;
      this.logger.warn(`Failed to parse AI response: ${error}`);
      this.logger.debug(`Raw response: ${response.content.substring(0, 500)}`);
    }

    const entity = this.analysisRepo.create({
      symbol,
      resolution,
      signalId: ctx?.signalId ?? null,
      candleTime: ctx?.candleTime ?? null,
      signalType: ctx?.signalType ?? analysis?.signal ?? null,
      model: response.model,
      quantSnapshot: snapshot as unknown as Record<string, unknown>,
      prompt: userPrompt,
      rawResponse: response.content,
      analysis,
      promptTokens: response.usage.promptTokens,
      completionTokens: response.usage.completionTokens,
      totalTokens: response.usage.totalTokens,
      parsed,
      error,
    });

    const saved = await this.analysisRepo.save(entity);
    this.logger.log(
      `AI analysis saved #${saved.id} | signal=${analysis?.signal ?? 'PARSE_FAIL'} | score=${analysis?.signalScore ?? '-'} | tokens=${response.usage.totalTokens}`,
    );

    return saved;
  }

  /**
   * Shared ensure: DB hit first; on miss call OpenRouter once (Redis lock).
   */
  async ensure(ctx: EnsureContext): Promise<AiAnalysis> {
    const symbol = ctx.symbol ?? 'btc_usdt';
    const resolution = ctx.resolution;
    if (!resolution) {
      throw new Error('resolution is required');
    }
    if (!ctx.signalId && !ctx.candleTime) {
      throw new Error('signalId or candleTime is required');
    }

    const existing = await this.findExisting(symbol, resolution, ctx);
    if (existing) return existing;

    if (!this.openRouter.isConfigured) {
      throw new Error('OPENROUTER_API_KEY is not configured');
    }

    const lockKey = `ai:ensure:${resolution}:${ctx.signalId ?? ctx.candleTime}`;
    const gotLock = await this.redis.setNx(lockKey, '1', 90);

    if (!gotLock) {
      // Another caller is generating — poll DB briefly
      for (let i = 0; i < 30; i++) {
        await sleep(1000);
        const hit = await this.findExisting(symbol, resolution, ctx);
        if (hit) return hit;
      }
      throw new Error('Timed out waiting for AI analysis');
    }

    try {
      // Re-check after acquiring lock
      const again = await this.findExisting(symbol, resolution, ctx);
      if (again) return again;

      return await this.analyze(symbol, resolution, ctx.model, {
        signalId: ctx.signalId ?? null,
        candleTime: ctx.candleTime ?? null,
        signalType: ctx.signalType ?? null,
        price: ctx.price ?? null,
      });
    } finally {
      await this.redis.del(lockKey);
    }
  }

  async findBySignalId(signalId: number): Promise<AiAnalysis | null> {
    return this.analysisRepo.findOne({
      where: { signalId, parsed: true },
      order: { createdAt: 'DESC' },
    });
  }

  private async findExisting(
    symbol: string,
    resolution: string,
    ctx: EnsureContext,
  ): Promise<AiAnalysis | null> {
    if (ctx.signalId != null) {
      return this.analysisRepo.findOne({
        where: {
          symbol,
          resolution,
          signalId: ctx.signalId,
          parsed: true,
        },
        order: { createdAt: 'DESC' },
      });
    }
    if (ctx.candleTime) {
      return this.analysisRepo.findOne({
        where: {
          symbol,
          resolution,
          candleTime: ctx.candleTime,
          parsed: true,
        },
        order: { createdAt: 'DESC' },
      });
    }
    return null;
  }

  /**
   * Chat with AI using quant context — free-form Q&A.
   */
  async chat(
    message: string,
    symbol = 'btc_usdt',
    resolution = '5',
    model?: string,
    maxTokens?: number,
  ): Promise<{ response: string; model: string; tokens: number }> {
    const snapshot = await this.quantService.buildSnapshot(symbol, resolution);

    const contextPrompt = `Current market context for ${symbol} @ ${resolution}m:
${JSON.stringify(this.buildCompactSnapshot(snapshot), null, 2)}

User question: ${message}`;

    const response = await this.openRouter.prompt(
      `You are a professional crypto trading AI assistant. You have access to real-time market data. Answer the user's question based on the current market context provided. Be concise and actionable. Reply in the same language the user writes in.`,
      contextPrompt,
      {
        model,
        maxTokens: maxTokens ?? 2048,
        temperature: 0.4,
      },
    );

    return {
      response: response.content,
      model: response.model,
      tokens: response.usage.totalTokens,
    };
  }

  async getLatest(symbol = 'btc_usdt', resolution = '5'): Promise<AiAnalysis | null> {
    return this.analysisRepo.findOne({
      where: { symbol, resolution, parsed: true },
      order: { createdAt: 'DESC' },
    });
  }

  async getHistory(symbol = 'btc_usdt', resolution = '5', limit = 20): Promise<AiAnalysis[]> {
    return this.analysisRepo.find({
      where: { symbol, resolution },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  @Cron('30 */5 * * * *')
  async autoAnalyze() {
    if (!this.openRouter.isConfigured) return;

    try {
      this.logger.log('Cron: running AI analysis…');
      await this.analyze('btc_usdt', '5');
    } catch (err) {
      this.logger.error(`Cron AI analysis failed: ${(err as Error).message}`);
    }
  }

  // ─── Private helpers ──────────────────────────────────────────────────

  private formatPrompt(
    snapshot: QuantSnapshot,
    symbol: string,
    resolution: string,
    ctx?: {
      signalId?: number | null;
      candleTime?: string | null;
      signalType?: string | null;
      price?: number | null;
    },
  ): string {
    const compact = this.buildCompactSnapshot(snapshot);
    const mark =
      ctx?.price ??
      snapshot.realCandles[snapshot.realCandles.length - 1]?.close ??
      null;

    const contextLines: string[] = [];
    if (ctx?.signalType) {
      contextLines.push(`Trade direction context: ${ctx.signalType}`);
    }
    if (mark != null) {
      contextLines.push(`Mark / reference price: $${mark}`);
    }
    if (ctx?.signalId != null) {
      contextLines.push(`Linked ACTIVE signal id: ${ctx.signalId}`);
    }
    if (ctx?.candleTime) {
      contextLines.push(
        `Forming HA alarm candleTime: ${ctx.candleTime} (color change not yet confirmed)`,
      );
    }

    return `Analyze this ${symbol} market data on ${resolution}m timeframe and provide a trading assessment.

${contextLines.length ? `CONTEXT:\n${contextLines.join('\n')}\n` : ''}
MARKET DATA:
${JSON.stringify(compact, null, 2)}

Respond with JSON following the schema. Include signalScore (1-10) and priceTarget (absolute USD). Focus on actionable insights.`;
  }

  private buildCompactSnapshot(s: QuantSnapshot) {
    return {
      timestamp: s.timestamp,
      symbol: s.symbol,
      currentPrice: s.realCandles[s.realCandles.length - 1]?.close,
      heikinAshi: s.heikinAshi,
      lastCandles: s.realCandles.slice(-10).map((c) => ({
        o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume,
      })),
      lastHaCandles: s.haCandles.slice(-10).map((c) => ({
        o: round(c.open), h: round(c.high), l: round(c.low), c: round(c.close),
      })),
      ichimokuM5: s.ichimokuM5,
      ichimokuM15: s.ichimokuM15,
      rsi: s.rsi,
      macd: s.macd,
      atr: s.atr,
      volume: s.volume,
      ema: s.ema,
      marketStructure: s.marketStructure,
      supportResistance: s.supportResistance,
      higherTimeframeTrend: s.higherTimeframeTrend,
      orderFlow: s.orderFlow,
      tradingSession: s.tradingSession,
      btcStatus: s.btcStatus,
    };
  }

  private parseResponse(raw: string): AiTradingAnalysis {
    let jsonStr = raw.trim();

    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }

    const objMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (!objMatch) {
      throw new Error('No JSON object found in response');
    }

    const parsed = JSON.parse(objMatch[0]);

    const required = ['signal', 'confidence', 'reasoning'];
    for (const field of required) {
      if (parsed[field] === undefined) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    const validSignals = ['BUY', 'SELL', 'HOLD', 'STRONG_BUY', 'STRONG_SELL'];
    if (!validSignals.includes(parsed.signal)) {
      parsed.signal = 'HOLD';
    }

    const validRisk = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME'];
    if (!validRisk.includes(parsed.riskLevel)) {
      parsed.riskLevel = 'MEDIUM';
    }

    const numericFields = [
      'confidence', 'departureScore', 'trendStrength',
      'continuationProbability', 'fakeSignalProbability',
      'stopLossQuality',
    ];
    for (const field of numericFields) {
      if (typeof parsed[field] === 'number') {
        parsed[field] = Math.max(0, Math.min(100, Math.round(parsed[field])));
      } else {
        parsed[field] = 50;
      }
    }

    // signalScore 1–10 (fallback from confidence)
    if (typeof parsed.signalScore === 'number' && Number.isFinite(parsed.signalScore)) {
      parsed.signalScore = Math.max(1, Math.min(10, Math.round(parsed.signalScore)));
    } else if (typeof parsed.confidence === 'number') {
      parsed.signalScore = Math.max(1, Math.min(10, Math.round(parsed.confidence / 10)));
    } else {
      parsed.signalScore = 5;
    }

    // priceTarget absolute
    if (typeof parsed.priceTarget === 'number' && Number.isFinite(parsed.priceTarget)) {
      parsed.priceTarget = parsed.priceTarget;
    } else if (typeof parsed.takeProfit1 === 'number') {
      parsed.priceTarget = parsed.takeProfit1;
    } else {
      parsed.priceTarget = null;
    }

    if (typeof parsed.expectedMove !== 'string') {
      parsed.expectedMove = '';
    }

    if (!Array.isArray(parsed.keyFactors)) parsed.keyFactors = [];
    if (!Array.isArray(parsed.warnings)) parsed.warnings = [];

    return parsed as AiTradingAnalysis;
  }
}

function round(v: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
