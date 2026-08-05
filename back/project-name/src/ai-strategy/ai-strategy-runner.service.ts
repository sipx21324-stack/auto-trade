import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { PositionService } from '../position/position.service';
import { AccountService } from '../account/account.service';
import { ToobitService } from '../toobit/toobit.service';
import { User } from '../user/user.entity';
import { AiStrategyInstance } from './entities/ai-strategy-instance.entity';
import { AiStrategyService } from './ai-strategy.service';
import { AiStrategyEventsService } from './ai-strategy-events.service';
import type { PendingPriceWatch } from './ai-strategy.types';

@Injectable()
export class AiStrategyRunnerService {
  private readonly logger = new Logger(AiStrategyRunnerService.name);
  private ticking = false;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(AiStrategyInstance)
    private readonly instances: Repository<AiStrategyInstance>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly strategies: AiStrategyService,
    private readonly events: AiStrategyEventsService,
    private readonly positions: PositionService,
    private readonly accounts: AccountService,
    private readonly toobit: ToobitService,
  ) {}

  private liveEnabled() {
    const v = this.config.get<string>('AI_STRATEGY_LIVE');
    if (v === '0' || v === 'false') return false;
    return true;
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async tick() {
    if (this.ticking) return;
    if (!this.liveEnabled()) return;
    this.ticking = true;
    try {
      await this.events.syncNewsKeywords();
      const active = await this.instances.find({
        where: { status: In(['armed', 'running']) },
        take: 80,
      });
      for (const inst of active) {
        try {
          await this.evaluate(inst);
        } catch (err) {
          this.logger.warn(
            `instance ${inst.id}: ${(err as Error).message}`,
          );
          inst.lastError = (err as Error).message.slice(0, 400);
          if (
            /Insufficient|not tradable|disabled|Forbidden/i.test(
              (err as Error).message,
            )
          ) {
            // keep armed — resume when funded; don't flip to error for balance
          }
          await this.instances.save(inst);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  private async evaluate(inst: AiStrategyInstance) {
    // If already has open position and not addOnRepeat, just wait
    if (inst.positionId && !inst.addOnRepeat) {
      return;
    }

    const mark = await this.safeMark(inst.symbol);
    if (!(mark > 0)) return;

    // Progress pending watch first
    if (inst.pendingWatch) {
      const fired = await this.checkWatch(inst, mark);
      if (fired) return;
    }

    const kind = inst.spec?.kind ?? 'event_reaction';
    if (kind === 'event_reaction' || hasNewsOrVip(inst)) {
      await this.armEventWatch(inst, mark);
      return;
    }

    if (kind === 'price' || hasStandalonePrice(inst)) {
      await this.evalStandalonePrice(inst, mark);
      return;
    }

    if (kind === 'technical' || hasBreakout(inst)) {
      // Technical: open long on armed if breakout condition loosely met via heat
      // For v1: open once when armed and no position (immediate technical deploy)
      if (!inst.positionId && inst.status === 'armed') {
        await this.openSide(inst, 'long', mark, null, 'technical_arm');
      }
    }
  }

  private async armEventWatch(inst: AiStrategyInstance, mark: number) {
    if (inst.pendingWatch) return;

    const kwCond = (inst.spec.open?.conditions ?? []).find(
      (c) => c.type === 'news_keyword' || c.type === 'vip_post',
    );
    const moveCond = (inst.spec.open?.conditions ?? []).find(
      (c) => c.type === 'price_move',
    );
    const keywords = Array.isArray(kwCond?.params?.keywords)
      ? (kwCond!.params.keywords as string[])
      : ['trump', 'fed', 'etf'];
    const windowMinutes = Number(
      moveCond?.params?.windowMinutes ??
        kwCond?.params?.windowMinutes ??
        5,
    );
    const upPct = Number(moveCond?.params?.upPct ?? 0.5);
    const downPct = Number(moveCond?.params?.downPct ?? 0.5);

    const hits = await this.events.eventsForKeywords(
      keywords,
      Math.max(windowMinutes, 30) * 60_000,
      inst.addOnRepeat ? null : inst.lastEventId,
    );
    const hit = hits[0];
    if (!hit) return;

    const ref = hit.refPrice && hit.refPrice > 0 ? hit.refPrice : mark;
    const watch: PendingPriceWatch = {
      eventId: hit.id,
      eventAt: new Date(hit.eventAt).getTime(),
      refPrice: ref,
      windowMs: windowMinutes * 60_000,
      upPct,
      downPct,
      source: hit.source,
      text: hit.text.slice(0, 200),
    };
    inst.pendingWatch = watch;
    inst.lastEventId = hit.id;
    await this.instances.save(inst);
    await this.strategies.log(
      inst,
      'watch_armed',
      null,
      null,
      `event#${hit.id} ref=${ref}`,
      { watch },
      hit.id,
    );
  }

  private async checkWatch(inst: AiStrategyInstance, mark: number) {
    const w = inst.pendingWatch!;
    const age = Date.now() - w.eventAt;
    if (age > w.windowMs) {
      inst.pendingWatch = null;
      await this.instances.save(inst);
      await this.strategies.log(
        inst,
        'watch_expired',
        null,
        null,
        `event#${w.eventId}`,
        { watch: w },
        w.eventId,
      );
      return false;
    }
    const up = ((mark - w.refPrice) / w.refPrice) * 100;
    if (up >= w.upPct && (inst.spec.sideMode === 'both' || inst.spec.sideMode === 'long')) {
      await this.openSide(inst, 'long', mark, w.eventId, 'event_up');
      inst.pendingWatch = null;
      await this.instances.save(inst);
      return true;
    }
    if (
      up <= -w.downPct &&
      (inst.spec.sideMode === 'both' || inst.spec.sideMode === 'short')
    ) {
      await this.openSide(inst, 'short', mark, w.eventId, 'event_down');
      inst.pendingWatch = null;
      await this.instances.save(inst);
      return true;
    }
    return false;
  }

  private async evalStandalonePrice(inst: AiStrategyInstance, mark: number) {
    // Use pendingWatch as rolling window from arm time
    if (!inst.pendingWatch) {
      inst.pendingWatch = {
        eventId: 0,
        eventAt: Date.now(),
        refPrice: mark,
        windowMs:
          Number(
            inst.spec.open.conditions.find((c) => c.type === 'price_move')
              ?.params?.windowMinutes ?? 15,
          ) * 60_000,
        upPct: Number(
          inst.spec.open.conditions.find((c) => c.type === 'price_move')
            ?.params?.upPct ?? 1,
        ),
        downPct: Number(
          inst.spec.open.conditions.find((c) => c.type === 'price_move')
            ?.params?.downPct ?? 1,
        ),
        source: 'price',
        text: 'standalone price window',
      };
      await this.instances.save(inst);
      return;
    }
    await this.checkWatch(inst, mark);
    // reset window after expiry handled in checkWatch — re-arm if still running
    if (!inst.pendingWatch && ['armed', 'running'].includes(inst.status)) {
      const mark2 = await this.safeMark(inst.symbol);
      if (mark2 > 0) {
        inst.pendingWatch = {
          eventId: 0,
          eventAt: Date.now(),
          refPrice: mark2,
          windowMs:
            Number(
              inst.spec.open.conditions.find((c) => c.type === 'price_move')
                ?.params?.windowMinutes ?? 15,
            ) * 60_000,
          upPct: Number(
            inst.spec.open.conditions.find((c) => c.type === 'price_move')
              ?.params?.upPct ?? 1,
          ),
          downPct: Number(
            inst.spec.open.conditions.find((c) => c.type === 'price_move')
              ?.params?.downPct ?? 1,
          ),
          source: 'price',
          text: 'standalone price window',
        };
        await this.instances.save(inst);
      }
    }
  }

  private async openSide(
    inst: AiStrategyInstance,
    side: 'long' | 'short',
    mark: number,
    eventId: number | null,
    reason: string,
  ) {
    if (inst.positionId && !inst.addOnRepeat) return;

    const user = await this.users.findOne({ where: { id: inst.userId } });
    if (!user) {
      inst.status = 'error';
      inst.lastError = 'User missing';
      await this.instances.save(inst);
      return;
    }

    const account = await this.accounts.findOne(inst.accountId, user);
    if (Number(account.balance) + 1e-8 < inst.marginUsdt) {
      inst.lastError = 'Insufficient balance. Deposit or transfer to continue.';
      await this.instances.save(inst);
      await this.strategies.log(
        inst,
        'skip_balance',
        side,
        null,
        inst.lastError,
        { reason },
        eventId,
      );
      return;
    }

    const leverage = Math.min(
      100,
      Math.max(1, Number(inst.spec.leverage ?? 20) || 20),
    );
    const notional = inst.marginUsdt * leverage;
    const quantity = notional / mark;
    if (!(quantity > 0)) return;

    const tpRoi = Number(inst.tpRoiPct ?? inst.spec.close.tpRoiPct ?? 10);
    const slRoi = Number(inst.slRoiPct ?? inst.spec.close.slRoiPct ?? 10);
    // ROI% on margin ≈ price move % / leverage
    const tpMovePct = tpRoi / leverage;
    const slMovePct = slRoi / leverage;
    const dir = side === 'long' ? 1 : -1;
    const takeProfit = mark * (1 + dir * (tpMovePct / 100));
    const stopLoss = mark * (1 - dir * (slMovePct / 100));

    const pos = await this.positions.open(
      {
        symbol: inst.symbol,
        side,
        orderType: 'market',
        accountId: inst.accountId,
        quantity: Number(quantity.toFixed(8)),
        entryPrice: mark,
        leverage,
        stopLoss: Number(stopLoss.toFixed(8)),
        takeProfit: Number(takeProfit.toFixed(8)),
      },
      user,
    );

    inst.positionId = pos.id;
    inst.status = 'running';
    inst.lastTriggeredAt = new Date();
    inst.lastError = null;
    await this.instances.save(inst);
    await this.strategies.log(
      inst,
      'opened',
      side,
      pos.id,
      reason,
      { mark, quantity, leverage, margin: inst.marginUsdt },
      eventId,
    );
    this.logger.log(
      `AI strategy #${inst.id} opened ${side} ${inst.symbol} pos=${pos.id}`,
    );
  }

  private async safeMark(symbol: string) {
    try {
      return await this.toobit.getMarkPrice(symbol);
    } catch {
      return 0;
    }
  }
}

function hasNewsOrVip(inst: AiStrategyInstance) {
  return (inst.spec.open?.conditions ?? []).some(
    (c) => c.type === 'news_keyword' || c.type === 'vip_post',
  );
}

function hasStandalonePrice(inst: AiStrategyInstance) {
  return (inst.spec.open?.conditions ?? []).some(
    (c) => c.type === 'price_move' && c.params?.standalone,
  );
}

function hasBreakout(inst: AiStrategyInstance) {
  return (inst.spec.open?.conditions ?? []).some(
    (c) => c.type === 'breakout_scan',
  );
}
