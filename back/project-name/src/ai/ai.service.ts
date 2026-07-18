import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OpenRouterService } from './openrouter.service';
import { QuantService } from '../quant/quant.service';
import { AiAnalysis } from './ai-analysis.entity';
import type { QuantSnapshot } from '../quant/dto/quant-analysis.dto';
import type { AiTradingAnalysis } from './dto/ai.dto';

const SYSTEM_PROMPT = `You are a professional cryptocurrency quantitative analyst AI. You analyze market data provided as structured JSON and produce precise trading assessments.

You MUST respond with a valid JSON object matching this exact schema:
{
  "signal": "BUY" | "SELL" | "HOLD" | "STRONG_BUY" | "STRONG_SELL",
  "confidence": <0-100>,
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
  "expectedMove": "<e.g. 1.8 ATR>",
  "stopLossQuality": <0-100>,
  "marketStructure": "<description>",
  "momentumAnalysis": "<description>",
  "volumeAnalysis": "<description>",
  "indicatorConfluence": "<description>",
  "warnings": ["<warning1>", ...]
}

ANALYSIS GUIDELINES:
- Evaluate ALL indicators holistically — Heikin-Ashi, Ichimoku, RSI, MACD, ATR, Volume, EMA, Market Structure, S/R
- Cross-reference multiple timeframes (M5, M15, H1, H4)
- Weight market structure (HH/HL/LH/LL, BOS, CHOCH) heavily
- Check for divergences between price and indicators
- Assess volume confirmation for moves
- Consider the trading session (Asian/London/NY) for volatility expectations
- Flag potential fake signals or traps
- Be conservative — prefer HOLD over uncertain entries
- Calculate expected move in ATR units based on momentum and volatility
- Rate stop loss quality based on ATR and S/R proximity`;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly openRouter: OpenRouterService,
    private readonly quantService: QuantService,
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
  ): Promise<AiAnalysis> {
    this.logger.log(`Starting AI analysis for ${symbol} @ ${resolution}m`);

    // 1. Build quant snapshot
    const snapshot = await this.quantService.buildSnapshot(symbol, resolution);

    // 2. Format the prompt
    const userPrompt = this.formatPrompt(snapshot, symbol, resolution);

    // 3. Call OpenRouter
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

    // 4. Parse the response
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

    // 5. Persist to DB
    const entity = this.analysisRepo.create({
      symbol,
      resolution,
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
      `AI analysis saved #${saved.id} | signal=${analysis?.signal ?? 'PARSE_FAIL'} | confidence=${analysis?.confidence ?? 0} | tokens=${response.usage.totalTokens}`,
    );

    return saved;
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
    // Build context from current snapshot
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

  /**
   * Get the latest AI analysis from DB.
   */
  async getLatest(symbol = 'btc_usdt', resolution = '5'): Promise<AiAnalysis | null> {
    return this.analysisRepo.findOne({
      where: { symbol, resolution, parsed: true },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Get AI analysis history.
   */
  async getHistory(symbol = 'btc_usdt', resolution = '5', limit = 20): Promise<AiAnalysis[]> {
    return this.analysisRepo.find({
      where: { symbol, resolution },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  /**
   * Cron: auto-analyze every 5 minutes.
   */
  @Cron('30 */5 * * * *') // offset 30s from quant cron to let it finish first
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

  private formatPrompt(snapshot: QuantSnapshot, symbol: string, resolution: string): string {
    const compact = this.buildCompactSnapshot(snapshot);
    return `Analyze this ${symbol} market data on ${resolution}m timeframe and provide a trading assessment.

MARKET DATA:
${JSON.stringify(compact, null, 2)}

Provide your analysis as a JSON object following the specified schema. Focus on actionable insights.`;
  }

  /**
   * Build a compact version of the snapshot for the prompt (reduce token usage).
   * We send all indicators + last 10 candles instead of all 50.
   */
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

  /**
   * Parse the AI JSON response into AiTradingAnalysis.
   */
  private parseResponse(raw: string): AiTradingAnalysis {
    // Try to extract JSON from the response (AI might wrap it in markdown)
    let jsonStr = raw.trim();

    // Strip markdown code fences
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }

    // Try to find JSON object
    const objMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (!objMatch) {
      throw new Error('No JSON object found in response');
    }

    const parsed = JSON.parse(objMatch[0]);

    // Validate required fields
    const required = ['signal', 'confidence', 'reasoning'];
    for (const field of required) {
      if (parsed[field] === undefined) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    // Normalize signal
    const validSignals = ['BUY', 'SELL', 'HOLD', 'STRONG_BUY', 'STRONG_SELL'];
    if (!validSignals.includes(parsed.signal)) {
      parsed.signal = 'HOLD';
    }

    // Normalize risk level
    const validRisk = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME'];
    if (!validRisk.includes(parsed.riskLevel)) {
      parsed.riskLevel = 'MEDIUM';
    }

    // Ensure numeric fields
    const numericFields = [
      'confidence', 'departureScore', 'trendStrength',
      'continuationProbability', 'fakeSignalProbability',
      'stopLossQuality',
    ];
    for (const field of numericFields) {
      if (typeof parsed[field] === 'number') {
        parsed[field] = Math.max(0, Math.min(100, Math.round(parsed[field])));
      } else {
        parsed[field] = 50; // default
      }
    }

    // Ensure arrays
    if (!Array.isArray(parsed.keyFactors)) parsed.keyFactors = [];
    if (!Array.isArray(parsed.warnings)) parsed.warnings = [];

    return parsed as AiTradingAnalysis;
  }
}

function round(v: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}
