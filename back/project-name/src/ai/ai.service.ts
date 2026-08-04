import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OpenRouterService } from './openrouter.service';
import { AiCreditsService } from './ai-credits.service';
import { QuantService } from '../quant/quant.service';
import { RedisService } from '../redis/redis.service';
import { AiAnalysis } from './ai-analysis.entity';
import type { QuantSnapshot } from '../quant/dto/quant-analysis.dto';
import type { AiTradingAnalysis } from './dto/ai.dto';

const SYSTEM_PROMPT = `You are a professional cryptocurrency quantitative analyst AI. You analyze market data provided as structured JSON and produce precise trading assessments.

CRITICAL OUTPUT RULES:
- Reply with ONE JSON object only.
- No markdown fences, no prose before/after, no chain-of-thought outside the JSON.
- The first character must be "{" and the last must be "}".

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
  /** When set, 1 AI credit is charged only if a new analysis is generated */
  userId?: number;
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly openRouter: OpenRouterService,
    private readonly credits: AiCreditsService,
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

    const resolvedModel = model ?? this.openRouter.model;
    // DeepSeek supports json_object; Hy3 often dumps reasoning without schema JSON
    const wantsJsonMode =
      this.openRouter.providerName === 'deepseek' || !/hy3/i.test(resolvedModel);

    const response = await this.openRouter.prompt(
      SYSTEM_PROMPT,
      userPrompt,
      {
        model: resolvedModel,
        maxTokens: 4096,
        temperature: 0.2,
        // Hy3 often ignores / mishandles json_object and dumps reasoning only
        ...(wantsJsonMode
          ? { responseFormat: { type: 'json_object' as const } }
          : {}),
      },
    );

    let analysis: AiTradingAnalysis | null = null;
    let parsed = false;
    let error: string | null = null;

    try {
      analysis = this.parseResponse(response.content, ctx?.signalType ?? null);
      parsed = true;
    } catch (parseErr) {
      error = `Parse error: ${(parseErr as Error).message}`;
      this.logger.warn(`Failed to parse AI response: ${error}`);
      this.logger.warn(
        `Raw response head: ${response.content.substring(0, 400).replace(/\s+/g, ' ')}`,
      );
      // Keep UI usable — synthesize a minimal card from context + text
      analysis = this.fallbackAnalysis(
        response.content,
        ctx?.signalType ?? null,
        ctx?.price ?? null,
      );
      parsed = true;
      error = `${error} (used fallback card)`;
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
      throw new Error('AI API key is not configured (set DEEPSEEK_API_KEY)');
    }

    // Hy3 often needs 30–90s; lock/wait must outlive that.
    const LOCK_TTL_SEC = 180;
    const WAIT_SEC = 120;
    const lockKey = `ai:ensure:${resolution}:${ctx.signalId ?? ctx.candleTime}`;

    let gotLock = await this.redis.setNx(lockKey, '1', LOCK_TTL_SEC);

    if (!gotLock) {
      this.logger.log(`AI ensure waiting on lock ${lockKey}`);
      for (let i = 0; i < WAIT_SEC; i++) {
        await sleep(1000);
        const hit = await this.findExisting(symbol, resolution, ctx);
        if (hit) return hit;

        // Lock may have expired while the previous worker died — try steal
        if (i > 0 && i % 20 === 0) {
          gotLock = await this.redis.setNx(lockKey, '1', LOCK_TTL_SEC);
          if (gotLock) {
            this.logger.warn(`AI ensure stole stale lock ${lockKey}`);
            break;
          }
        }
      }

      if (!gotLock) {
        // Last resort: clear and take over so the UI is not stuck forever
        await this.redis.del(lockKey);
        gotLock = await this.redis.setNx(lockKey, '1', LOCK_TTL_SEC);
        if (!gotLock) {
          throw new Error(
            'Timed out waiting for AI analysis — another request is still running. Retry in a few seconds.',
          );
        }
        this.logger.warn(`AI ensure force-acquired lock ${lockKey}`);
      }
    }

    try {
      // Re-check after acquiring lock
      const again = await this.findExisting(symbol, resolution, ctx);
      if (again) return again;

      if (ctx.userId != null) {
        await this.credits.requireCredits(ctx.userId, 1);
      }

      const saved = await this.analyze(symbol, resolution, ctx.model, {
        signalId: ctx.signalId ?? null,
        candleTime: ctx.candleTime ?? null,
        signalType: ctx.signalType ?? null,
        price: ctx.price ?? null,
      });

      if (ctx.userId != null) {
        await this.credits.deduct(ctx.userId, 1);
      }

      return saved;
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
   * Desk AI Strategy pack for futures ticket (MEXC-style).
   * Uses OpenRouter/DeepSeek — no quant snapshot required.
   */
  async deskStrategies(input: {
    symbol: string;
    markPrice?: number;
    change24hPct?: number;
    high24h?: number;
    low24h?: number;
    model?: string;
  }): Promise<{
    popular: {
      name: string;
      pair: string;
      leverage: number;
      winRate7d: number;
      pnl7d: number;
      summary: string;
      side: 'long' | 'short';
      stopLossPct: number;
      takeProfitPct: number;
    };
    strategies: Array<{
      id: string;
      name: string;
      blurb: string;
      heat: number;
      side: 'long' | 'short';
      leverage: number;
      stopLossPct: number;
      takeProfitPct: number;
    }>;
    insight: string;
    model: string;
    source: 'ai' | 'fallback';
  }> {
    const symbol = (input.symbol || 'BTC-SWAP-USDT').toUpperCase();
    const base =
      symbol.replace(/-SWAP-USDT$/i, '').replace(/-SWAP-USDC$/i, '') || 'BTC';
    const fallback = this.fallbackDeskStrategies(symbol, base, input.markPrice);

    if (!this.openRouter.isConfigured) {
      return { ...fallback, source: 'fallback' as const };
    }

    const system = `You are CELORAX AI Strategy for USDT-M perpetual futures desks.
Return ONLY valid JSON (no markdown) with this exact shape:
{
  "popular": {
    "name": string,
    "pair": string,
    "leverage": number,
    "winRate7d": number,
    "pnl7d": number,
    "summary": string,
    "side": "long" | "short",
    "stopLossPct": number,
    "takeProfitPct": number
  },
  "strategies": [
    {
      "id": string,
      "name": string,
      "blurb": string,
      "heat": number,
      "side": "long" | "short",
      "leverage": number,
      "stopLossPct": number,
      "takeProfitPct": number
    }
  ],
  "insight": string
}
Rules:
- 4 strategies max, educational/template style (MACD, Bollinger, RSI, Candle, etc.)
- leverage 5–50, stopLossPct/takeProfitPct as positive percents (e.g. 1.5, 3)
- heat is popularity score 100–600
- reply insight in the user's market language (English is fine)
- do NOT invent live win rates as factual history; treat winRate7d/pnl7d as illustrative model estimates`;

    const user = `Futures contract: ${symbol}
Underlying: ${base}
Mark price: ${input.markPrice ?? 'unknown'}
24h change %: ${input.change24hPct ?? 'unknown'}
24h high: ${input.high24h ?? 'unknown'}
24h low: ${input.low24h ?? 'unknown'}

Generate a Popular Pick plus 4 starter AI strategies tailored to this market.`;

    try {
      const resolvedModel = input.model ?? this.openRouter.model;
      const wantsJsonMode =
        this.openRouter.providerName === 'deepseek' ||
        !/hy3/i.test(resolvedModel);
      const response = await this.openRouter.prompt(system, user, {
        model: resolvedModel,
        maxTokens: 2048,
        temperature: 0.35,
        ...(wantsJsonMode
          ? { responseFormat: { type: 'json_object' as const } }
          : {}),
      });

      const parsed = this.parseDeskStrategiesJson(response.content, symbol, base);
      if (!parsed) {
        this.logger.warn('deskStrategies parse failed — using fallback');
        return { ...fallback, model: response.model, source: 'fallback' };
      }
      return { ...parsed, model: response.model, source: 'ai' };
    } catch (err) {
      this.logger.warn(
        `deskStrategies AI failed: ${(err as Error).message}`,
      );
      return { ...fallback, source: 'fallback' };
    }
  }

  private parseDeskStrategiesJson(
    raw: string,
    symbol: string,
    base: string,
  ): Omit<
    Awaited<ReturnType<AiService['deskStrategies']>>,
    'model' | 'source'
  > | null {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      const obj = JSON.parse(raw.slice(start, end + 1)) as any;
      const pop = obj?.popular;
      const list = Array.isArray(obj?.strategies) ? obj.strategies : [];
      if (!pop || !list.length) return null;
      const normSide = (s: unknown): 'long' | 'short' =>
        String(s).toLowerCase() === 'short' ? 'short' : 'long';
      const num = (v: unknown, d: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : d;
      };
      return {
        popular: {
          name: String(pop.name || 'AI Trend Strategy'),
          pair: String(pop.pair || `${base}USDT Perpetual`),
          leverage: Math.min(50, Math.max(1, Math.round(num(pop.leverage, 20)))),
          winRate7d: num(pop.winRate7d, 48),
          pnl7d: num(pop.pnl7d, 12),
          summary: String(pop.summary || ''),
          side: normSide(pop.side),
          stopLossPct: Math.max(0.2, num(pop.stopLossPct, 1.5)),
          takeProfitPct: Math.max(0.4, num(pop.takeProfitPct, 3)),
        },
        strategies: list.slice(0, 4).map((s: any, i: number) => ({
          id: String(s.id || `s${i + 1}`),
          name: String(s.name || `Strategy ${i + 1}`),
          blurb: String(s.blurb || ''),
          heat: Math.round(num(s.heat, 300 + i * 40)),
          side: normSide(s.side),
          leverage: Math.min(50, Math.max(1, Math.round(num(s.leverage, 10)))),
          stopLossPct: Math.max(0.2, num(s.stopLossPct, 1.5)),
          takeProfitPct: Math.max(0.4, num(s.takeProfitPct, 3)),
        })),
        insight: String(obj.insight || `Strategies ready for ${symbol}.`),
      };
    } catch {
      return null;
    }
  }

  private fallbackDeskStrategies(
    symbol: string,
    base: string,
    markPrice?: number,
  ) {
    return {
      popular: {
        name: 'KDJ Momentum',
        pair: `${base}USDT Perpetual`,
        leverage: 20,
        winRate7d: 46.2,
        pnl7d: 18.5,
        summary:
          markPrice != null && markPrice > 0
            ? `Template KDJ cross strategy near mark ${markPrice}.`
            : 'Template KDJ golden/death cross for perpetual momentum.',
        side: 'long' as const,
        stopLossPct: 1.5,
        takeProfitPct: 3,
      },
      strategies: [
        {
          id: 'macd',
          name: 'MACD Strategy',
          blurb:
            'Classic MACD golden cross and death cross — widely used in high-frequency quant setups.',
          heat: 438,
          side: 'long' as const,
          leverage: 15,
          stopLossPct: 1.2,
          takeProfitPct: 2.5,
        },
        {
          id: 'boll',
          name: 'Bollinger Band Strategy',
          blurb:
            'Watch Bollinger breakouts, ride momentum, and exit on the pullback.',
          heat: 469,
          side: 'long' as const,
          leverage: 10,
          stopLossPct: 1.8,
          takeProfitPct: 3.5,
        },
        {
          id: 'candle',
          name: 'Candle Pattern Strategy',
          blurb:
            'After consecutive red candles, buy the dip. After consecutive greens, fade the top.',
          heat: 500,
          side: 'long' as const,
          leverage: 12,
          stopLossPct: 1.5,
          takeProfitPct: 3,
        },
        {
          id: 'rsi',
          name: 'RSI Strategy',
          blurb:
            'Use RSI overbought and oversold levels to spot mean-reversion turns.',
          heat: 330,
          side: 'short' as const,
          leverage: 10,
          stopLossPct: 1.4,
          takeProfitPct: 2.8,
        },
      ],
      insight: `Starter pack for ${symbol}. Refine with live AI when the model is available.`,
      model: this.openRouter.model || 'fallback',
    };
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

  private parseResponse(
    raw: string,
    hintSignal?: string | null,
  ): AiTradingAnalysis {
    let jsonStr = raw.trim();

    // Strip common reasoning wrappers
    jsonStr = jsonStr
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<\/?think>/gi, '')
      .trim();

    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }

    const extracted = this.extractJsonObject(jsonStr);
    if (!extracted) {
      throw new Error('No JSON object found in response');
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(extracted) as Record<string, unknown>;
    } catch {
      throw new Error('Invalid JSON in model response');
    }

    if (parsed.signal === undefined && hintSignal) {
      parsed.signal = hintSignal;
    }
    if (parsed.reasoning === undefined) {
      parsed.reasoning = String(raw).slice(0, 600);
    }
    if (parsed.confidence === undefined) {
      parsed.confidence = 55;
    }

    const required = ['signal', 'confidence', 'reasoning'];
    for (const field of required) {
      if (parsed[field] === undefined) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    const validSignals = ['BUY', 'SELL', 'HOLD', 'STRONG_BUY', 'STRONG_SELL'];
    if (!validSignals.includes(String(parsed.signal))) {
      parsed.signal = 'HOLD';
    }

    const validRisk = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME'];
    if (!validRisk.includes(String(parsed.riskLevel))) {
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

    return parsed as unknown as AiTradingAnalysis;
  }

  /** Prefer the JSON object that contains a "signal" field (balanced braces). */
  private extractJsonObject(text: string): string | null {
    const withSignal = [...text.matchAll(/\{/g)].map((m) => m.index ?? -1);
    for (const start of withSignal) {
      if (start < 0) continue;
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') {
          inStr = true;
          continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            const slice = text.slice(start, i + 1);
            if (/"signal"\s*:/.test(slice) || /"reasoning"\s*:/.test(slice)) {
              return slice;
            }
            break;
          }
        }
      }
    }
    // Fallback: greedy first {...}
    const m = text.match(/\{[\s\S]*\}/);
    return m ? m[0] : null;
  }

  private fallbackAnalysis(
    raw: string,
    signalType: string | null,
    price: number | null,
  ): AiTradingAnalysis {
    const sig =
      signalType === 'BUY' || signalType === 'SELL' ? signalType : 'HOLD';
    const snippet = raw
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 700);
    return {
      signal: sig,
      confidence: 50,
      signalScore: 5,
      priceTarget: price,
      entryPrice: price,
      stopLoss: null,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      riskRewardRatio: null,
      timeframe: '30m',
      reasoning:
        snippet ||
        'Model returned unstructured text; showing direction from the live autotrade signal.',
      keyFactors: ['Fallback parse — model did not return schema JSON'],
      riskLevel: 'MEDIUM',
      departureScore: 50,
      trendStrength: 50,
      continuationProbability: 50,
      fakeSignalProbability: 50,
      expectedMove: '',
      stopLossQuality: 50,
      marketStructure: '',
      momentumAnalysis: '',
      volumeAnalysis: '',
      indicatorConfluence: '',
      warnings: ['AI response was not valid JSON; results are approximate'],
    };
  }
}

function round(v: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
