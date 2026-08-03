import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { Account } from '../account/account.entity';
import { Position } from '../position/position.entity';
import { AccountService } from '../account/account.service';
import { LedgerService } from '../account/ledger.service';
import { PositionService } from '../position/position.service';
import {
  CopyTradeRequest,
  type CopyTradeRequestStatus,
} from './copy-trade-request.entity';
import { CopySubscription } from './copy-subscription.entity';
import { CopyFill } from './copy-fill.entity';
import type { AdminUpdateCopyTradeDto } from './dto/copy-trade.dto';

const MIN_COPY_ALLOCATE = 10;

type ClosedStats = {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  cumulativeProfit: number;
  avgWin: number;
  avgLoss: number;
  profitLossRatio: number;
  symbols: Array<{ symbol: string; count: number; pnl: number; proportion: number }>;
  avgHoldHours: number;
  maxHoldHours: number;
  tradingDays: number;
  equityCurve: Array<{ t: string; profit: number; roiPct: number }>;
  recentTrades: Array<{
    id: number;
    symbol: string;
    side: string;
    quantity: number;
    entryPrice: number;
    closePrice: number | null;
    realizedPnl: number | null;
    leverage: number;
    closedAt: string;
  }>;
};

@Injectable()
export class CopyTradeService {
  private readonly logger = new Logger(CopyTradeService.name);

  constructor(
    @InjectRepository(CopyTradeRequest)
    private readonly requests: Repository<CopyTradeRequest>,
    @InjectRepository(CopySubscription)
    private readonly subscriptions: Repository<CopySubscription>,
    @InjectRepository(CopyFill)
    private readonly fills: Repository<CopyFill>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Position)
    private readonly positions: Repository<Position>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
    @Inject(forwardRef(() => PositionService))
    private readonly positionService: PositionService,
  ) {}

  async request(user: User, displayName?: string): Promise<CopyTradeRequest> {
    const pending = await this.requests.findOne({
      where: { userId: user.id, status: 'pending' },
    });
    if (pending) {
      throw new ConflictException(
        'You already have a pending copy-trade request',
      );
    }

    const alreadyLive = await this.requests.findOne({
      where: { userId: user.id, status: 'approved' },
    });
    if (alreadyLive) {
      throw new ConflictException(
        'Your real account is already listed for copy trade',
      );
    }

    const realAccount =
      (
        await this.accountRepo.find({
          where: { userId: user.id, type: 'real' },
          order: { isActive: 'DESC', id: 'ASC' },
          take: 1,
        })
      )[0] ?? null;

    if (!realAccount) {
      throw new ConflictException(
        'Create a real trading account before requesting copy trade',
      );
    }

    const row = this.requests.create({
      userId: user.id,
      amount: null,
      displayName: displayName?.trim() ? displayName.trim().slice(0, 80) : null,
      status: 'pending',
      accountId: null,
      sourceAccountId: null,
      adminNote: null,
      approvedAt: null,
      rejectedAt: null,
    });
    return this.requests.save(row);
  }

  async listMine(user: User): Promise<CopyTradeRequest[]> {
    return this.requests.find({
      where: { userId: user.id },
      order: { createdAt: 'DESC' },
    });
  }

  async adminList(status?: CopyTradeRequestStatus) {
    const where = status ? { status } : {};
    const rows = await this.requests.find({
      where,
      order: { createdAt: 'DESC' },
    });
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users =
      userIds.length > 0
        ? await this.users
            .createQueryBuilder('u')
            .where('u.id IN (:...ids)', { ids: userIds })
            .getMany()
        : [];
    const byId = new Map(users.map((u) => [u.id, u]));

    const accountIds = [
      ...new Set(
        rows.map((r) => r.accountId).filter((id): id is number => id != null),
      ),
    ];
    const accountRows =
      accountIds.length > 0
        ? await this.accountRepo.find({ where: { id: In(accountIds) } })
        : [];
    const accountById = new Map(accountRows.map((a) => [a.id, a]));

    return rows.map((r) => {
      const u = byId.get(r.userId);
      const acc = r.accountId != null ? accountById.get(r.accountId) : null;
      return {
        ...r,
        user: u ? { id: u.id, name: u.name, email: u.email } : null,
        account: acc
          ? {
              id: acc.id,
              type: acc.type,
              balance: Number(acc.balance),
              label: acc.label,
            }
          : null,
      };
    });
  }

  async adminUpdate(
    id: number,
    dto: AdminUpdateCopyTradeDto,
    actor: User,
  ) {
    const row = await this.requests.findOne({ where: { id } });
    if (!row) throw new NotFoundException(`Copy-trade request #${id} not found`);

    if (dto.adminNote !== undefined) {
      row.adminNote =
        dto.adminNote === null || dto.adminNote === ''
          ? null
          : dto.adminNote.trim();
    }

    if (dto.status === 'approved') {
      await this.approve(row, actor);
    } else if (dto.status === 'rejected') {
      if (row.status === 'approved') {
        throw new ConflictException(
          'Cannot reject an already approved listing',
        );
      }
      row.status = 'rejected';
      row.rejectedAt = row.rejectedAt ?? new Date();
      await this.requests.save(row);
    } else if (dto.status === 'pending') {
      if (row.status === 'approved') {
        throw new ConflictException('Cannot revert an approved request');
      }
      row.status = 'pending';
      row.rejectedAt = null;
      await this.requests.save(row);
    }

    const user = await this.users.findOne({ where: { id: row.userId } });
    return {
      ...row,
      user: user
        ? { id: user.id, name: user.name, email: user.email }
        : null,
    };
  }

  private async approve(row: CopyTradeRequest, actor: User) {
    if (row.status === 'approved' && row.accountId) {
      return row;
    }
    if (row.status === 'rejected') {
      throw new ConflictException('Rejected request cannot be approved');
    }

    const real =
      (
        await this.accountRepo.find({
          where: { userId: row.userId, type: 'real' },
          order: { isActive: 'DESC', id: 'ASC' },
          take: 1,
        })
      )[0] ?? null;

    if (!real) {
      throw new ConflictException(
        'User has no real trading account to list for copy trade',
      );
    }

    row.status = 'approved';
    row.accountId = real.id;
    row.sourceAccountId = real.id;
    row.approvedAt = new Date();
    row.rejectedAt = null;
    await this.requests.save(row);
    this.logger.log(
      `Approved copy-trade #${row.id} → real account #${real.id} (by #${actor.id})`,
    );
    return row;
  }

  private async closedStatsForAccount(accountId: number): Promise<ClosedStats> {
    const closed = await this.positions.find({
      where: { accountId, status: 'closed' },
      order: { updatedAt: 'ASC' },
    });
    const open = await this.positions.count({
      where: { accountId, status: 'open' },
    });
    void open;

    let cumulativeProfit = 0;
    let wins = 0;
    let losses = 0;
    let winSum = 0;
    let lossSum = 0;
    let holdMs = 0;
    let maxHoldMs = 0;
    const daySet = new Set<string>();
    const bySym = new Map<string, { count: number; pnl: number }>();
    const equityCurve: ClosedStats['equityCurve'] = [];

    for (const p of closed) {
      const pnl = Number(p.realizedPnl ?? 0);
      cumulativeProfit += pnl;
      if (pnl >= 0) {
        wins += 1;
        winSum += pnl;
      } else {
        losses += 1;
        lossSum += pnl;
      }
      const start = new Date(p.createdAt).getTime();
      const end = new Date(p.updatedAt).getTime();
      const dur = Math.max(0, end - start);
      holdMs += dur;
      maxHoldMs = Math.max(maxHoldMs, dur);
      daySet.add(new Date(p.updatedAt).toISOString().slice(0, 10));

      const sym = String(p.symbol ?? '—').toUpperCase();
      const prev = bySym.get(sym) ?? { count: 0, pnl: 0 };
      bySym.set(sym, { count: prev.count + 1, pnl: prev.pnl + pnl });

      const base = Math.max(Math.abs(cumulativeProfit) + 100, 100);
      equityCurve.push({
        t: new Date(p.updatedAt).toISOString(),
        profit: Number(cumulativeProfit.toFixed(2)),
        roiPct: Number(((cumulativeProfit / base) * 100).toFixed(2)),
      });
    }

    const totalTrades = closed.length;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const avgWin = wins > 0 ? winSum / wins : 0;
    const avgLoss = losses > 0 ? lossSum / losses : 0;
    const profitLossRatio =
      avgLoss !== 0 ? Math.abs(avgWin / avgLoss) : avgWin > 0 ? avgWin : 0;

    const symbols = [...bySym.entries()]
      .map(([symbol, v]) => ({
        symbol,
        count: v.count,
        pnl: Number(v.pnl.toFixed(2)),
        proportion:
          totalTrades > 0
            ? Number(((v.count / totalTrades) * 100).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const recentTrades = [...closed]
      .reverse()
      .slice(0, 40)
      .map((p) => ({
        id: p.id,
        symbol: String(p.symbol),
        side: p.side,
        quantity: Number(p.quantity),
        entryPrice: Number(p.entryPrice),
        closePrice: p.closePrice != null ? Number(p.closePrice) : null,
        realizedPnl:
          p.realizedPnl != null ? Number(p.realizedPnl) : null,
        leverage: Number(p.leverage),
        closedAt: new Date(p.updatedAt).toISOString(),
      }));

    return {
      totalTrades,
      wins,
      losses,
      winRate: Number(winRate.toFixed(2)),
      cumulativeProfit: Number(cumulativeProfit.toFixed(2)),
      avgWin: Number(avgWin.toFixed(2)),
      avgLoss: Number(avgLoss.toFixed(2)),
      profitLossRatio: Number(profitLossRatio.toFixed(2)),
      symbols,
      avgHoldHours:
        totalTrades > 0
          ? Number((holdMs / totalTrades / 3_600_000).toFixed(2))
          : 0,
      maxHoldHours: Number((maxHoldMs / 3_600_000).toFixed(2)),
      tradingDays: daySet.size,
      equityCurve,
      recentTrades,
    };
  }

  /** Public leaders board sorted by ROI. */
  async listLeaders() {
    const approved = await this.requests.find({
      where: { status: 'approved' },
      order: { approvedAt: 'DESC', createdAt: 'DESC' },
    });
    const withAccount = approved.filter((r) => r.accountId != null);
    if (withAccount.length === 0) return [];

    const accountIds = withAccount.map((r) => r.accountId!);
    const accounts = await this.accountRepo.find({
      where: { id: In(accountIds), type: 'real' },
      relations: { user: true },
    });
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const userIds = [...new Set(withAccount.map((r) => r.userId))];
    const users = await this.users
      .createQueryBuilder('u')
      .where('u.id IN (:...ids)', { ids: userIds })
      .getMany();
    const userById = new Map(users.map((u) => [u.id, u]));

    const openPositions = await this.positions
      .createQueryBuilder('p')
      .where('p.accountId IN (:...ids)', { ids: accountIds })
      .andWhere(`p.status = 'open'`)
      .getMany();
    const openCountByAccount = new Map<number, number>();
    for (const p of openPositions) {
      openCountByAccount.set(
        p.accountId,
        (openCountByAccount.get(p.accountId) ?? 0) + 1,
      );
    }

    const rows = await Promise.all(
      withAccount.map(async (r) => {
        const acc = accountById.get(r.accountId!);
        if (!acc) return null;
        const u = userById.get(r.userId);
        const name =
          r.displayName?.trim() ||
          u?.name?.trim() ||
          acc.label ||
          `Trader #${r.userId}`;
        const stats = await this.closedStatsForAccount(acc.id);
        const balance = Number(acc.balance);
        const denom = Math.max(balance + Math.abs(stats.cumulativeProfit), 100);
        const roiPct = Number(
          ((stats.cumulativeProfit / denom) * 100).toFixed(2),
        );
        const maxCopiers = 200;
        const currentCopiers = Math.min(
          await this.subscriptions.count({
            where: { leadAccountId: acc.id, status: 'active' },
          }),
          maxCopiers,
        );
        return {
          requestId: r.id,
          accountId: acc.id,
          userId: r.userId,
          name,
          balance,
          currency: acc.currency || 'USDT',
          openPositions: openCountByAccount.get(acc.id) ?? 0,
          fundedAt: r.approvedAt ?? r.createdAt,
          roiPct,
          cumulativeProfit: stats.cumulativeProfit,
          totalTrades: stats.totalTrades,
          winRate: stats.winRate,
          currentCopiers,
          maxCopiers,
        };
      }),
    );

    return rows
      .filter(Boolean)
      .sort((a, b) => (b!.roiPct ?? 0) - (a!.roiPct ?? 0));
  }

  async getLeaderProfile(accountId: number) {
    const req = await this.requests.findOne({
      where: { accountId, status: 'approved' },
    });
    if (!req) {
      throw new NotFoundException('Lead trader not found');
    }
    const acc = await this.accountRepo.findOne({
      where: { id: accountId, type: 'real' },
      relations: { user: true },
    });
    if (!acc) throw new NotFoundException('Account not found');

    const u = await this.users.findOne({ where: { id: req.userId } });
    const stats = await this.closedStatsForAccount(accountId);
    const openPositions = await this.positions.find({
      where: { accountId, status: 'open' },
      order: { createdAt: 'DESC' },
    });
    const balance = Number(acc.balance);
    const denom = Math.max(balance + Math.abs(stats.cumulativeProfit), 100);
    const roiPct = Number(((stats.cumulativeProfit / denom) * 100).toFixed(2));
    const name =
      req.displayName?.trim() ||
      u?.name?.trim() ||
      acc.label ||
      `Trader #${req.userId}`;

    const mdd =
      stats.equityCurve.length > 0
        ? (() => {
            let peak = 0;
            let maxDd = 0;
            for (const pt of stats.equityCurve) {
              peak = Math.max(peak, pt.profit);
              if (peak > 0) {
                maxDd = Math.max(maxDd, ((peak - pt.profit) / peak) * 100);
              }
            }
            return Number(maxDd.toFixed(2));
          })()
        : 0;

    return {
      requestId: req.id,
      accountId: acc.id,
      userId: req.userId,
      name,
      balance,
      currency: acc.currency || 'USDT',
      fundedAt: req.approvedAt ?? req.createdAt,
      roiPct,
      cumulativeProfit: stats.cumulativeProfit,
      totalTrades: stats.totalTrades,
      winRate: stats.winRate,
      sharpe: Number(
        Math.min(
          5,
          Math.max(0, stats.winRate / 40 + stats.profitLossRatio / 5),
        ).toFixed(2),
      ),
      aum: balance,
      currentCopiers: await this.subscriptions.count({
        where: { leadAccountId: accountId, status: 'active' },
      }),
      maxCopiers: 200,
      openPositionCount: openPositions.length,
      // Avoid Postgres `::` casts in TypeORM selects — they break identifier quoting.
      followersPnl: await this.sumFollowersSettledPnl(accountId),
      profitLossRatio: stats.profitLossRatio,
      avgWin: stats.avgWin,
      avgLoss: stats.avgLoss,
      avgHoldHours: stats.avgHoldHours,
      maxHoldHours: stats.maxHoldHours,
      tradingDays: stats.tradingDays,
      mdd,
      symbols: stats.symbols,
      equityCurve: stats.equityCurve,
      recentTrades: stats.recentTrades,
      openTrades: openPositions.map((p) => ({
        id: p.id,
        symbol: String(p.symbol),
        side: p.side,
        quantity: Number(p.quantity),
        entryPrice: Number(p.entryPrice),
        leverage: Number(p.leverage),
        openedAt: new Date(p.createdAt).toISOString(),
      })),
    };
  }

  /** Total follower realized PnL for a lead (closed copy fills). */
  private async sumFollowersSettledPnl(leadAccountId: number): Promise<number> {
    const row = await this.fills
      .createQueryBuilder('f')
      .select('COALESCE(SUM(f.realizedPnl), 0)', 'total')
      .where('f.leadAccountId = :leadAccountId', { leadAccountId })
      .andWhere(`f.event = 'close'`)
      .getRawOne<{ total: string | number }>();
    return Number(Number(row?.total ?? 0).toFixed(2));
  }

  // ─── Follow / allocate ────────────────────────────────────

  async follow(
    user: User,
    opts: { leadAccountId: number; amount: number; sourceAccountId: number },
  ) {
    const amount = Number(opts.amount);
    if (!(amount >= MIN_COPY_ALLOCATE)) {
      throw new BadRequestException(
        `Minimum allocate is ${MIN_COPY_ALLOCATE} USDT`,
      );
    }

    const leadReq = await this.requests.findOne({
      where: { accountId: opts.leadAccountId, status: 'approved' },
    });
    if (!leadReq) throw new NotFoundException('Lead trader not found');
    if (leadReq.userId === user.id) {
      throw new BadRequestException('You cannot copy yourself');
    }

    const leadAcc = await this.accountRepo.findOne({
      where: { id: opts.leadAccountId, type: 'real' },
    });
    if (!leadAcc) throw new NotFoundException('Lead account not found');

    const existing = await this.subscriptions.findOne({
      where: {
        followerUserId: user.id,
        leadAccountId: opts.leadAccountId,
        status: 'active',
      },
    });
    if (existing) {
      throw new ConflictException(
        'You already copy this trader — stop or top up from history',
      );
    }

    const source = await this.accounts.findOne(opts.sourceAccountId, user);
    if (source.type !== 'real' && source.type !== 'demo') {
      throw new BadRequestException('Allocate from a real or demo account');
    }
    if (Number(source.balance) + 1e-9 < amount) {
      throw new BadRequestException(
        `Insufficient balance (need ${amount}, have ${Number(source.balance)})`,
      );
    }

    // Debit source wallet
    await this.accounts.debitUsdtStrict(source.id, amount, {
      refTable: 'copy_subscriptions',
      ledgerType: 'copy_allocate',
      meta: { leadAccountId: opts.leadAccountId, reason: 'copy_allocate' },
    });

    const leadEquity = Math.max(Number(leadAcc.balance), amount, 1);

    const copyAcc = await this.accounts.createCopyAccount({
      userId: user.id,
      label: `Copy · lead #${opts.leadAccountId}`,
      capital: amount,
      requester: user,
      activate: false,
    });

    const sub = await this.subscriptions.save(
      this.subscriptions.create({
        followerUserId: user.id,
        sourceAccountId: source.id,
        copyAccountId: copyAcc.id,
        leadAccountId: opts.leadAccountId,
        leadUserId: leadReq.userId,
        allocatedUsd: amount,
        leadEquitySnapshot: leadEquity,
        settledProfitUsd: 0,
        status: 'active',
        stoppedAt: null,
      }),
    );

    this.logger.log(
      `User #${user.id} follows lead #${opts.leadAccountId} allocate=${amount} copyAcc=#${copyAcc.id} sub=#${sub.id}`,
    );

    // Optionally mirror currently open lead positions
    const openLeads = await this.positions.find({
      where: { accountId: opts.leadAccountId, status: 'open' },
      order: { id: 'ASC' },
    });
    for (const leadPos of openLeads) {
      try {
        await this.mirrorOpen(sub, leadPos);
      } catch (err) {
        this.logger.warn(
          `initial mirror #${leadPos.id}: ${(err as Error).message}`,
        );
      }
    }

    return {
      subscription: sub,
      copyAccountId: copyAcc.id,
      scale: amount / leadEquity,
      openMirrored: openLeads.length,
    };
  }

  async stop(user: User, subscriptionId: number) {
    const sub = await this.subscriptions.findOne({
      where: { id: subscriptionId },
    });
    if (!sub || sub.followerUserId !== user.id) {
      throw new NotFoundException('Subscription not found');
    }
    if (sub.status !== 'active') {
      throw new BadRequestException('Subscription already stopped');
    }

    // Close open mirrored positions
    const openPos = await this.positions.find({
      where: {
        copySubscriptionId: sub.id,
        status: 'open',
      },
    });
    for (const p of openPos) {
      try {
        const closed = await this.positionService.closeMirror(p.id);
        await this.settleProfit(sub, closed);
        await this.fills.save(
          this.fills.create({
            subscriptionId: sub.id,
            followerUserId: user.id,
            leadAccountId: sub.leadAccountId,
            leadPositionId: p.leadPositionId ?? 0,
            followerPositionId: p.id,
            event: 'close',
            symbol: p.symbol,
            side: p.side,
            leadQuantity: 0,
            followerQuantity: p.quantity,
            scale: 0,
            realizedPnl: closed.realizedPnl,
            settledToWallet:
              Number(closed.realizedPnl) > 0 ? closed.realizedPnl : 0,
            note: 'stop_follow',
            meta: null,
          }),
        );
      } catch (err) {
        this.logger.warn(
          `stop close #${p.id}: ${(err as Error).message}`,
        );
      }
    }

    const copyAcc = await this.accounts.findById(sub.copyAccountId);
    const remaining = Number(copyAcc.balance);
    if (remaining > 0) {
      await this.accounts.addBalance(sub.copyAccountId, -remaining);
      await this.accounts.addBalance(sub.sourceAccountId, remaining);
      try {
        await this.ledger.post({
          type: 'copy_return',
          direction: 'credit',
          amount: remaining,
          accountId: sub.sourceAccountId,
          userId: user.id,
          currency: 'USDT',
          balanceAfter: Number(
            (await this.accounts.findById(sub.sourceAccountId)).balance,
          ),
          refTable: 'copy_subscriptions',
          refId: sub.id,
          meta: { reason: 'stop_follow_return' },
        });
      } catch (err) {
        this.logger.warn(`ledger copy_return: ${String(err)}`);
      }
    }

    sub.status = 'stopped';
    sub.stoppedAt = new Date();
    await this.subscriptions.save(sub);

    return { subscription: sub, returnedUsd: remaining };
  }

  async listMySubscriptions(user: User) {
    const rows = await this.subscriptions.find({
      where: { followerUserId: user.id },
      order: { id: 'DESC' },
    });
    const out: Array<
      CopySubscription & {
        allocatedUsd: number;
        leadEquitySnapshot: number;
        settledProfitUsd: number;
        copyBalance: number;
        scale: number;
        leadName: string;
      }
    > = [];
    for (const s of rows) {
      const copyAcc = await this.accountRepo.findOne({
        where: { id: s.copyAccountId },
      });
      const leadReq = await this.requests.findOne({
        where: { accountId: s.leadAccountId, status: 'approved' },
      });
      const leadUser = await this.users.findOne({
        where: { id: s.leadUserId },
      });
      out.push({
        ...s,
        allocatedUsd: Number(s.allocatedUsd),
        leadEquitySnapshot: Number(s.leadEquitySnapshot),
        settledProfitUsd: Number(s.settledProfitUsd),
        copyBalance: Number(copyAcc?.balance ?? 0),
        scale:
          Number(s.leadEquitySnapshot) > 0
            ? Number(s.allocatedUsd) / Number(s.leadEquitySnapshot)
            : 0,
        leadName:
          leadReq?.displayName?.trim() ||
          leadUser?.name?.trim() ||
          `Trader #${s.leadUserId}`,
      });
    }
    return out;
  }

  async listMyHistory(user: User, limit = 100) {
    return this.fills.find({
      where: { followerUserId: user.id },
      order: { id: 'DESC' },
      take: Math.min(limit, 300),
    });
  }

  async myActiveForLead(user: User, leadAccountId: number) {
    return this.subscriptions.findOne({
      where: {
        followerUserId: user.id,
        leadAccountId,
        status: 'active',
      },
    });
  }

  // ─── Mirror hooks ─────────────────────────────────────────

  async onLeadOpened(leadPos: Position) {
    if (leadPos.leadPositionId) return; // already a mirror
    const subs = await this.subscriptions.find({
      where: { leadAccountId: leadPos.accountId, status: 'active' },
    });
    for (const sub of subs) {
      try {
        await this.mirrorOpen(sub, leadPos);
      } catch (err) {
        this.logger.warn(
          `mirror open sub=#${sub.id} leadPos=#${leadPos.id}: ${(err as Error).message}`,
        );
        await this.fills.save(
          this.fills.create({
            subscriptionId: sub.id,
            followerUserId: sub.followerUserId,
            leadAccountId: sub.leadAccountId,
            leadPositionId: leadPos.id,
            followerPositionId: null,
            event: 'error',
            symbol: leadPos.symbol,
            side: leadPos.side,
            leadQuantity: leadPos.quantity,
            followerQuantity: 0,
            scale: 0,
            realizedPnl: null,
            settledToWallet: null,
            note: (err as Error).message.slice(0, 400),
            meta: null,
          }),
        );
      }
    }
  }

  async onLeadClosed(leadPos: Position) {
    if (leadPos.leadPositionId) return;
    const mirrors = await this.positionService.findOpenByLeadPosition(
      leadPos.id,
    );
    for (const m of mirrors) {
      try {
        const closed = await this.positionService.closeMirror(
          m.id,
          leadPos.closePrice != null ? Number(leadPos.closePrice) : undefined,
        );
        const sub = m.copySubscriptionId
          ? await this.subscriptions.findOne({
              where: { id: m.copySubscriptionId },
            })
          : null;
        let settled = 0;
        if (sub) {
          settled = await this.settleProfit(sub, closed);
        }
        await this.fills.save(
          this.fills.create({
            subscriptionId: m.copySubscriptionId ?? 0,
            followerUserId: m.userId,
            leadAccountId: leadPos.accountId,
            leadPositionId: leadPos.id,
            followerPositionId: m.id,
            event: 'close',
            symbol: m.symbol,
            side: m.side,
            leadQuantity: leadPos.quantity,
            followerQuantity: m.quantity,
            scale: 0,
            realizedPnl: closed.realizedPnl,
            settledToWallet: settled,
            note: null,
            meta: { leadPnl: leadPos.realizedPnl },
          }),
        );
      } catch (err) {
        this.logger.warn(
          `mirror close leadPos=#${leadPos.id} follower=#${m.id}: ${(err as Error).message}`,
        );
      }
    }
  }

  private async mirrorOpen(sub: CopySubscription, leadPos: Position) {
    const leadEquity = Math.max(Number(sub.leadEquitySnapshot), 1);
    const scale = Number(sub.allocatedUsd) / leadEquity;
    const leadQty = Number(leadPos.quantity);
    const entry = Number(leadPos.entryPrice);
    const lev = Number(leadPos.leverage) || 1;
    let followerQty = leadQty * scale;
    let margin = (followerQty * entry) / lev;

    const copyAcc = await this.accounts.findById(sub.copyAccountId);
    const bal = Number(copyAcc.balance);
    if (margin > bal + 1e-9) {
      // shrink to fit available balance
      if (bal < 1) {
        await this.fills.save(
          this.fills.create({
            subscriptionId: sub.id,
            followerUserId: sub.followerUserId,
            leadAccountId: sub.leadAccountId,
            leadPositionId: leadPos.id,
            followerPositionId: null,
            event: 'skip',
            symbol: leadPos.symbol,
            side: leadPos.side,
            leadQuantity: leadQty,
            followerQuantity: 0,
            scale,
            realizedPnl: null,
            settledToWallet: null,
            note: 'insufficient_copy_balance',
            meta: { bal, need: margin },
          }),
        );
        return;
      }
      margin = bal * 0.98;
      followerQty = (margin * lev) / entry;
    }

    if (!(followerQty > 0) || !(margin > 0)) {
      await this.fills.save(
        this.fills.create({
          subscriptionId: sub.id,
          followerUserId: sub.followerUserId,
          leadAccountId: sub.leadAccountId,
          leadPositionId: leadPos.id,
          followerPositionId: null,
          event: 'skip',
          symbol: leadPos.symbol,
          side: leadPos.side,
          leadQuantity: leadQty,
          followerQuantity: 0,
          scale,
          realizedPnl: null,
          settledToWallet: null,
          note: 'size_too_small',
          meta: null,
        }),
      );
      return;
    }

    const opened = await this.positionService.openMirror({
      accountId: sub.copyAccountId,
      userId: sub.followerUserId,
      symbol: leadPos.symbol,
      side: leadPos.side,
      quantity: followerQty,
      entryPrice: entry,
      leverage: lev,
      stopLoss: leadPos.stopLoss != null ? Number(leadPos.stopLoss) : null,
      takeProfit:
        leadPos.takeProfit != null ? Number(leadPos.takeProfit) : null,
      leadPositionId: leadPos.id,
      copySubscriptionId: sub.id,
    });

    await this.fills.save(
      this.fills.create({
        subscriptionId: sub.id,
        followerUserId: sub.followerUserId,
        leadAccountId: sub.leadAccountId,
        leadPositionId: leadPos.id,
        followerPositionId: opened.id,
        event: 'open',
        symbol: leadPos.symbol,
        side: leadPos.side,
        leadQuantity: leadQty,
        followerQuantity: followerQty,
        scale,
        realizedPnl: null,
        settledToWallet: null,
        note: null,
        meta: { margin, entry },
      }),
    );
  }

  /** Move positive realized PnL from copy desk → source (real) wallet. */
  private async settleProfit(
    sub: CopySubscription,
    closed: Position,
  ): Promise<number> {
    const pnl = Number(closed.realizedPnl ?? 0);
    if (!(pnl > 0)) return 0;

    const copyAcc = await this.accounts.findById(sub.copyAccountId);
    const take = Math.min(pnl, Number(copyAcc.balance));
    if (!(take > 0)) return 0;

    await this.accounts.addBalance(sub.copyAccountId, -take);
    await this.accounts.addBalance(sub.sourceAccountId, take);
    sub.settledProfitUsd = Number(sub.settledProfitUsd) + take;
    await this.subscriptions.save(sub);

    try {
      await this.ledger.post({
        type: 'copy_pnl',
        direction: 'credit',
        amount: take,
        accountId: sub.sourceAccountId,
        userId: sub.followerUserId,
        currency: 'USDT',
        balanceAfter: Number(
          (await this.accounts.findById(sub.sourceAccountId)).balance,
        ),
        refTable: 'copy_fills',
        refId: closed.id,
        meta: {
          subscriptionId: sub.id,
          copyAccountId: sub.copyAccountId,
          leadAccountId: sub.leadAccountId,
        },
      });
    } catch (err) {
      this.logger.warn(`ledger copy_pnl: ${String(err)}`);
    }
    return take;
  }
}
