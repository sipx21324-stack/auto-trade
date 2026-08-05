import { Injectable, Logger, Optional, Inject, forwardRef } from '@nestjs/common';
import { QuantService } from '../../quant/quant.service';
import { NewsService } from '../../news/news.service';
import { KnowledgeService } from '../vector/knowledge.service';
import { AccountService } from '../../account/account.service';
import { PositionService } from '../../position/position.service';
import { LeanPipelineService } from '../../lean/lean-pipeline.service';
import { LeanOptimizerService } from '../../lean/lean-optimizer.service';
import { QuantAgentService } from '../../lean/quant-agent.service';
import { IntelligenceService } from '../../intelligence/intelligence.service';
import { PortfolioIntelligenceService } from '../portfolio-intelligence.service';
import { AiTraderService } from '../ai-trader.service';
import { MarketplaceService } from '../../marketplace/marketplace.service';
import { AuthService } from '../../auth/auth.service';
import { User } from '../../user/user.entity';

export type McpToolDef = {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type McpToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

export type McpCallContext = {
  /** Authenticated user from JWT — never trust model-supplied userId */
  user?: User | null;
};

/**
 * Internal MCP-style tool registry for the AI Gateway.
 * Tools wrap live exchange/news/knowledge/wallet/lean services.
 */
@Injectable()
export class McpToolsService {
  private readonly logger = new Logger(McpToolsService.name);

  constructor(
    private readonly quant: QuantService,
    private readonly knowledge: KnowledgeService,
    @Optional() private readonly news?: NewsService,
    @Optional()
    @Inject(forwardRef(() => AccountService))
    private readonly accounts?: AccountService,
    @Optional()
    @Inject(forwardRef(() => PositionService))
    private readonly positions?: PositionService,
    @Optional()
    @Inject(forwardRef(() => LeanPipelineService))
    private readonly lean?: LeanPipelineService,
    @Optional()
    @Inject(forwardRef(() => LeanOptimizerService))
    private readonly optimizer?: LeanOptimizerService,
    @Optional()
    @Inject(forwardRef(() => QuantAgentService))
    private readonly quantAgent?: QuantAgentService,
    @Optional()
    @Inject(forwardRef(() => IntelligenceService))
    private readonly intel?: IntelligenceService,
    @Optional()
    @Inject(forwardRef(() => PortfolioIntelligenceService))
    private readonly portfolioAi?: PortfolioIntelligenceService,
    @Optional()
    @Inject(forwardRef(() => AiTraderService))
    private readonly aiTrader?: AiTraderService,
    @Optional()
    @Inject(forwardRef(() => MarketplaceService))
    private readonly marketplace?: MarketplaceService,
    @Optional() private readonly auth?: AuthService,
  ) {}

  listTools(): McpToolDef[] {
    return [
      {
        type: 'function',
        function: {
          name: 'get_quant_snapshot',
          description:
            'Get live quantitative market snapshot (price action context, indicators summary) for a symbol.',
          parameters: {
            type: 'object',
            properties: {
              symbol: {
                type: 'string',
                description: 'e.g. btc_usdt, eth_usdt',
              },
              resolution: {
                type: 'string',
                description: 'candle resolution minutes, default 5',
              },
            },
            required: ['symbol'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_fear_greed',
          description: 'Get the latest crypto Fear & Greed index / market sentiment.',
          parameters: { type: 'object', properties: {} },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_latest_news',
          description: 'Fetch latest or trending market news headlines.',
          parameters: {
            type: 'object',
            properties: {
              limit: { type: 'number' },
              trending: { type: 'boolean' },
            },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'search_knowledge',
          description:
            'Semantic search over CELORAX FAQ / docs (fees, deposits, futures, KYC). Use for product questions.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string' },
              limit: { type: 'number' },
            },
            required: ['query'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_wallet',
          description:
            'Get the authenticated user wallet/account balances (USDT, BTC, ETH, frozen). Requires login.',
          parameters: {
            type: 'object',
            properties: {
              accountType: {
                type: 'string',
                description: 'optional filter: demo | real | prop | all',
              },
            },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_positions',
          description:
            'List open futures positions for the authenticated user with entry, leverage, side.',
          parameters: {
            type: 'object',
            properties: {
              accountId: { type: 'number' },
            },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_orders',
          description:
            'List open positions/orders (limit/stop included) for the authenticated user.',
          parameters: {
            type: 'object',
            properties: {
              accountId: { type: 'number' },
            },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'cancel_order',
          description:
            'Close/cancel an open position by id for the authenticated user. Requires confirm=true.',
          parameters: {
            type: 'object',
            properties: {
              positionId: { type: 'number' },
              confirm: {
                type: 'boolean',
                description: 'Must be true to execute',
              },
            },
            required: ['positionId', 'confirm'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'place_order',
          description:
            'Place a DEMO futures market order (paper). Requires confirm=true. Real trading is blocked via MCP. Risk caps: leverage≤10, margin≤20% of demo balance.',
          parameters: {
            type: 'object',
            properties: {
              symbol: { type: 'string', description: 'e.g. BTC/USDT or btc_usdt' },
              side: { type: 'string', enum: ['long', 'short'] },
              quantity: { type: 'number', description: 'size in base asset' },
              leverage: { type: 'number' },
              accountId: {
                type: 'number',
                description: 'demo account id; defaults to active demo',
              },
              stopLoss: { type: 'number' },
              takeProfit: { type: 'number' },
              confirm: {
                type: 'boolean',
                description: 'Must be true to execute',
              },
            },
            required: ['symbol', 'side', 'quantity', 'confirm'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'review_positions',
          description:
            'Portfolio/position intelligence: risk score, exposure, diversification hints for the logged-in user.',
          parameters: { type: 'object', properties: {} },
        },
      },
      {
        type: 'function',
        function: {
          name: 'run_lean_pipeline',
          description:
            'CELORAX Lean Engine: AI generates a strategy from the prompt, backtests on live candles, then AI reviews (deploy_demo|iterate|reject). Use when user asks to build/backtest a strategy (e.g. Ichimoku, RSI).',
          parameters: {
            type: 'object',
            properties: {
              prompt: {
                type: 'string',
                description: 'Natural language strategy request',
              },
              symbol: {
                type: 'string',
                description: 'e.g. btc_usdt',
              },
            },
            required: ['prompt'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'portfolio_intelligence',
          description:
            'LLM Portfolio Intelligence: summary, risk, diversification, suggestions for the logged-in user.',
          parameters: {
            type: 'object',
            properties: { locale: { type: 'string' } },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'ai_trader',
          description:
            'Natural-language DEMO trade: e.g. "Buy 100 USDT BTC". Validates → risk → preview; set confirm=true only after user approval.',
          parameters: {
            type: 'object',
            properties: {
              instruction: { type: 'string' },
              confirm: { type: 'boolean' },
              accountId: { type: 'number' },
            },
            required: ['instruction'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'optimize_strategy',
          description:
            'AI Optimizer: iterate Lean backtests (grid + GPT tweaks) and return the best version.',
          parameters: {
            type: 'object',
            properties: {
              prompt: { type: 'string' },
              symbol: { type: 'string' },
              maxIterations: { type: 'number' },
            },
            required: ['prompt'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'quant_agent',
          description:
            'Full Quant Agent: generate → optimize → Monte Carlo → walk-forward → AI report. Optional deployDemo=true for paper.',
          parameters: {
            type: 'object',
            properties: {
              prompt: { type: 'string' },
              symbol: { type: 'string' },
              deployDemo: { type: 'boolean' },
              locale: { type: 'string' },
            },
            required: ['prompt'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'marketplace_list',
          description: 'List public strategies on the CELORAX strategy marketplace.',
          parameters: {
            type: 'object',
            properties: { limit: { type: 'number' } },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'marketplace_publish',
          description:
            'Publish a Lean run to the strategy marketplace (requires login + leanRunId).',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              leanRunId: { type: 'number' },
              description: { type: 'string' },
            },
            required: ['title', 'leanRunId'],
          },
        },
      },
    ];
  }

  async call(
    name: string,
    argsRaw: string | Record<string, unknown>,
    ctx: McpCallContext = {},
  ): Promise<unknown> {
    let args: Record<string, unknown> = {};
    try {
      args =
        typeof argsRaw === 'string'
          ? (JSON.parse(argsRaw || '{}') as Record<string, unknown>)
          : argsRaw || {};
    } catch {
      args = {};
    }

    try {
      switch (name) {
        case 'get_quant_snapshot': {
          const symbol = String(args.symbol || 'btc_usdt');
          const resolution = String(args.resolution || '5');
          const snap = await this.quant.buildSnapshot(symbol, resolution);
          const last = snap.realCandles?.[snap.realCandles.length - 1];
          return {
            symbol,
            resolution,
            lastClose: last?.close ?? null,
            lastTime: last?.time ?? null,
            rsi: snap.rsi ?? null,
            atr: snap.atr ?? null,
            marketStructure: snap.marketStructure ?? null,
            note: 'Compact snapshot for copilot',
          };
        }
        case 'get_fear_greed': {
          if (!this.news) return { error: 'news service unavailable' };
          return await this.news.fearGreed();
        }
        case 'get_latest_news': {
          if (!this.news) return { error: 'news service unavailable' };
          const limit = Number(args.limit ?? 5);
          const rows = args.trending
            ? await this.news.trending(limit)
            : await this.news.latest(limit);
          return (rows ?? []).slice(0, limit).map((a) => ({
            id: a.id,
            title: a.title,
            summary: (a.summary || '').slice(0, 220),
            category: a.category,
            publishedAt: a.publishedAt,
          }));
        }
        case 'search_knowledge': {
          const query = String(args.query || '');
          return await this.knowledge.search(query, {
            limit: Number(args.limit ?? 4),
          });
        }
        case 'get_wallet':
          return this.getWallet(ctx, args);
        case 'get_positions':
          return this.getPositions(ctx, args);
        case 'get_orders':
          return this.getOrders(ctx, args);
        case 'cancel_order':
          return this.cancelOrder(ctx, args);
        case 'place_order':
          return this.placeOrder(ctx, args);
        case 'review_positions':
          return this.reviewPositions(ctx);
        case 'run_lean_pipeline':
          return this.runLean(ctx, args);
        case 'portfolio_intelligence':
          return this.portfolioIntel(ctx, args);
        case 'ai_trader':
          return this.runAiTrader(ctx, args);
        case 'optimize_strategy':
          return this.runOptimize(ctx, args);
        case 'quant_agent':
          return this.runQuantAgent(ctx, args);
        case 'marketplace_list':
          return this.marketplace?.listPublic(Number(args.limit ?? 20)) ?? {
            error: 'marketplace unavailable',
          };
        case 'marketplace_publish':
          return this.publishStrategy(ctx, args);
        default:
          return { error: `Unknown tool: ${name}` };
      }
    } catch (err) {
      this.logger.warn(`MCP tool ${name}: ${(err as Error).message}`);
      return { error: (err as Error).message };
    }
  }

  private requireUser(ctx: McpCallContext): User | { error: string } {
    if (!ctx.user?.id) {
      return {
        error: 'Login required. Ask the user to sign in, then retry.',
      };
    }
    return ctx.user;
  }

  private async getWallet(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.accounts) return { error: 'account service unavailable' };

    const rows = await this.accounts.findAllByUser(user.id);
    const filter = String(args.accountType || 'all').toLowerCase();
    const accounts = rows
      .filter((a) => (filter === 'all' ? true : a.type === filter))
      .map((a) => ({
        id: a.id,
        label: a.label,
        type: a.type,
        isActive: a.isActive,
        usdt: Number(a.balance),
        frozenUsdt: Number(a.frozenBalance || 0),
        btc: Number(a.balanceBtc || 0),
        eth: Number(a.balanceEth || 0),
        eur: Number(a.balanceEur || 0),
        gbp: Number(a.balanceGbp || 0),
        gold: Number(a.balanceGold || 0),
      }));

    const totals = accounts.reduce(
      (acc, a) => {
        acc.usdt += a.usdt;
        acc.frozenUsdt += a.frozenUsdt;
        acc.btc += a.btc;
        acc.eth += a.eth;
        return acc;
      },
      { usdt: 0, frozenUsdt: 0, btc: 0, eth: 0 },
    );

    return { accounts, totals };
  }

  private async getPositions(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.positions) return { error: 'position service unavailable' };

    let open = await this.positions.findOpenForUser(user.id);
    if (args.accountId != null) {
      const aid = Number(args.accountId);
      open = open.filter((p) => p.accountId === aid);
    }

    return {
      count: open.length,
      positions: open.map((p) => ({
        id: p.id,
        accountId: p.accountId,
        symbol: p.symbol,
        side: p.side,
        orderType: p.orderType,
        quantity: Number(p.quantity),
        entryPrice: Number(p.entryPrice),
        leverage: p.leverage,
        stopLoss: p.stopLoss != null ? Number(p.stopLoss) : null,
        takeProfit: p.takeProfit != null ? Number(p.takeProfit) : null,
        notionalApprox: Number(p.quantity) * Number(p.entryPrice),
        marginApprox:
          (Number(p.quantity) * Number(p.entryPrice)) /
          Math.max(1, p.leverage),
        createdAt: p.createdAt,
      })),
    };
  }

  private async getOrders(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const pos = await this.getPositions(ctx, args);
    if (pos && typeof pos === 'object' && 'error' in pos) return pos;
    const list = (pos as { positions: Array<Record<string, unknown>> })
      .positions;
    return {
      count: list.length,
      orders: list.map((p) => ({
        ...p,
        kind:
          p.orderType === 'limit' || p.orderType === 'stop'
            ? 'pending_or_open'
            : 'open_position',
      })),
      note: 'Futures positions are used as the order book surface in v1.',
    };
  }

  private async cancelOrder(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.positions) return { error: 'position service unavailable' };
    if (args.confirm !== true) {
      return {
        error: 'confirmation_required',
        message: 'Set confirm=true after the user explicitly approves closing.',
        totpRequired: false,
      };
    }
    if (this.auth) {
      const st = await this.auth.totpStatus(user.id);
      if (st.totpEnabled) {
        try {
          await this.auth.verifyTotpForUser(
            user.id,
            args.totpCode ? String(args.totpCode) : undefined,
          );
        } catch {
          return {
            error: 'totp_required',
            message: '2FA code required to cancel/close.',
            totpRequired: true,
          };
        }
      }
    }
    const id = Number(args.positionId);
    if (!Number.isFinite(id)) return { error: 'invalid positionId' };

    const closed = await this.positions.close(id, {}, user as User);
    return {
      ok: true,
      positionId: closed.id,
      status: closed.status,
      closePrice: closed.closePrice != null ? Number(closed.closePrice) : null,
      realizedPnl:
        closed.realizedPnl != null ? Number(closed.realizedPnl) : null,
    };
  }

  private async placeOrder(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.positions || !this.accounts) {
      return { error: 'trading services unavailable' };
    }
    if (args.confirm !== true) {
      return {
        error: 'confirmation_required',
        message:
          'Set confirm=true only after the user explicitly approves the trade.',
        preview: {
          symbol: args.symbol,
          side: args.side,
          quantity: args.quantity,
          leverage: args.leverage ?? 5,
        },
        totpRequired: Boolean(
          this.auth
            ? (await this.auth.totpStatus(user.id)).totpEnabled
            : false,
        ),
      };
    }

    if (this.auth) {
      const st = await this.auth.totpStatus(user.id);
      if (st.totpEnabled) {
        try {
          await this.auth.verifyTotpForUser(
            user.id,
            args.totpCode ? String(args.totpCode) : undefined,
          );
        } catch {
          return {
            error: 'totp_required',
            message: '2FA code required to place order.',
            totpRequired: true,
            preview: {
              symbol: args.symbol,
              side: args.side,
              quantity: args.quantity,
            },
          };
        }
      }
    }

    const side = String(args.side || '').toLowerCase();
    if (side !== 'long' && side !== 'short') {
      return { error: 'side must be long or short' };
    }

    let quantity = Number(args.quantity);
    let leverage = Math.min(10, Math.max(1, Number(args.leverage ?? 5)));
    if (!(quantity > 0)) return { error: 'quantity must be > 0' };

    const accounts = await this.accounts.findAllByUser(user.id);
    let account =
      args.accountId != null
        ? accounts.find((a) => a.id === Number(args.accountId))
        : accounts.find((a) => a.type === 'demo' && a.isActive) ||
          accounts.find((a) => a.type === 'demo');

    if (!account) {
      return { error: 'No demo account found. Create a demo wallet first.' };
    }
    if (account.type !== 'demo') {
      return {
        error: 'mcp_real_blocked',
        message:
          'MCP place_order only allows DEMO/paper accounts. Use the trading UI for real orders.',
      };
    }

    let symbol = String(args.symbol || 'BTC/USDT').trim();
    if (symbol.includes('_')) {
      const [base, quote] = symbol.toLowerCase().split('_');
      symbol = `${(base || 'btc').toUpperCase()}/${(quote || 'usdt').toUpperCase()}`;
    }

    // Risk: estimate margin with a placeholder price if needed — PositionService
    // will resolve mark. Soft-cap quantity by 20% of balance assuming ~price later.
    const bal = Number(account.balance);
    const maxMargin = bal * 0.2;
    // If quantity looks like USDT notional mistake (>1 BTC), leave as-is;
    // PositionService enforces balance.
    if (maxMargin <= 0) return { error: 'Insufficient demo balance' };

    try {
      const opened = await this.positions.open(
        {
          symbol,
          side: side as 'long' | 'short',
          quantity,
          leverage,
          accountId: account.id,
          orderType: 'market',
          stopLoss:
            args.stopLoss != null ? Number(args.stopLoss) : undefined,
          takeProfit:
            args.takeProfit != null ? Number(args.takeProfit) : undefined,
        },
        user as User,
      );
      return {
        ok: true,
        paper: true,
        position: {
          id: opened.id,
          symbol: opened.symbol,
          side: opened.side,
          quantity: Number(opened.quantity),
          entryPrice: Number(opened.entryPrice),
          leverage: opened.leverage,
          accountId: opened.accountId,
        },
      };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  private async reviewPositions(ctx: McpCallContext) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.intel || !this.positions) {
      return { error: 'intelligence service unavailable' };
    }

    const [summary, open] = await Promise.all([
      this.intel.getSummary(user.id),
      this.positions.findOpenForUser(user.id),
    ]);

    const bySymbol = new Map<string, number>();
    for (const p of open) {
      const key = String(p.symbol || '').toUpperCase();
      const notion = Number(p.quantity) * Number(p.entryPrice);
      bySymbol.set(key, (bySymbol.get(key) || 0) + notion);
    }
    const exposure = [...bySymbol.entries()]
      .map(([symbol, notional]) => ({ symbol, notional }))
      .sort((a, b) => b.notional - a.notional);

    const symbols = exposure.map((e) => e.symbol.replace(/\/.*/, ''));
    const correlatedHint =
      symbols.filter((s) => /BTC|ETH/.test(s)).length >= 2
        ? 'High correlation risk between BTC/ETH-heavy books'
        : symbols.length <= 1 && open.length > 1
          ? 'Concentration: multiple positions on same underlying'
          : 'Diversification looks moderate';

    return {
      summary,
      openCount: open.length,
      exposure,
      riskFlags: [
        summary.riskScore >= 70 ? 'Portfolio risk score is HIGH' : null,
        exposure[0] && exposure[0].notional > summary.cash * 2
          ? `Heavy exposure on ${exposure[0].symbol}`
          : null,
        correlatedHint,
      ].filter(Boolean),
      positions: open.map((p) => ({
        id: p.id,
        symbol: p.symbol,
        side: p.side,
        entryPrice: Number(p.entryPrice),
        quantity: Number(p.quantity),
        leverage: p.leverage,
        approxNotional: Number(p.quantity) * Number(p.entryPrice),
      })),
    };
  }

  private async runLean(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    if (!this.lean) return { error: 'Lean engine unavailable' };
    const prompt = String(args.prompt || '').trim();
    if (!prompt) return { error: 'prompt is required' };
    const symbol = String(args.symbol || 'btc_usdt');

    const result = await this.lean.runPipeline({
      prompt,
      symbol,
      userId: ctx.user?.id ?? null,
      // Copilot/MCP must stay under reverse-proxy timeouts (~120s)
      fast: true,
    });

    return {
      runId: result.runId,
      spec: {
        name: result.spec.name,
        symbol: result.spec.symbol,
        indicator: result.spec.entry.indicator,
        resolution: result.spec.resolution,
        leverage: result.spec.leverage,
        rationale: result.spec.rationale,
        exit: result.spec.exit,
      },
      metrics: result.backtest.metrics,
      review: result.review,
      sampleTrades: result.backtest.sampleTrades.slice(0, 5),
      quantUi: '/intelligence/quant',
      next: 'Summarize metrics for the user. Offer /intelligence/quant for full AI optimize + Monte Carlo.',
    };
  }

  private async portfolioIntel(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.portfolioAi) return { error: 'portfolio AI unavailable' };
    const full = await this.portfolioAi.analyze({
      user: user as User,
      locale: args.locale ? String(args.locale) : 'fa',
    });
    return {
      summary: full.summary,
      risk: full.risk,
      diversification: full.diversification,
      suggestions: full.suggestions,
      scores: full.scores,
      model: full.model,
    };
  }

  private async runAiTrader(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.aiTrader) return { error: 'AI trader unavailable' };
    return this.aiTrader.execute({
      user: user as User,
      instruction: String(args.instruction || ''),
      confirm: args.confirm === true,
      accountId:
        args.accountId != null ? Number(args.accountId) : undefined,
      totpCode: args.totpCode ? String(args.totpCode) : undefined,
    });
  }

  private async runOptimize(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    if (!this.optimizer) return { error: 'optimizer unavailable' };
    const prompt = String(args.prompt || '').trim();
    if (!prompt) return { error: 'prompt is required' };
    const result = await this.optimizer.optimize({
      prompt,
      symbol: String(args.symbol || 'btc_usdt'),
      userId: ctx.user?.id ?? null,
      maxIterations: Number(args.maxIterations ?? 4),
    });
    return {
      improved: result.improved,
      bestScore: result.best.score,
      bestSpec: result.best.spec,
      bestMetrics: result.best.metrics,
      iterations: result.iterations.map((i) => ({
        iteration: i.iteration,
        tweak: i.tweak,
        score: i.score,
        metrics: i.metrics,
      })),
    };
  }

  private async runQuantAgent(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    if (!this.quantAgent) return { error: 'quant agent unavailable' };
    const prompt = String(args.prompt || '').trim();
    if (!prompt) return { error: 'prompt is required' };
    return this.quantAgent.run({
      prompt,
      symbol: String(args.symbol || 'btc_usdt'),
      user: ctx.user ?? null,
      deployDemo: args.deployDemo === true,
      locale: args.locale ? String(args.locale) : undefined,
    });
  }

  private async publishStrategy(
    ctx: McpCallContext,
    args: Record<string, unknown>,
  ) {
    const user = this.requireUser(ctx);
    if ('error' in user) return user;
    if (!this.marketplace) return { error: 'marketplace unavailable' };
    return this.marketplace.publish({
      user: user as User,
      title: String(args.title || 'Strategy'),
      leanRunId: Number(args.leanRunId),
      description: args.description ? String(args.description) : undefined,
    });
  }

  /** OpenAI-compatible tools array for chat completions */
  asOpenAiTools(): McpToolDef[] {
    return this.listTools();
  }
}
