import { Injectable, Logger } from '@nestjs/common';
import { ModelRouterService } from './model-router.service';
import { PositionService } from '../position/position.service';
import { AccountService } from '../account/account.service';
import { AuthService } from '../auth/auth.service';
import { User } from '../user/user.entity';

export type AiTradeIntent = {
  action: 'buy' | 'sell' | 'close' | 'unknown';
  symbol: string;
  quoteAmountUsdt?: number;
  quantity?: number;
  side: 'long' | 'short';
  leverage: number;
  confidence: number;
  raw: string;
};

export type AiTraderResult = {
  intent: AiTradeIntent;
  validation: { ok: boolean; errors: string[] };
  risk: {
    ok: boolean;
    warnings: string[];
    marginEstimate: number;
    maxMargin: number;
  };
  order?: {
    status: 'preview' | 'filled' | 'blocked';
    positionId?: number;
    detail?: string;
  };
  confirmationRequired: boolean;
  totpRequired?: boolean;
};

@Injectable()
export class AiTraderService {
  private readonly logger = new Logger(AiTraderService.name);

  constructor(
    private readonly router: ModelRouterService,
    private readonly positions: PositionService,
    private readonly accounts: AccountService,
    private readonly auth: AuthService,
  ) {}

  async execute(opts: {
    user: User;
    instruction: string;
    confirm?: boolean;
    accountId?: number;
    totpCode?: string;
  }): Promise<AiTraderResult> {
    const intent = await this.parseIntent(opts.instruction);
    const validation = this.validate(intent);
    const risk = await this.riskCheck(opts.user, intent, opts.accountId);
    const totp = await this.auth.totpStatus(opts.user.id);

    const confirmationRequired = true;
    if (!validation.ok || !risk.ok) {
      return {
        intent,
        validation,
        risk,
        confirmationRequired,
        totpRequired: totp.totpEnabled,
        order: { status: 'blocked', detail: 'Validation or risk failed' },
      };
    }

    if (!opts.confirm) {
      return {
        intent,
        validation,
        risk,
        confirmationRequired: true,
        totpRequired: totp.totpEnabled,
        order: {
          status: 'preview',
          detail: 'Pass confirm=true after the user approves (and TOTP if enabled)',
        },
      };
    }

    if (totp.totpEnabled) {
      try {
        await this.auth.verifyTotpForUser(opts.user.id, opts.totpCode);
      } catch {
        return {
          intent,
          validation,
          risk,
          confirmationRequired: true,
          totpRequired: true,
          order: {
            status: 'blocked',
            detail: 'totp_required',
          },
        };
      }
    }

    const order = await this.place(opts.user, intent, opts.accountId, risk);
    return {
      intent,
      validation,
      risk,
      confirmationRequired: false,
      totpRequired: totp.totpEnabled,
      order,
    };
  }

  private async parseIntent(instruction: string): Promise<AiTradeIntent> {
    const fallback = this.heuristicParse(instruction);
    const parsed = await this.router.json<{
      action?: string;
      symbol?: string;
      quoteAmountUsdt?: number;
      quantity?: number;
      side?: string;
      leverage?: number;
      confidence?: number;
    }>(
      'analysis',
      'Parse trading intent. Return STRICT JSON {"action":"buy"|"sell"|"close"|"unknown","symbol":"BTC/USDT","quoteAmountUsdt":number|null,"quantity":number|null,"side":"long"|"short","leverage":number,"confidence":0-1}',
      instruction,
      { maxTokens: 300, temperature: 0.1 },
    );
    if (!parsed) return fallback;
    return {
      action: (['buy', 'sell', 'close'].includes(String(parsed.action))
        ? parsed.action
        : fallback.action) as AiTradeIntent['action'],
      symbol: this.normSymbol(parsed.symbol || fallback.symbol),
      quoteAmountUsdt:
        parsed.quoteAmountUsdt != null
          ? Number(parsed.quoteAmountUsdt)
          : fallback.quoteAmountUsdt,
      quantity:
        parsed.quantity != null ? Number(parsed.quantity) : fallback.quantity,
      side: parsed.side === 'short' ? 'short' : 'long',
      leverage: Math.min(10, Math.max(1, Number(parsed.leverage ?? fallback.leverage))),
      confidence: Math.min(1, Math.max(0, Number(parsed.confidence ?? 0.6))),
      raw: instruction,
    };
  }

  private heuristicParse(text: string): AiTradeIntent {
    const t = text.toLowerCase();
    const buy = /buy|خرید|long/.test(t);
    const sell = /sell|فروش|short/.test(t);
    const usdt = t.match(/(\d+(?:\.\d+)?)\s*usdt/);
    const btc = /btc|بیت/.test(t);
    const eth = /eth|اتریوم/.test(t);
    return {
      action: buy ? 'buy' : sell ? 'sell' : 'unknown',
      symbol: eth ? 'ETH/USDT' : btc ? 'BTC/USDT' : 'BTC/USDT',
      quoteAmountUsdt: usdt ? Number(usdt[1]) : 100,
      side: sell && !buy ? 'short' : 'long',
      leverage: 5,
      confidence: 0.55,
      raw: text,
    };
  }

  private normSymbol(s: string): string {
    const x = s.trim().toUpperCase().replace('_', '/');
    if (x.includes('/')) return x;
    if (x.endsWith('USDT')) return `${x.replace(/USDT$/, '')}/USDT`;
    return `${x}/USDT`;
  }

  private validate(intent: AiTradeIntent): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    if (intent.action === 'unknown') errors.push('Could not parse trade action');
    if (!intent.symbol) errors.push('Missing symbol');
    if (
      intent.action !== 'close' &&
      !(Number(intent.quoteAmountUsdt) > 0) &&
      !(Number(intent.quantity) > 0)
    ) {
      errors.push('Need quoteAmountUsdt or quantity');
    }
    if (intent.leverage > 10) errors.push('MCP/AI trader leverage capped at 10');
    return { ok: errors.length === 0, errors };
  }

  private async riskCheck(
    user: User,
    intent: AiTradeIntent,
    accountId?: number,
  ) {
    const warnings: string[] = [];
    const accounts = await this.accounts.findAllByUser(user.id);
    const demo =
      (accountId != null
        ? accounts.find((a) => a.id === accountId)
        : null) ||
      accounts.find((a) => a.type === 'demo' && a.isActive) ||
      accounts.find((a) => a.type === 'demo');

    if (!demo) {
      return {
        ok: false,
        warnings: ['No demo account'],
        marginEstimate: 0,
        maxMargin: 0,
      };
    }
    if (demo.type !== 'demo') {
      return {
        ok: false,
        warnings: ['AI Trader is DEMO-only'],
        marginEstimate: 0,
        maxMargin: 0,
      };
    }

    const bal = Number(demo.balance);
    const maxMargin = bal * 0.2;
    let marginEstimate = Number(intent.quoteAmountUsdt || 0);
    if (intent.quantity && intent.quantity > 0) {
      const mark = await this.positions.getMarkPrice(
        intent.symbol.replace('/', '_').toLowerCase(),
      );
      marginEstimate = (intent.quantity * mark) / intent.leverage;
    } else if (intent.quoteAmountUsdt) {
      marginEstimate = intent.quoteAmountUsdt / intent.leverage;
    }

    if (marginEstimate > maxMargin) {
      warnings.push(
        `Margin ${marginEstimate.toFixed(2)} exceeds 20% demo cap ${maxMargin.toFixed(2)}`,
      );
    }
    if (marginEstimate > bal) warnings.push('Insufficient demo balance');

    const open = await this.positions.findOpenForUser(user.id);
    if (open.length >= 15) warnings.push('Too many open positions');

    return {
      ok: warnings.length === 0,
      warnings,
      marginEstimate,
      maxMargin,
      accountId: demo.id,
    };
  }

  private async place(
    user: User,
    intent: AiTradeIntent,
    accountId: number | undefined,
    risk: { accountId?: number; marginEstimate: number },
  ): Promise<AiTraderResult['order']> {
    try {
      const aid = accountId ?? risk.accountId;
      if (!aid) return { status: 'blocked', detail: 'No account' };

      const mark = await this.positions.getMarkPrice(
        intent.symbol.replace('/', '_').toLowerCase(),
      );
      if (!(mark > 0)) return { status: 'blocked', detail: 'No mark price' };

      let quantity = intent.quantity;
      if (!(quantity && quantity > 0) && intent.quoteAmountUsdt) {
        quantity = intent.quoteAmountUsdt / mark;
      }
      if (!(quantity && quantity > 0)) {
        return { status: 'blocked', detail: 'Invalid quantity' };
      }

      if (intent.action === 'close') {
        const open = await this.positions.findOpenForUser(user.id);
        const match = open.find(
          (p) =>
            p.symbol.replace('/', '').toUpperCase() ===
            intent.symbol.replace('/', '').toUpperCase(),
        );
        if (!match) return { status: 'blocked', detail: 'No matching position' };
        const closed = await this.positions.close(match.id, {}, user);
        return {
          status: 'filled',
          positionId: closed.id,
          detail: `Closed #${closed.id}`,
        };
      }

      const side =
        intent.action === 'sell' || intent.side === 'short' ? 'short' : 'long';
      const opened = await this.positions.open(
        {
          symbol: intent.symbol,
          side,
          quantity,
          leverage: intent.leverage,
          accountId: aid,
          orderType: 'market',
        },
        user,
      );
      return {
        status: 'filled',
        positionId: opened.id,
        detail: `DEMO ${side} ${intent.symbol} qty=${quantity}`,
      };
    } catch (err) {
      this.logger.warn(`ai trader place: ${(err as Error).message}`);
      return { status: 'blocked', detail: (err as Error).message };
    }
  }
}
