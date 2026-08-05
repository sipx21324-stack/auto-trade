import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { OpenRouterService } from './openrouter.service';
import { AiCreditsService } from './ai-credits.service';
import { QuantService } from '../quant/quant.service';
import { RedisService } from '../redis/redis.service';
import { NewsService } from '../news/news.service';
import { KnowledgeService } from './vector/knowledge.service';
import { McpToolsService } from './mcp/mcp-tools.service';
import { ModelRouterService } from './model-router.service';
import { detectCopilotTask } from './detect-task';
import { AiAnalysis } from './ai-analysis.entity';
import type { QuantSnapshot } from '../quant/dto/quant-analysis.dto';
import type { AiTradingAnalysis } from './dto/ai.dto';

const SESSION_TTL_SEC = 60 * 60 * 6; // 6h
const SESSION_MAX_TURNS = 16;

export type CopilotCard =
  | {
      type: 'insight';
      id: string;
      symbol: string;
      title: string;
      summary: string;
      price?: number | null;
      changePct?: number | null;
      cta?: { label: string; href: string };
    }
  | {
      type: 'guide';
      id: string;
      title: string;
      summary: string;
      href?: string;
    };

export type CopilotChatResult = {
  sessionId: string;
  reply: string;
  model: string;
  tokens: number;
  suggestions: string[];
  cards: CopilotCard[];
  symbol: string;
  toolsUsed: string[];
  ragHits: number;
  routedTask?: string;
  pendingAction?: {
    type: 'ai_trader' | 'place_order' | 'cancel_order';
    instruction?: string;
    preview: Record<string, unknown>;
    totpRequired?: boolean;
  } | null;
};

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
    private readonly knowledge: KnowledgeService,
    private readonly mcp: McpToolsService,
    private readonly modelRouter: ModelRouterService,
    @Optional() private readonly news?: NewsService,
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
   * Kept for backward compatibility; prefer `copilotChat`.
   */
  async chat(
    message: string,
    symbol = 'btc_usdt',
    resolution = '5',
    model?: string,
    maxTokens?: number,
  ): Promise<{ response: string; model: string; tokens: number }> {
    const out = await this.copilotChat({
      message,
      symbol,
      resolution,
      model,
      maxTokens,
    });
    return {
      response: out.reply,
      model: out.model,
      tokens: out.tokens,
    };
  }

  /** BingX-style copilot: Redis memory + RAG (Qdrant) + MCP tools + cards. */
  async copilotChat(opts: {
    message: string;
    symbol?: string;
    resolution?: string;
    model?: string;
    maxTokens?: number;
    sessionId?: string;
    locale?: string;
    reset?: boolean;
    /** Authenticated user from JWT — enables wallet/position MCP tools */
    user?: import('../user/user.entity').User | null;
  }): Promise<CopilotChatResult> {
    const symbol = (opts.symbol || 'btc_usdt').trim() || 'btc_usdt';
    const resolution = opts.resolution || '5';
    const sessionId =
      opts.sessionId?.trim() ||
      `copilot:${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const sessionKey = `ai:copilot:session:${sessionId}`;

    if (opts.reset) {
      await this.redis.set(sessionKey, '[]', SESSION_TTL_SEC);
    }

    type Turn = { role: 'user' | 'assistant'; content: string };
    let history: Turn[] = [];
    try {
      const raw = await this.redis.get(sessionKey);
      if (raw) history = JSON.parse(raw) as Turn[];
      if (!Array.isArray(history)) history = [];
    } catch {
      history = [];
    }

    const userMsg = opts.message.trim();
    const [snapshot, cards, liveBits, ragBlock] = await Promise.all([
      this.quantService.buildSnapshot(symbol, resolution).catch(() => null),
      this.buildCopilotCards(symbol, resolution, opts.locale),
      this.collectLiveContext(symbol),
      this.knowledge.ragContext(userMsg, opts.locale).catch(() => ''),
    ]);

    const compact = snapshot
      ? this.buildCompactSnapshot(snapshot)
      : { note: 'quant snapshot unavailable' };

    const localeHint =
      opts.locale === 'fa'
        ? 'Reply in Persian (فارسی).'
        : opts.locale === 'en'
          ? 'Reply in English.'
          : 'Reply in the same language the user writes in.';

    const authHint = opts.user?.id
      ? `User is logged in (id=${opts.user.id}). You MAY call wallet/position tools.`
      : `User is NOT logged in. For wallet/positions/orders, tell them to sign in — do not invent balances.`;

    const system = `You are CELORAX AI Copilot — a professional trading assistant for a crypto & TradFi exchange (like BingX AI Bingo).
${localeHint}
${authHint}
Be concise, actionable, and honest about risk. Never invent fills or wallet balances.
MCP tools include: market/news/knowledge, wallet/positions, portfolio_intelligence, ai_trader, run_lean_pipeline, optimize_strategy, quant_agent, marketplace_*.
- Portfolio questions → portfolio_intelligence
- "Buy 100 USDT BTC" → ai_trader (preview first; confirm=true only after user OK; DEMO only)
- Build/backtest strategy → run_lean_pipeline; improve → optimize_strategy; full research → quant_agent
- Share strategies → marketplace_publish / marketplace_list
place_order / cancel_order / ai_trader confirm: only after explicit user approval.
Prefer knowledge-base (incl. news RAG) for fees, deposits, KYC, headlines.
When helpful, end with 1 short follow-up question.`;

    const contextBlock = `LIVE CONTEXT
symbol=${symbol} resolution=${resolution}m
market=${JSON.stringify(compact)}
extras=${JSON.stringify(liveBits)}
${ragBlock ? `\nKNOWLEDGE BASE (RAG)\n${ragBlock}` : ''}`;

    type ChatMsg = {
      role: 'system' | 'user' | 'assistant' | 'tool';
      content: string | null;
      tool_call_id?: string;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    };

    const messages: ChatMsg[] = [
      { role: 'system', content: system },
      { role: 'system', content: contextBlock },
      ...history.slice(-SESSION_MAX_TURNS).map((t) => ({
        role: t.role as 'user' | 'assistant',
        content: t.content,
      })),
      { role: 'user', content: userMsg },
    ];

    const tools = this.mcp.asOpenAiTools();
    const toolsUsed: string[] = [];
    let totalTokens = 0;
    const routedTask = detectCopilotTask(userMsg);
    const routedModel =
      opts.model || this.modelRouter.resolve(routedTask);
    let modelUsed = routedModel;
    let reply = '';
    let pendingAction: CopilotChatResult['pendingAction'] = null;

    // Agent loop: model may request MCP tools up to 4 rounds
    for (let round = 0; round < 4; round++) {
      const response = await this.openRouter.chat(messages, {
        model: routedModel,
        maxTokens: opts.maxTokens ?? 1200,
        temperature: 0.4,
        tools: round < 3 ? tools : undefined,
        toolChoice: round < 3 ? 'auto' : 'none',
      });
      totalTokens += response.usage.totalTokens;
      modelUsed = response.model;

      if (response.toolCalls?.length) {
        messages.push({
          role: 'assistant',
          content: response.content || null,
          tool_calls: response.toolCalls,
        });
        for (const tc of response.toolCalls) {
          toolsUsed.push(tc.function.name);
          const result = await this.mcp.call(
            tc.function.name,
            tc.function.arguments,
            { user: opts.user ?? null },
          );
          const pending = this.extractPendingAction(
            tc.function.name,
            tc.function.arguments,
            result,
          );
          if (pending) pendingAction = pending;
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(result).slice(0, 6000),
          });
        }
        continue;
      }

      reply = (response.content || '').trim();
      break;
    }

    if (!reply) {
      reply =
        opts.locale === 'fa'
          ? 'نتوانستم پاسخ کامل بسازم. لطفاً سوال را دقیق‌تر بپرسید.'
          : 'I could not complete a full answer. Please rephrase your question.';
    }

    history.push({ role: 'user', content: userMsg });
    history.push({ role: 'assistant', content: reply });
    history = history.slice(-SESSION_MAX_TURNS);
    await this.redis.set(
      sessionKey,
      JSON.stringify(history),
      SESSION_TTL_SEC,
    );

    return {
      sessionId,
      reply,
      model: modelUsed,
      tokens: totalTokens,
      suggestions: this.defaultSuggestions(symbol, opts.locale),
      cards,
      symbol,
      toolsUsed: [...new Set(toolsUsed)],
      ragHits: ragBlock ? ragBlock.split('[KB').length - 1 : 0,
      routedTask,
      pendingAction,
    };
  }

  private extractPendingAction(
    toolName: string,
    argsRaw: string,
    result: unknown,
  ): CopilotChatResult['pendingAction'] {
    if (
      toolName !== 'ai_trader' &&
      toolName !== 'place_order' &&
      toolName !== 'cancel_order'
    ) {
      return null;
    }
    const r = (result || {}) as Record<string, unknown>;
    const order = r.order as Record<string, unknown> | undefined;
    const needsConfirm =
      r.error === 'confirmation_required' ||
      order?.status === 'preview' ||
      r.confirmationRequired === true;
    if (!needsConfirm && r.error !== 'totp_required') return null;

    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(argsRaw || '{}') as Record<string, unknown>;
    } catch {
      args = {};
    }

    return {
      type: toolName as 'ai_trader' | 'place_order' | 'cancel_order',
      instruction: String(args.instruction || args.symbol || ''),
      preview: {
        ...(typeof r.preview === 'object' && r.preview
          ? (r.preview as Record<string, unknown>)
          : {}),
        intent: r.intent,
        risk: r.risk,
        validation: r.validation,
        args,
      },
      totpRequired:
        r.error === 'totp_required' || Boolean(r.totpRequired),
    };
  }

  /** Initial panel payload (cards + chips) without spending an LLM turn. */
  async copilotBootstrap(opts?: {
    symbol?: string;
    resolution?: string;
    locale?: string;
    sessionId?: string;
  }): Promise<{
    sessionId: string;
    greeting: string;
    suggestions: string[];
    cards: CopilotCard[];
    symbol: string;
    configured: boolean;
  }> {
    const symbol = opts?.symbol || 'btc_usdt';
    const resolution = opts?.resolution || '5';
    const sessionId =
      opts?.sessionId?.trim() ||
      `copilot:${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const cards = await this.buildCopilotCards(symbol, resolution, opts?.locale);
    const fa = opts?.locale === 'fa';
    return {
      sessionId,
      greeting: fa
        ? 'آخرین داده‌های داغ بازار را آماده کردم — فرصت‌ها اینجاست، نگاهی بینداز.'
        : "I've pulled together the latest hot asset data — opportunities are ready, take a look.",
      suggestions: this.defaultSuggestions(symbol, opts?.locale),
      cards,
      symbol,
      configured: this.openRouter.isConfigured,
    };
  }

  private defaultSuggestions(symbol: string, locale?: string): string[] {
    const base = symbol.replace(/_usdt$/i, '').toUpperCase() || 'BTC';
    if (locale === 'fa') {
      return [
        `تحلیل تکنیکال ${base}`,
        'موجودی ولت من چقدره؟',
        'پوزیشن‌هامو بررسی کن',
        'با ایچیموکو استراتژی بساز و بک‌تست بگیر',
      ];
    }
    return [
      `check ${base} technical setup`,
      'What is my wallet balance?',
      'Review my open positions',
      'Build an Ichimoku strategy and backtest it',
    ];
  }

  private async collectLiveContext(symbol: string): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = { symbol };
    if (!this.news) return out;
    try {
      const [fg, latest] = await Promise.all([
        this.news.fearGreed().catch(() => null),
        this.news.latest(3).catch(() => []),
      ]);
      if (fg) out.fearGreed = fg;
      if (Array.isArray(latest) && latest.length) {
        out.news = latest.slice(0, 3).map((a) => ({
          title: a.title,
          summary: String(a.summary || '').slice(0, 180),
        }));
      }
    } catch {
      /* optional */
    }
    return out;
  }

  private async buildCopilotCards(
    symbol: string,
    resolution: string,
    locale?: string,
  ): Promise<CopilotCard[]> {
    const fa = locale === 'fa';
    const cards: CopilotCard[] = [];
    try {
      const latest = await this.getLatest(symbol, resolution);
      const analysis = latest?.analysis as AiTradingAnalysis | null | undefined;
      if (analysis) {
        const label = symbol.replace(/_/g, '/').toUpperCase();
        let summary =
          analysis.marketStructure ||
          analysis.expectedMove ||
          analysis.reasoning ||
          (fa
            ? 'آخرین ارزیابی کمی هوش مصنوعی.'
            : 'Latest quantitative AI assessment.');
        if (summary.trim().startsWith('{')) {
          summary =
            analysis.marketStructure ||
            analysis.momentumAnalysis ||
            `${analysis.signal} · ${fa ? 'اطمینان' : 'confidence'} ${analysis.confidence}%`;
        }
        cards.push({
          type: 'insight',
          id: `insight-${symbol}`,
          symbol: label,
          title: fa
            ? `${label} · سیگنال AI: ${analysis.signal}`
            : `${label} · AI ${analysis.signal}`,
          summary: String(summary).slice(0, 220),
          price: analysis.entryPrice ?? analysis.priceTarget ?? null,
          changePct: null,
          cta: {
            label: fa ? 'باز کردن معاملات' : 'Open now',
            href: `/futures?symbol=${encodeURIComponent(
              symbol.replace(/_/g, '-').toUpperCase(),
            )}`,
          },
        });
      }
    } catch {
      /* ignore */
    }

    if (this.news) {
      try {
        const trending = await this.news.trending(1);
        const a = Array.isArray(trending) ? trending[0] : null;
        if (a?.title) {
          cards.push({
            type: 'insight',
            id: `news-${a.id ?? '0'}`,
            symbol: fa ? 'خبر' : 'NEWS',
            title: a.title,
            summary: (a.summary || a.title || '').slice(0, 200),
            cta: {
              label: fa ? 'ادامه مطلب' : 'Read',
              href: '/intelligence',
            },
          });
        }
      } catch {
        /* ignore */
      }
    }

    cards.push({
      type: 'guide',
      id: 'guide-deposit',
      title: fa ? 'راهنمای واریز کریپتو' : 'Crypto Deposit Guide',
      summary: fa
        ? 'واریز آن‌چین مثل انتقال بانکی برای دارایی دیجیتال است — از کیف پول خود به آدرس CELORAX روی همان شبکه ارسال کنید.'
        : "An on-chain deposit is like a bank transfer for digital assets — send from your wallet to your CELORAX address on the matching network.",
      href: '/wallet',
    });

    cards.push({
      type: 'guide',
      id: 'guide-quant',
      title: fa ? "آزمایشگاه استراتژی" : "Strategy Lab & backtest",
      summary: fa
        ? "استراتژی بساز، بک‌تست واقعی با Lean بگیر، بهینه‌سازی و Deploy Demo را از Strategy Lab انجام بده."
        : "Build a strategy, run a real Lean backtest, optimize, and deploy to demo from Strategy Lab.",
      href: '/intelligence/quant',
    });

    return cards.slice(0, 4);
  }

  listMcpTools() {
    return this.mcp.listTools();
  }

  callMcpTool(
    name: string,
    args: Record<string, unknown>,
    user?: import('../user/user.entity').User | null,
  ) {
    return this.mcp.call(name, args, { user: user ?? null });
  }

  /**
   * Position AI: narrative review of open book + portfolio risk.
   */
  async reviewPositionsAi(opts: {
    user: import('../user/user.entity').User;
    locale?: string;
  }) {
    const data = await this.mcp.call('review_positions', {}, { user: opts.user });
    if (
      data &&
      typeof data === 'object' &&
      'error' in (data as Record<string, unknown>)
    ) {
      return data;
    }

    if (!this.openRouter.isConfigured) {
      return {
        data,
        reply:
          opts.locale === 'fa'
            ? 'داده‌های پوزیشن آماده است؛ AI برای روایت فعال نیست.'
            : 'Position data ready; AI narrative unavailable (no API key).',
      };
    }

    const localeHint =
      opts.locale === 'fa'
        ? 'Reply in Persian (فارسی).'
        : opts.locale === 'en'
          ? 'Reply in English.'
          : 'Reply in Persian if user is FA locale, else English.';

    const res = await this.openRouter.chat(
      [
        {
          role: 'system',
          content: `You are CELORAX Position AI. ${localeHint}
Given portfolio JSON, write a short review covering: per-trade approx PnL context (entry-based), portfolio risk, correlation, BTC/major exposure, 2-3 concrete suggestions.
Be direct. No markdown tables. Max ~180 words.`,
        },
        {
          role: 'user',
          content: JSON.stringify(data).slice(0, 8000),
        },
      ],
      { maxTokens: 700, temperature: 0.35 },
    );

    return {
      data,
      reply: (res.content || '').trim(),
      model: res.model,
      tokens: res.usage?.totalTokens ?? 0,
    };
  }

  knowledgeStatus() {
    return this.knowledge.status();
  }

  seedKnowledge(force = false) {
    return this.knowledge.ensureSeeded(force);
  }

  upsertKnowledgeDocs(
    docs: Array<{
      title: string;
      body: string;
      locale?: 'fa' | 'en' | 'both';
      tags?: string[];
    }>,
  ) {
    return this.knowledge.upsertDocs(docs);
  }

  searchKnowledge(query: string, limit?: number) {
    return this.knowledge.search(query, { limit });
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
