import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { AccountService } from '../account/account.service';
import { PositionService } from '../position/position.service';
import {
  FundingChallenge,
  FundingChallengeStatus,
} from './funding-challenge.entity';
import {
  FUNDING_AFTER_PASS,
  FUNDING_PLANS,
  getFundingPlan,
  type FundingPlanId,
} from './funding-plans';
import {
  AdminCreateFundingDto,
  AdminUpdateFundingDto,
} from './dto/funding.dto';
import { AdminAlertService } from '../notification/admin-alert.service';

function num(n: number): string {
  return String(Number(n.toFixed(4)));
}

function asNum(v: string | number | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function utcDayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class FundingService {
  private readonly logger = new Logger(FundingService.name);

  constructor(
    @InjectRepository(FundingChallenge)
    private readonly challenges: Repository<FundingChallenge>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly accounts: AccountService,
    private readonly positions: PositionService,
    private readonly adminAlerts: AdminAlertService,
  ) {}

  listPlans() {
    return {
      plans: FUNDING_PLANS,
      afterPass: FUNDING_AFTER_PASS,
    };
  }

  async listMine(user: User) {
    const rows = await this.challenges.find({
      where: { userId: user.id },
      order: { id: 'DESC' },
    });
    // Hide cancelled/reset from users (failed stays). New cancels are hard-deleted.
    const visible = rows.filter((r) => r.status !== 'reset');
    // Repair legacy / failed activations: create missing challenge desks
    const out: FundingChallenge[] = [];
    for (const row of visible) {
      if (
        (row.status === 'challenge' || row.status === 'funded') &&
        !row.accountId
      ) {
        try {
          out.push(await this.activateChallenge(row, user));
        } catch (err) {
          this.logger.warn(
            `ensure challenge account #${row.id}: ${(err as Error).message}`,
          );
          out.push(row);
        }
      } else {
        out.push(row);
      }
    }
    return out;
  }

  async request(user: User, planId: FundingPlanId) {
    const plan = getFundingPlan(planId);
    if (!plan) throw new BadRequestException('Unknown plan');

    const existing = await this.challenges.findOne({
      where: {
        userId: user.id,
        planId,
        status: In(['pending', 'challenge', 'passed', 'funded']),
      },
      order: { id: 'DESC' },
    });
    if (existing) {
      throw new ConflictException(
        'You already have an active challenge for this plan',
      );
    }

    const row = this.challenges.create({
      userId: user.id,
      planId,
      status: 'pending',
      accountId: null,
      feeAccountId: null,
      feePaid: false,
      capital: num(plan.capital),
      entryFee: num(plan.price),
      profitTargetUsdt: num(plan.profitTargetUsdt),
      dailyDdUsdt: num(plan.dailyDdUsdt),
      maxDdUsdt: num(plan.maxDdUsdt),
      minTradingDays: plan.minTradingDays,
      equity: num(plan.capital),
      pnlUsdt: '0',
      pnlPct: '0',
      dailyDdUsedUsdt: '0',
      maxDdUsedUsdt: '0',
      dayStartEquity: num(plan.capital),
      dayStartDate: utcDayKey(),
      tradingDays: 0,
      successfulPayouts: 0,
      profitSplitTraderPct: plan.profitSplitTraderPct,
      adminNote: null,
    });

    const saved = await this.challenges.save(row);
    this.adminAlerts.notifyFundingRequest({
      userName: user.name ?? 'User',
      userEmail: user.email,
      userId: user.id,
      planId: saved.planId,
      capital: saved.capital,
      entryFee: saved.entryFee,
      challengeId: saved.id,
    });
    return saved;
  }

  /** User cancels a pending approval request — hard delete (failed rows stay). */
  async cancelPending(user: User, id: number) {
    const row = await this.challenges.findOne({
      where: { id, userId: user.id },
    });
    if (!row) throw new NotFoundException('Challenge not found');
    if (row.status !== 'pending') {
      throw new BadRequestException('Only pending requests can be cancelled');
    }
    await this.challenges.remove(row);
    return { ok: true, id };
  }

  async adminSummary() {
    const pending = await this.challenges.count({
      where: { status: 'pending' },
    });
    return { pending };
  }

  async adminList(status?: string) {
    const qb = this.challenges
      .createQueryBuilder('c')
      .orderBy('c.updatedAt', 'DESC')
      .addOrderBy('c.id', 'DESC');

    if (status && status !== 'ALL') {
      qb.where('c.status = :status', { status });
    }

    const rows = await qb.getMany();
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users =
      userIds.length === 0
        ? []
        : await this.users
            .createQueryBuilder('u')
            .where('u.id IN (:...ids)', { ids: userIds })
            .getMany();
    const byId = new Map(users.map((u) => [u.id, u]));

    return rows.map((c) => ({
      ...c,
      user: byId.get(c.userId)
        ? {
            id: byId.get(c.userId)!.id,
            name: byId.get(c.userId)!.name,
            email: byId.get(c.userId)!.email,
          }
        : null,
      plan: getFundingPlan(c.planId) ?? null,
    }));
  }

  async adminCreate(dto: AdminCreateFundingDto, admin: User) {
    const plan = getFundingPlan(dto.planId);
    if (!plan) throw new BadRequestException('Unknown plan');

    const user = await this.users.findOne({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');

    const status = (dto.status ?? 'challenge') as FundingChallengeStatus;

    let row = this.challenges.create({
      userId: dto.userId,
      planId: dto.planId,
      status: 'pending',
      accountId: null,
      feeAccountId: null,
      feePaid: false,
      capital: num(plan.capital),
      entryFee: num(plan.price),
      profitTargetUsdt: num(plan.profitTargetUsdt),
      dailyDdUsdt: num(plan.dailyDdUsdt),
      maxDdUsdt: num(plan.maxDdUsdt),
      minTradingDays: plan.minTradingDays,
      equity: num(plan.capital),
      pnlUsdt: '0',
      pnlPct: '0',
      dailyDdUsedUsdt: '0',
      maxDdUsedUsdt: '0',
      dayStartEquity: num(plan.capital),
      dayStartDate: utcDayKey(),
      tradingDays: 0,
      successfulPayouts: 0,
      profitSplitTraderPct: plan.profitSplitTraderPct,
      adminNote: dto.adminNote?.trim() || null,
    });
    row = await this.challenges.save(row);

    if (status === 'challenge' || status === 'funded' || status === 'passed') {
      row = await this.activateChallenge(row, admin, {
        waiveFee: Boolean(dto.waiveFee),
      });
      if (status === 'passed' || status === 'funded') {
        row = await this.markPassed(row);
      }
      if (status === 'funded') {
        row = await this.markFunded(row, admin);
      }
    } else if (status === 'failed') {
      row = await this.failChallenge(row, 'Admin create: marked failed');
    }

    return {
      ...row,
      user: { id: user.id, name: user.name, email: user.email },
      plan,
    };
  }

  /**
   * Mark challenge failed: deactivate desk, force-close open futures,
   * stamp failedAt. Idempotent enough to re-run for cleanup.
   */
  private async failChallenge(
    row: FundingChallenge,
    reason?: string,
  ): Promise<FundingChallenge> {
    row.status = 'failed';
    row.failedAt = row.failedAt ?? new Date();
    if (reason) {
      row.adminNote = [row.adminNote, reason].filter(Boolean).join('\n');
    }

    if (row.accountId != null) {
      try {
        const closed = await this.positions.closeAllOpenForAccount(
          row.accountId,
        );
        if (closed > 0) {
          this.logger.log(
            `Funding fail #${row.id}: closed ${closed} open position(s) on account #${row.accountId}`,
          );
        }
      } catch (err) {
        this.logger.warn(
          `Funding fail #${row.id}: close positions failed: ${(err as Error).message}`,
        );
      }
      try {
        const acc = await this.accounts.findById(row.accountId);
        acc.isActive = false;
        await this.accounts.save(acc);
      } catch (err) {
        this.logger.warn(
          `Funding fail #${row.id}: deactivate account failed: ${(err as Error).message}`,
        );
      }
    }

    return this.challenges.save(row);
  }

  async adminUpdate(id: number, dto: AdminUpdateFundingDto, admin: User) {
    let row = await this.challenges.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Challenge not found');

    const activateOpts = { waiveFee: Boolean(dto.waiveFee) };

    if (dto.status !== undefined && dto.status !== row.status) {
      if (dto.status === 'challenge') {
        row = await this.activateChallenge(row, admin, activateOpts);
      } else if (dto.status === 'passed') {
        if (row.status === 'pending') {
          row = await this.activateChallenge(row, admin, activateOpts);
        }
        row = await this.markPassed(row);
      } else if (dto.status === 'funded') {
        if (row.status === 'pending' || row.status === 'challenge') {
          if (row.status === 'pending') {
            row = await this.activateChallenge(row, admin, activateOpts);
          }
          if (row.status !== 'passed') row = await this.markPassed(row);
        }
        row = await this.markFunded(row, admin);
      } else if (dto.status === 'failed') {
        row = await this.failChallenge(row, 'Admin: marked failed');
      } else if (dto.status === 'reset') {
        row = await this.resetChallenge(row, admin);
      } else if (dto.status === 'pending') {
        row.status = 'pending';
        row = await this.challenges.save(row);
      }
    } else if (
      row.status === 'challenge' &&
      (!row.accountId || !row.feePaid)
    ) {
      // Legacy rows marked challenge before automation: provision on save
      row = await this.activateChallenge(row, admin, activateOpts);
    } else if (dto.waiveFee && !row.feePaid) {
      // Explicit waive without status change
      row = await this.activateChallenge(row, admin, activateOpts);
    }

    // Manual metric overrides still allowed
    if (dto.equity !== undefined) row.equity = num(dto.equity);
    if (dto.pnlUsdt !== undefined) row.pnlUsdt = num(dto.pnlUsdt);
    if (dto.pnlPct !== undefined) row.pnlPct = num(dto.pnlPct);
    if (dto.dailyDdUsedUsdt !== undefined)
      row.dailyDdUsedUsdt = num(dto.dailyDdUsedUsdt);
    if (dto.maxDdUsedUsdt !== undefined)
      row.maxDdUsedUsdt = num(dto.maxDdUsedUsdt);
    if (dto.tradingDays !== undefined) row.tradingDays = dto.tradingDays;
    if (dto.successfulPayouts !== undefined) {
      row.successfulPayouts = dto.successfulPayouts;
      row.profitSplitTraderPct =
        dto.successfulPayouts >= FUNDING_AFTER_PASS.upgradeAfterPayouts
          ? FUNDING_AFTER_PASS.upgradedSplitTraderPct
          : FUNDING_AFTER_PASS.initialSplitTraderPct;
    }
    if (dto.profitSplitTraderPct !== undefined) {
      row.profitSplitTraderPct = dto.profitSplitTraderPct;
    }
    if (dto.adminNote !== undefined) {
      row.adminNote =
        dto.adminNote === null || dto.adminNote === ''
          ? null
          : dto.adminNote.trim();
    }

    const saved = await this.challenges.save(row);
    const user = await this.users.findOne({ where: { id: saved.userId } });
    return {
      ...saved,
      user: user
        ? { id: user.id, name: user.name, email: user.email }
        : null,
      plan: getFundingPlan(saved.planId) ?? null,
    };
  }

  /**
   * Charge entry fee from real USDT wallet + create challenge trading account.
   * Pass `waiveFee: true` (admin only) to skip debit when approving comps.
   */
  async activateChallenge(
    row: FundingChallenge,
    actor: User,
    opts?: { waiveFee?: boolean },
  ): Promise<FundingChallenge> {
    if (row.status === 'challenge' && row.accountId && row.feePaid) {
      return row;
    }

    const fee = asNum(row.entryFee);
    const capital = asNum(row.capital);
    const now = new Date();
    const waiveFee = Boolean(opts?.waiveFee);

    if (!row.feePaid) {
      if (waiveFee) {
        row.feePaid = true;
        row.feeAccountId = null;
        const note = `Entry fee waived by admin #${actor.id} (${fee} USDT)`;
        row.adminNote = [row.adminNote, note].filter(Boolean).join('\n');
      } else {
        const payer = await this.accounts.findPayerRealAccount(row.userId, fee);
        if (!payer) {
          throw new ConflictException(
            `User has no real USDT account with at least ${fee} USDT for entry fee. Enable “Waive entry fee” to approve without balance.`,
          );
        }
        await this.accounts.debitUsdtStrict(payer.id, fee, {
          refTable: 'funding_challenge',
          refId: row.id,
          reason: 'funding_entry_fee',
          meta: { planId: row.planId, challengeId: row.id },
        });
        row.feePaid = true;
        row.feeAccountId = payer.id;
      }
    }

    if (!row.accountId) {
      const plan = getFundingPlan(row.planId);
      const label = `Funding ${plan?.name ?? row.planId} #${row.id}`;
      const account = await this.accounts.createChallengeAccount({
        userId: row.userId,
        label,
        capital,
        requester: actor,
      });
      row.accountId = account.id;
    }

    row.status = 'challenge';
    row.startedAt = row.startedAt ?? now;
    row.equity = num(capital);
    row.dayStartEquity = num(capital);
    row.dayStartDate = utcDayKey(now);
    row.pnlUsdt = '0';
    row.pnlPct = '0';
    row.dailyDdUsedUsdt = '0';
    row.maxDdUsedUsdt = '0';
    row.failedAt = null;

    return this.challenges.save(row);
  }

  async markPassed(row: FundingChallenge): Promise<FundingChallenge> {
    row.status = 'passed';
    row.passedAt = row.passedAt ?? new Date();
    return this.challenges.save(row);
  }

  /** After pass: reset desk balance to plan capital and mark funded. */
  async markFunded(
    row: FundingChallenge,
    actor: User,
  ): Promise<FundingChallenge> {
    const capital = asNum(row.capital);
    if (row.accountId) {
      try {
        const acc = await this.accounts.findById(row.accountId);
        acc.balance = capital;
        acc.isActive = true;
        await this.accounts.save(acc);
        // Ensure this account is the active one
        await this.accounts.update(
          row.accountId,
          { isActive: true },
          actor,
        );
      } catch (err) {
        this.logger.warn(`markFunded account update: ${String(err)}`);
      }
    }
    row.status = 'funded';
    row.fundedAt = row.fundedAt ?? new Date();
    if (!row.passedAt) row.passedAt = row.fundedAt;
    row.equity = num(capital);
    row.pnlUsdt = '0';
    row.pnlPct = '0';
    row.dailyDdUsedUsdt = '0';
    row.maxDdUsedUsdt = '0';
    row.dayStartEquity = num(capital);
    row.dayStartDate = utcDayKey();
    return this.challenges.save(row);
  }

  async resetChallenge(
    row: FundingChallenge,
    actor: User,
  ): Promise<FundingChallenge> {
    const capital = asNum(row.capital);
    row.status = 'reset';
    row.pnlUsdt = '0';
    row.pnlPct = '0';
    row.dailyDdUsedUsdt = '0';
    row.maxDdUsedUsdt = '0';
    row.tradingDays = 0;
    row.equity = num(capital);
    row.dayStartEquity = num(capital);
    row.dayStartDate = utcDayKey();
    row.startedAt = null;
    row.passedAt = null;
    row.fundedAt = null;
    row.failedAt = null;
    if (row.accountId) {
      try {
        const acc = await this.accounts.findById(row.accountId);
        acc.balance = capital;
        await this.accounts.save(acc);
      } catch {
        /* ignore */
      }
    }
    row = await this.challenges.save(row);
    // Re-activate into challenge without re-charging fee
    row.status = 'pending';
    row = await this.challenges.save(row);
    return this.activateChallenge(row, actor);
  }

  /** Equity = free cash + open margins + unrealized PnL */
  async computeAccountEquity(accountId: number): Promise<{
    equity: number;
    balance: number;
    unrealized: number;
    openMargin: number;
  }> {
    const account = await this.accounts.findById(accountId);
    const balance = Number(account.balance);
    const open = await this.positions.findOpenByAccount(accountId);
    let unrealized = 0;
    let openMargin = 0;
    for (const p of open) {
      const entry = Number(p.entryPrice);
      const qty = Number(p.quantity);
      const lev = Number(p.leverage) || 1;
      openMargin += (qty * entry) / lev;
      const mark = await this.positions.getMarkPrice(p.symbol);
      if (mark > 0) {
        unrealized += PositionService.unrealizedPnl(p, mark);
      }
    }
    return {
      equity: balance + openMargin + unrealized,
      balance,
      unrealized,
      openMargin,
    };
  }

  async syncChallengeMetrics(row: FundingChallenge): Promise<FundingChallenge> {
    if (!row.accountId) return row;
    if (row.status !== 'challenge' && row.status !== 'funded') return row;

    const capital = asNum(row.capital);
    const { equity } = await this.computeAccountEquity(row.accountId);
    const today = utcDayKey();

    if (!row.dayStartDate || row.dayStartDate !== today) {
      row.dayStartDate = today;
      row.dayStartEquity = num(equity);
    }

    const dayStart = asNum(row.dayStartEquity ?? equity);
    const pnl = equity - capital;
    const dailyDd = Math.max(0, dayStart - equity);
    const maxDd = Math.max(0, capital - equity);

    // Trading days = distinct UTC days with a closed trade since start
    const since = row.startedAt ?? row.createdAt;
    const closed = await this.positions.findClosedByAccountSince(
      row.accountId,
      since,
    );
    const days = new Set(
      closed.map((p) => new Date(p.updatedAt).toISOString().slice(0, 10)),
    );
    // Also count today if there are open positions (active trading day)
    const open = await this.positions.findOpenByAccount(row.accountId);
    if (open.length > 0) days.add(today);

    row.equity = num(equity);
    row.pnlUsdt = num(pnl);
    row.pnlPct = num(capital > 0 ? (pnl / capital) * 100 : 0);
    row.dailyDdUsedUsdt = num(dailyDd);
    row.maxDdUsedUsdt = num(maxDd);
    row.tradingDays = days.size;

    row = await this.challenges.save(row);

    // Auto fail / pass only while in challenge phase
    if (row.status === 'challenge') {
      const dailyLimit = asNum(row.dailyDdUsdt);
      const maxLimit = asNum(row.maxDdUsdt);
      const target = asNum(row.profitTargetUsdt);

      if (dailyDd + 1e-9 >= dailyLimit || maxDd + 1e-9 >= maxLimit) {
        const reason =
          dailyDd >= dailyLimit
            ? `Auto-fail: daily DD ${dailyDd.toFixed(2)} >= ${dailyLimit}`
            : `Auto-fail: max DD ${maxDd.toFixed(2)} >= ${maxLimit}`;
        return this.failChallenge(row, reason);
      }

      if (pnl + 1e-9 >= target && row.tradingDays >= row.minTradingDays) {
        row = await this.markPassed(row);
        // Auto-promote to funded desk
        const user = await this.users.findOne({ where: { id: row.userId } });
        if (user) {
          row = await this.markFunded(row, user);
        }
      }
    }

    return row;
  }

  async syncById(id: number): Promise<FundingChallenge> {
    const row = await this.challenges.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Challenge not found');
    return this.syncChallengeMetrics(row);
  }

  async syncAllActive(): Promise<number> {
    const rows = await this.challenges.find({
      where: { status: In(['challenge', 'funded']) },
    });
    let n = 0;
    for (const row of rows) {
      try {
        await this.syncChallengeMetrics(row);
        n += 1;
      } catch (err) {
        this.logger.warn(
          `sync challenge #${row.id} failed: ${(err as Error).message}`,
        );
      }
    }

    // Repair: failed desks that still have open futures (pre-fix rows).
    const failed = await this.challenges.find({
      where: { status: 'failed' },
    });
    for (const row of failed) {
      if (row.accountId == null) continue;
      try {
        const open = await this.positions.findOpenByAccount(row.accountId);
        if (open.length === 0) continue;
        await this.failChallenge(
          row,
          `Cleanup: closed ${open.length} leftover open position(s) after fail`,
        );
        n += 1;
      } catch (err) {
        this.logger.warn(
          `cleanup failed challenge #${row.id}: ${(err as Error).message}`,
        );
      }
    }
    return n;
  }
}
