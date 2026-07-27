import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpException,
  HttpStatus,
  Request,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Bet } from './bet.entity';
import { LBankService } from '../lbank/lbank.service';
import { AccountService } from '../account/account.service';
import { NotificationService } from '../notification/notification.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { isAdminSlug } from '../auth/role-slugs';

/**
 * Builds the internal bet userId from the authenticated user.
 * Anonymous visitors use the localStorage id; logged-in users use "u:<id>".
 */
function userIdFor(user: { id: number } | undefined, anonymousId?: string): string {
  if (user) return `u:${user.id}`;
  if (anonymousId) return anonymousId;
  throw new UnauthorizedException('No identity available');
}

const VALID_RESOLUTIONS = ['5', '30'];

@Controller('bets')
export class BetController {
  constructor(
    @InjectRepository(Bet)
    private readonly betRepository: Repository<Bet>,
    private readonly lbankService: LBankService,
    private readonly accountService: AccountService,
    private readonly notifications: NotificationService,
  ) {}

  private notifyClosed(bet: Bet) {
    void this.notifications.onBetClosed({
      betId: bet.id,
      userId: bet.userId,
      resolution: bet.resolution ?? '30',
      signalType: bet.betDirection ?? 'BUY',
      entryPrice: Number(bet.entryPrice),
      exitPrice: Number(bet.resultPrice ?? 0),
      status: bet.status,
      realizedPnlUsd: bet.realizedPnlUsd,
      pnlPercentage: bet.pnlPercentage,
    });
  }

  /** Attach userEmail / userName for admin tables (userId is "u:<id>"). */
  private async withUserEmails<T extends Bet>(
    bets: T[],
  ): Promise<
    Array<T & { userEmail: string | null; userName: string | null }>
  > {
    const ids = [
      ...new Set(
        bets
          .map((b) => {
            const m = /^u:(\d+)$/.exec(b.userId);
            return m ? Number(m[1]) : null;
          })
          .filter((id): id is number => id != null && id > 0),
      ),
    ];
    const byId = new Map<number, { email: string; name: string }>();
    if (ids.length > 0) {
      const rows: Array<{ id: number; email: string; name: string }> =
        await this.betRepository.manager.query(
          `SELECT id, email, name FROM users WHERE id = ANY($1::int[])`,
          [ids],
        );
      for (const r of rows) {
        byId.set(Number(r.id), {
          email: String(r.email ?? ''),
          name: String(r.name ?? ''),
        });
      }
    }
    return bets.map((b) => {
      const m = /^u:(\d+)$/.exec(b.userId);
      const u = m ? byId.get(Number(m[1])) : undefined;
      return {
        ...b,
        userEmail: u?.email || null,
        userName: u?.name || null,
      };
    });
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(
    @Request() req: any,
    @Body() body: {
      userId?: string;
      amount: number;
      betDirection?: string;
      signalId?: number;
      leverage?: number;
      accountId?: number;
      resolution?: string;
    },
  ): Promise<Bet> {
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const price = parseFloat(ticker.price);
    const direction = body.betDirection || 'AUTO';
    const leverage = Math.max(1, Math.min(100, body.leverage ?? 1));
    const resolution = VALID_RESOLUTIONS.includes(body.resolution ?? '') ? body.resolution! : '30';

    // A bet must always belong to an authenticated user.
    const userId = userIdFor(req.user, body.userId);

    // Calculate the effective amount to freeze
    const amount = body.amount;
    const frozenAmount = amount * leverage;

    // Resolve the account this bet is charged to. Prefer an explicit, owned
    // accountId; otherwise fall back to the user's active account. Bets with
    // no real, owned account are rejected — imaginary balances are not allowed.
    let accountId: number;
    if (body.accountId != null) {
      const owned = await this.accountService.findOne(body.accountId, req.user);
      if (!owned || owned.userId !== req.user.id) {
        throw new ForbiddenException('You do not own this account');
      }
      accountId = owned.id;
    } else {
      const active = await this.accountService.findUserActiveAccount(req.user.id);
      if (!active) {
        throw new BadRequestException(
          'You must create and fund an account before placing a bet.',
        );
      }
      accountId = active.id;
    }

    // Freeze the balance; reject when insufficient.
    const frozen = await this.accountService.freezeBalance(accountId, frozenAmount);
    if (!frozen) {
      const owned = await this.accountService.findOne(accountId, req.user);
      throw new BadRequestException(
        `Insufficient balance. Available: $${Number(owned?.balance ?? 0).toLocaleString()}, required: $${frozenAmount.toLocaleString()}`,
      );
    }

    const bet = this.betRepository.create({
      userId,
      accountId,
      betDirection: direction,
      amount,
      frozenAmount,
      entryPrice: price,
      status: 'PENDING',
      signalId: body.signalId,
      leverage,
      resolution,
      message: `Bet ${direction} ${leverage}x at $${price} | Frozen: $${frozenAmount.toLocaleString()} | Resolution: ${resolution}m`,
    });

    return this.betRepository.save(bet);
  }

  @Get()
  @UseGuards(OptionalJwtGuard)
  async findAll(@Request() req: any, @Query('userId') userId?: string): Promise<Bet[]> {
    const isAdmin = isAdminSlug(req.user?.role?.slug);
    if (!isAdmin) {
      const scopedId = userId ?? (req.user ? `u:${req.user.id}` : undefined);
      if (!scopedId) {
        return this.betRepository.find({ order: { createdAt: 'DESC' }, take: 100 });
      }
      return this.betRepository.find({
        where: { userId: scopedId },
        order: { createdAt: 'DESC' },
        take: 100,
      });
    }

    const where: Record<string, string> = {};
    if (userId) where.userId = userId;
    return this.betRepository.find({
      where,
      order: { createdAt: 'DESC' },
      take: 500,
    });
  }

  @Get('admin/pnl-summary')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  async pnlSummary() {
    const bets = await this.betRepository.find({
      order: { createdAt: 'DESC' },
      take: 5000,
    });

    type Agg = {
      userId: string;
      totalBets: number;
      won: number;
      lost: number;
      cancelled: number;
      open: number;
      pending: number;
      realizedPnlUsd: number;
      openNotional: number;
      totalWagered: number;
    };
    const byUser = new Map<string, Agg>();

    const ensure = (uid: string): Agg => {
      let row = byUser.get(uid);
      if (!row) {
        row = {
          userId: uid,
          totalBets: 0,
          won: 0,
          lost: 0,
          cancelled: 0,
          open: 0,
          pending: 0,
          realizedPnlUsd: 0,
          openNotional: 0,
          totalWagered: 0,
        };
        byUser.set(uid, row);
      }
      return row;
    };

    let totalRealized = 0;
    for (const bet of bets) {
      const row = ensure(bet.userId);
      row.totalBets += 1;
      row.totalWagered += Number(bet.amount) || 0;
      const st = bet.status;
      if (st === 'WON') row.won += 1;
      else if (st === 'LOST') row.lost += 1;
      else if (st === 'CANCELLED') row.cancelled += 1;
      else if (st === 'OPEN') {
        row.open += 1;
        row.openNotional += Number(bet.frozenAmount ?? bet.amount) || 0;
      } else if (st === 'PENDING') row.pending += 1;

      let pnl = bet.realizedPnlUsd != null ? Number(bet.realizedPnlUsd) : null;
      if (
        pnl == null &&
        (st === 'WON' || st === 'LOST') &&
        bet.pnlPercentage != null
      ) {
        pnl =
          Number(bet.frozenAmount ?? bet.amount) *
          (Number(bet.pnlPercentage) / 100);
      }
      if (pnl != null && Number.isFinite(pnl)) {
        row.realizedPnlUsd += pnl;
        totalRealized += pnl;
      }
    }

    const users = [...byUser.values()].sort(
      (a, b) => Math.abs(b.realizedPnlUsd) - Math.abs(a.realizedPnlUsd),
    );

    return {
      totalBets: bets.length,
      totalRealizedPnlUsd: Number(totalRealized.toFixed(6)),
      users,
    };
  }

  @Get('active')
  @UseGuards(OptionalJwtGuard)
  async findActive(@Request() req: any, @Query('userId') anonymousId?: string): Promise<Bet[]> {
    const userId = anonymousId ?? (req.user ? `u:${req.user.id}` : undefined);
    if (!userId) return this.betRepository.find({ where: { status: 'PENDING' }, order: { createdAt: 'DESC' } });
    return this.betRepository.find({
      where: { status: 'PENDING', userId },
      order: { createdAt: 'DESC' },
    });
  }

  @Get('open')
  @UseGuards(OptionalJwtGuard)
  async findOpen(@Request() req: any, @Query('userId') anonymousId?: string) {
    const isAdmin = isAdminSlug(req.user?.role?.slug);
    if (isAdmin && !anonymousId) {
      const bets = await this.betRepository.find({
        where: { status: 'OPEN' },
        order: { createdAt: 'DESC' },
        take: 300,
      });
      return this.withUserEmails(bets);
    }
    const userId = anonymousId ?? (req.user ? `u:${req.user.id}` : undefined);
    if (!userId) {
      return this.betRepository.find({
        where: { status: 'OPEN' },
        order: { createdAt: 'DESC' },
        take: 300,
      });
    }
    return this.betRepository.find({
      where: { status: 'OPEN', userId },
      order: { createdAt: 'DESC' },
    });
  }

  @Get('by-signal/:signalId')
  @UseGuards(OptionalJwtGuard)
  async findBySignal(@Param('signalId') signalId: number): Promise<Bet[]> {
    return this.betRepository.find({
      where: { signalId },
      order: { createdAt: 'DESC' },
    });
  }

  @Get(':id')
  @UseGuards(OptionalJwtGuard)
  async findOne(@Request() req: any, @Param('id') id: number): Promise<Bet> {
    const bet = await this.betRepository.findOne({ where: { id } });
    if (!bet) throw new HttpException('Bet not found', HttpStatus.NOT_FOUND);
    const userId = userIdFor(req.user);
    if (bet.userId !== userId && !isAdminSlug(req.user?.role?.slug)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return bet;
  }

  @Post(':id/cancel')
  @UseGuards(OptionalJwtGuard)
  async cancelBet(@Request() req: any, @Param('id') id: number): Promise<Bet> {
    const bet = await this.betRepository.findOne({ where: { id } });
    if (!bet) throw new HttpException('Bet not found', HttpStatus.NOT_FOUND);
    if (bet.status !== 'PENDING') {
      throw new HttpException('Only PENDING bets can be cancelled', HttpStatus.BAD_REQUEST);
    }

    const userId = userIdFor(req.user);
    if (bet.userId !== userId && !isAdminSlug(req.user?.role?.slug)) {
      throw new ForbiddenException('You can only cancel your own bets');
    }

    // Unfreeze the balance before cancelling
    if (bet.accountId != null && bet.frozenAmount != null) {
      await this.accountService.unfreezeBalance(
        bet.accountId,
        Number(bet.frozenAmount),
        { refTable: 'bet', refId: bet.id, meta: { exitReason: 'cancelled' } },
      );
    }

    bet.status = 'CANCELLED';
    bet.exitReason = 'cancelled';
    bet.closedAt = new Date();
    bet.realizedPnlUsd = 0;
    bet.message = `Cancelled by user. Refunded: $${Number(bet.frozenAmount).toLocaleString()}`;
    return this.betRepository.save(bet);
  }

  @Post(':id/close')
  @UseGuards(OptionalJwtGuard)
  async closeBet(
    @Request() req: any,
    @Param('id') id: number,
    @Body() body: { targetUserId?: string },
  ): Promise<Bet> {
    const bet = await this.betRepository.findOne({ where: { id } });
    if (!bet) throw new HttpException('Bet not found', HttpStatus.NOT_FOUND);
    if (bet.status !== 'OPEN') {
      throw new HttpException('Only OPEN bets can be closed', HttpStatus.BAD_REQUEST);
    }

    const callerId = userIdFor(req.user, body.targetUserId);
    const isAdmin = isAdminSlug(req.user?.role?.slug);

    if (!isAdmin && bet.userId !== callerId) {
      throw new ForbiddenException('You can only close your own positions');
    }
    if (isAdmin && body.targetUserId && bet.userId !== body.targetUserId) {
      throw new ForbiddenException('Target mismatch');
    }

    return this.resolveBet(bet);
  }

  @Post('close-all')
  @UseGuards(OptionalJwtGuard)
  async closeAll(
    @Request() req: any,
    @Body() body: { targetUserId?: string },
  ): Promise<{ closed: Bet[]; cancelled: Bet[] }> {
    if (!body.targetUserId) {
      throw new HttpException('targetUserId is required', HttpStatus.BAD_REQUEST);
    }

    const isAdmin = isAdminSlug(req.user?.role?.slug);
    const callerId = userIdFor(req.user, body.targetUserId);
    if (!isAdmin && body.targetUserId !== callerId) {
      throw new ForbiddenException('You can only close your own positions');
    }

    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);

    const pendingBets = await this.betRepository.find({
      where: { status: 'PENDING', userId: body.targetUserId },
    });
    for (const bet of pendingBets) {
      // Unfreeze balance
      if (bet.accountId != null && bet.frozenAmount != null) {
        await this.accountService.unfreezeBalance(
          bet.accountId,
          Number(bet.frozenAmount),
          { refTable: 'bet', refId: bet.id, meta: { exitReason: 'close_all' } },
        );
      }
      bet.status = 'CANCELLED';
      bet.exitReason = 'close_all';
      bet.closedAt = new Date();
      bet.realizedPnlUsd = 0;
      bet.message = `Cancelled (close-all). Refunded: $${Number(bet.frozenAmount).toLocaleString()}`;
    }
    const cancelled = await this.betRepository.save(pendingBets);

    const openBets = await this.betRepository.find({
      where: { status: 'OPEN', userId: body.targetUserId },
    });
    for (const bet of openBets) {
      const entryPrice = Number(bet.entryPrice);
      const leverage = bet.leverage ?? 1;
      // PnL% of notional (frozenAmount); leverage already baked into size
      const pnlPct =
        bet.betDirection === 'BUY'
          ? ((currentPrice - entryPrice) / entryPrice) * 100
          : ((entryPrice - currentPrice) / entryPrice) * 100;

      bet.status = pnlPct >= 0 ? 'WON' : 'LOST';
      bet.resultPrice = currentPrice;
      bet.pnlPercentage = parseFloat(pnlPct.toFixed(2));
      bet.exitReason = 'manual_close';
      bet.closedAt = new Date();
      bet.message = `CLOSED (close-all) | ${bet.betDirection} ${leverage}x | Entry: $${entryPrice} → Close: $${currentPrice} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;

      // Resolve payout
      if (bet.accountId != null && bet.frozenAmount != null) {
        const { realizedPnlUsd } = await this.accountService.resolvePayout(
          bet.accountId,
          Number(bet.frozenAmount),
          pnlPct,
          {
            refTable: 'bet',
            refId: bet.id,
            meta: { exitReason: 'manual_close' },
          },
        );
        bet.realizedPnlUsd = Number(realizedPnlUsd.toFixed(6));
      } else {
        bet.realizedPnlUsd = Number(
          (
            Number(bet.frozenAmount ?? bet.amount) *
            (pnlPct / 100)
          ).toFixed(6),
        );
      }
    }
    const closed = await this.betRepository.save(openBets);
    for (const bet of closed) this.notifyClosed(bet);

    return { closed, cancelled };
  }

  @Post('close-all-everyone')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  async closeAllEveryone(@Request() req: any): Promise<{ closed: Bet[]; cancelled: Bet[] }> {
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);

    const pendingBets = await this.betRepository.find({
      where: { status: 'PENDING' },
    });
    for (const bet of pendingBets) {
      if (bet.accountId != null && bet.frozenAmount != null) {
        await this.accountService.unfreezeBalance(
          bet.accountId,
          Number(bet.frozenAmount),
          { refTable: 'bet', refId: bet.id, meta: { exitReason: 'close_all' } },
        );
      }
      bet.status = 'CANCELLED';
      bet.exitReason = 'close_all';
      bet.closedAt = new Date();
      bet.realizedPnlUsd = 0;
      bet.message = `Cancelled (admin close-all). Refunded: $${Number(bet.frozenAmount ?? bet.amount).toLocaleString()}`;
    }
    const cancelled = await this.betRepository.save(pendingBets);

    const openBets = await this.betRepository.find({
      where: { status: 'OPEN' },
    });
    for (const bet of openBets) {
      const entryPrice = Number(bet.entryPrice);
      const leverage = bet.leverage ?? 1;
      // PnL% of notional (frozenAmount); leverage already baked into size
      const pnlPct =
        bet.betDirection === 'BUY'
          ? ((currentPrice - entryPrice) / entryPrice) * 100
          : ((entryPrice - currentPrice) / entryPrice) * 100;

      bet.status = pnlPct >= 0 ? 'WON' : 'LOST';
      bet.resultPrice = currentPrice;
      bet.pnlPercentage = parseFloat(pnlPct.toFixed(2));
      bet.exitReason = 'close_all';
      bet.closedAt = new Date();
      bet.message = `CLOSED (admin close-all) | ${bet.betDirection} ${leverage}x | Entry: $${entryPrice} → Close: $${currentPrice} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;

      if (bet.accountId != null && bet.frozenAmount != null) {
        const { realizedPnlUsd } = await this.accountService.resolvePayout(
          bet.accountId,
          Number(bet.frozenAmount),
          pnlPct,
          {
            refTable: 'bet',
            refId: bet.id,
            meta: { exitReason: 'close_all' },
          },
        );
        bet.realizedPnlUsd = Number(realizedPnlUsd.toFixed(6));
      } else {
        bet.realizedPnlUsd = Number(
          (
            Number(bet.frozenAmount ?? bet.amount) *
            (pnlPct / 100)
          ).toFixed(6),
        );
      }
    }
    const closed = await this.betRepository.save(openBets);
    for (const bet of closed) this.notifyClosed(bet);

    return { closed, cancelled };
  }

  private async resolveBet(bet: Bet): Promise<Bet> {
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);

    const closeSide = bet.betDirection === 'BUY' ? 'sell' : 'buy';
    const btcAmount = Number(bet.amount) / Number(bet.entryPrice);

    let orderResult: { orderId?: string } | null = null;
    try {
      orderResult = await this.lbankService.placeMarketOrder('btc_usdt', closeSide, btcAmount);
    } catch {
      orderResult = null;
    }

    const entryPrice = Number(bet.entryPrice);
    const leverage = bet.leverage ?? 1;
    // PnL% of notional (frozenAmount); leverage already baked into size
    const pnlPct =
      bet.betDirection === 'BUY'
        ? ((currentPrice - entryPrice) / entryPrice) * 100
        : ((entryPrice - currentPrice) / entryPrice) * 100;

    bet.status = pnlPct >= 0 ? 'WON' : 'LOST';
    bet.resultPrice = currentPrice;
    bet.pnlPercentage = parseFloat(pnlPct.toFixed(2));
    bet.exitReason = 'manual_close';
    bet.closedAt = new Date();
    bet.message = `CLOSED | ${bet.betDirection} ${leverage}x | Entry: $${entryPrice} → Close: $${currentPrice} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)${orderResult ? ` | LBank orderId: ${orderResult.orderId}` : ' | Simulated'}`;

    // Resolve payout to account
    if (bet.accountId != null && bet.frozenAmount != null) {
      const { realizedPnlUsd } = await this.accountService.resolvePayout(
        bet.accountId,
        Number(bet.frozenAmount),
        pnlPct,
        {
          refTable: 'bet',
          refId: bet.id,
          meta: { exitReason: 'manual_close' },
        },
      );
      bet.realizedPnlUsd = Number(realizedPnlUsd.toFixed(6));
    } else {
      bet.realizedPnlUsd = Number(
        (Number(bet.frozenAmount ?? bet.amount) * (pnlPct / 100)).toFixed(6),
      );
    }

    const saved = await this.betRepository.save(bet);
    this.notifyClosed(saved);
    return saved;
  }
}
