import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Position, Side } from './position.entity';
import { OpenPositionDto, ClosePositionDto } from './dto/open-position.dto';
import { UpdatePositionDto } from './dto/update-position.dto';
import { User } from '../user/user.entity';
import { AccountService } from '../account/account.service';
import { ToobitService } from '../toobit/toobit.service';
import { ToobitConfig } from '../toobit/toobit.config';
import { CopyTradeService } from '../copy-trade/copy-trade.service';

@Injectable()
export class PositionService {
  private readonly logger = new Logger(PositionService.name);

  constructor(
    @InjectRepository(Position)
    private readonly repo: Repository<Position>,
    private readonly accounts: AccountService,
    @Inject(forwardRef(() => ToobitService))
    private readonly toobit: ToobitService,
    @Optional()
    @Inject(forwardRef(() => CopyTradeService))
    private readonly copyTrade?: CopyTradeService,
  ) {}

  private resolveOwner(requester: User, accountId: number): Promise<number> {
    return this.accounts
      .findOne(accountId, requester)
      .then((acc) => acc.userId);
  }

  /** BTC/USDT or BTCUSDT → BTC-SWAP-USDT */
  private toContract(symbol: string): string {
    const s = String(symbol ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (!s) return 'BTC-SWAP-USDT';
    if (s.includes('-SWAP-')) return s;
    const bare = s.replace('/', '');
    if (/^[A-Z0-9]+USDT$/.test(bare)) {
      return `${bare.replace(/USDT$/, '')}-SWAP-USDT`;
    }
    return `${bare}-SWAP-USDT`;
  }

  private async markPrice(contract: string): Promise<number> {
    try {
      const p = await this.toobit.getMarkPrice(contract);
      if (p > 0) return p;
    } catch (err) {
      this.logger.warn(
        `mark price ${contract} failed: ${(err as Error).message}`,
      );
    }
    return 0;
  }

  /** Returns the unrealized PnL for an open position at the given price. */
  static unrealizedPnl(p: Position, price: number): number {
    const dir = p.side === 'long' ? 1 : -1;
    return dir * Number(p.quantity) * (price - Number(p.entryPrice));
  }

  async open(dto: OpenPositionDto, requester: User): Promise<Position> {
    const ownerId = await this.resolveOwner(requester, dto.accountId);
    const account = await this.accounts.findOne(dto.accountId, requester);
    const isReal = account.type === 'real';

    await this.accounts.assertAccountTradable(account);

    if (isReal) {
      await this.accounts.assertRealTradingAllowed(account.userId, requester);
    }

    const isPending = dto.orderType && dto.orderType !== 'market';
    if (isPending && !dto.triggerPrice) {
      throw new BadRequestException(
        'triggerPrice is required for limit/stop orders',
      );
    }

    const contract = this.toContract(dto.symbol);
    let entryPrice = dto.entryPrice ?? dto.triggerPrice ?? 0;
    let quantity = Number(dto.quantity);

    if (dto.orderType === 'market' || !dto.orderType) {
      if (
        dto.entryPrice != null &&
        Number.isFinite(Number(dto.entryPrice)) &&
        Number(dto.entryPrice) > 0
      ) {
        entryPrice = Number(dto.entryPrice);
      } else {
        entryPrice = await this.markPrice(contract);
      }
    } else {
      entryPrice = dto.triggerPrice!;
    }

    if (!(entryPrice > 0) || !(quantity > 0)) {
      throw new BadRequestException('Invalid entry price or quantity');
    }

    const sl =
      dto.stopLoss != null && Number(dto.stopLoss) > 0
        ? Number(dto.stopLoss)
        : null;
    const tp =
      dto.takeProfit != null && Number(dto.takeProfit) > 0
        ? Number(dto.takeProfit)
        : null;
    this.assertProtectiveLevels(dto.side, entryPrice, sl, tp);

    let notional = quantity * entryPrice;
    let margin = notional / dto.leverage;

    // Real + live Toobit: open on exchange, then debit local wallet margin
    if (isReal && ToobitConfig.liveOrdersEnabled) {
      const order = await this.toobit.placeFuturesMarketOrder({
        side: dto.side,
        marginUsdt: margin,
        leverage: dto.leverage,
        symbol: contract,
        stopLoss: dto.stopLoss,
      });
      entryPrice = order.avgPrice > 0 ? order.avgPrice : order.markPrice;
      if (order.notionalUsdt > 0 && entryPrice > 0) {
        quantity = order.notionalUsdt / entryPrice;
        notional = order.notionalUsdt;
        margin = order.marginUsdt > 0 ? order.marginUsdt : notional / dto.leverage;
      }
      this.logger.log(
        `Live futures open ${dto.side} ${contract} margin=${margin} orderId=${order.orderId}`,
      );
    }

    if (margin > Number(account.balance)) {
      throw new BadRequestException('Insufficient account balance for margin');
    }
    await this.accounts.applyBalance(
      account.id,
      Number(account.balance) - margin,
      requester,
    );

    const position = this.repo.create({
      symbol: dto.symbol.includes('/')
        ? dto.symbol.toUpperCase()
        : `${contract.replace(/-SWAP-USDT$/i, '')}/USDT`,
      side: dto.side,
      orderType: (dto.orderType ?? 'market') as Position['orderType'],
      triggerPrice: dto.triggerPrice ?? null,
      accountId: dto.accountId,
      userId: ownerId,
      quantity,
      entryPrice,
      fillPrice: entryPrice,
      leverage: dto.leverage,
      stopLoss: sl,
      takeProfit: tp,
      status: 'open',
      closePrice: null,
      realizedPnl: null,
      leadPositionId: null,
      copySubscriptionId: null,
    });

    const saved = await this.repo.save(position);

    // Mirror to copy-trade followers (lead real desks only)
    if (account.type === 'real' && this.copyTrade) {
      try {
        await this.copyTrade.onLeadOpened(saved);
      } catch (err) {
        this.logger.warn(
          `copy mirror open #${saved.id}: ${(err as Error).message}`,
        );
      }
    }

    return saved;
  }

  async findAll(requester: User): Promise<Position[]> {
    const isAdmin = ['super_admin', 'admin'].includes(
      requester.role?.slug ?? '',
    );
    const where = isAdmin ? {} : { userId: requester.id };
    return this.repo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findOpenForUser(userId: number): Promise<Position[]> {
    return this.repo.find({
      where: { userId, status: 'open' },
      order: { createdAt: 'DESC' },
    });
  }

  async findOpenByAccount(accountId: number): Promise<Position[]> {
    return this.repo.find({
      where: { accountId, status: 'open' },
      order: { createdAt: 'DESC' },
    });
  }

  async findClosedByAccountSince(
    accountId: number,
    since: Date,
  ): Promise<Position[]> {
    return this.repo
      .createQueryBuilder('p')
      .where('p.accountId = :accountId', { accountId })
      .andWhere(`p.status = 'closed'`)
      .andWhere('p.updatedAt >= :since', { since })
      .orderBy('p.updatedAt', 'ASC')
      .getMany();
  }

  /** Public mark-price lookup for funding equity sync. */
  async getMarkPrice(symbol: string): Promise<number> {
    return this.markPrice(this.toContract(symbol));
  }

  private async findOwned(id: number, requester: User): Promise<Position> {
    const pos = await this.repo.findOne({ where: { id } });
    if (!pos) throw new NotFoundException(`Position #${id} not found`);
    const isAdmin = ['super_admin', 'admin'].includes(
      requester.role?.slug ?? '',
    );
    if (!isAdmin && pos.userId !== requester.id) {
      throw new ForbiddenException('You do not own this position');
    }
    return pos;
  }

  private assertProtectiveLevels(
    side: Side,
    entry: number,
    stopLoss: number | null,
    takeProfit: number | null,
  ) {
    if (stopLoss != null && !(stopLoss > 0)) {
      throw new BadRequestException('stopLoss must be > 0');
    }
    if (takeProfit != null && !(takeProfit > 0)) {
      throw new BadRequestException('takeProfit must be > 0');
    }
    if (!(entry > 0)) return;
    if (side === 'long') {
      if (stopLoss != null && stopLoss >= entry) {
        throw new BadRequestException('Long stopLoss must be below entry');
      }
      if (takeProfit != null && takeProfit <= entry) {
        throw new BadRequestException('Long takeProfit must be above entry');
      }
    } else {
      if (stopLoss != null && stopLoss <= entry) {
        throw new BadRequestException('Short stopLoss must be above entry');
      }
      if (takeProfit != null && takeProfit >= entry) {
        throw new BadRequestException('Short takeProfit must be below entry');
      }
    }
  }

  async updateLevels(
    id: number,
    dto: UpdatePositionDto,
    requester: User,
  ): Promise<Position> {
    const pos = await this.findOwned(id, requester);
    if (pos.status !== 'open') {
      throw new BadRequestException('Only open positions can be updated');
    }

    const nextSl =
      dto.stopLoss === undefined
        ? pos.stopLoss != null
          ? Number(pos.stopLoss)
          : null
        : dto.stopLoss == null
          ? null
          : Number(dto.stopLoss);
    const nextTp =
      dto.takeProfit === undefined
        ? pos.takeProfit != null
          ? Number(pos.takeProfit)
          : null
        : dto.takeProfit == null
          ? null
          : Number(dto.takeProfit);

    this.assertProtectiveLevels(
      pos.side,
      Number(pos.entryPrice),
      nextSl,
      nextTp,
    );

    if (dto.stopLoss !== undefined) pos.stopLoss = nextSl;
    if (dto.takeProfit !== undefined) pos.takeProfit = nextTp;
    return this.repo.save(pos);
  }

  async close(
    id: number,
    dto: ClosePositionDto,
    requester: User,
  ): Promise<Position> {
    const pos = await this.findOwned(id, requester);
    const account = await this.accounts.findOne(pos.accountId, requester);
    const isReal = account.type === 'real';
    const contract = this.toContract(pos.symbol);

    if (isReal) {
      await this.accounts.assertRealTradingAllowed(account.userId, requester);
    }

    let closePrice = dto.price;
    if (!closePrice || !(closePrice > 0)) {
      closePrice = await this.markPrice(contract);
    }
    if (!(closePrice > 0)) {
      throw new BadRequestException('Unable to resolve close price');
    }

    if (isReal && ToobitConfig.liveOrdersEnabled) {
      try {
        await this.toobit.flashClosePosition({
          symbol: contract,
          side: pos.side,
        });
      } catch (err) {
        this.logger.warn(
          `Toobit flashClose ${contract}: ${(err as Error).message}`,
        );
        throw new BadRequestException(
          `Exchange close failed: ${(err as Error).message}`,
        );
      }
      // Refresh mark after close for PnL
      const m = await this.markPrice(contract);
      if (m > 0) closePrice = m;
    }

    const pnl = PositionService.unrealizedPnl(pos, closePrice);
    pos.closePrice = closePrice;
    pos.realizedPnl = pnl;
    pos.status = 'closed';

    const saved = await this.repo.save(pos);

    const margin =
      (Number(pos.quantity) * Number(pos.entryPrice)) / pos.leverage;
    const newBalance = Number(account.balance) + margin + pnl;
    await this.accounts.applyBalance(
      account.id,
      newBalance < 0 ? 0 : newBalance,
      requester,
    );

    if (
      account.type === 'real' &&
      !pos.leadPositionId &&
      this.copyTrade
    ) {
      try {
        await this.copyTrade.onLeadClosed(saved);
      } catch (err) {
        this.logger.warn(
          `copy mirror close #${saved.id}: ${(err as Error).message}`,
        );
      }
    }

    return saved;
  }

  /**
   * System open for copy-trade mirrors (simulated desk — no Toobit).
   * Does not re-enter the copy mirror hook.
   */
  async openMirror(opts: {
    accountId: number;
    userId: number;
    symbol: string;
    side: Side;
    quantity: number;
    entryPrice: number;
    leverage: number;
    stopLoss?: number | null;
    takeProfit?: number | null;
    leadPositionId: number;
    copySubscriptionId: number;
  }): Promise<Position> {
    const account = await this.accounts.findById(opts.accountId);
    const quantity = Number(opts.quantity);
    const entryPrice = Number(opts.entryPrice);
    if (!(quantity > 0) || !(entryPrice > 0)) {
      throw new BadRequestException('Invalid mirror size/price');
    }
    const margin = (quantity * entryPrice) / opts.leverage;
    if (margin > Number(account.balance) + 1e-9) {
      throw new BadRequestException('Insufficient copy balance for mirror');
    }
    await this.accounts.addBalance(account.id, -margin);

    const contract = this.toContract(opts.symbol);
    const position = this.repo.create({
      symbol: opts.symbol.includes('/')
        ? opts.symbol.toUpperCase()
        : `${contract.replace(/-SWAP-USDT$/i, '')}/USDT`,
      side: opts.side,
      orderType: 'market',
      triggerPrice: null,
      accountId: opts.accountId,
      userId: opts.userId,
      quantity,
      entryPrice,
      fillPrice: entryPrice,
      leverage: opts.leverage,
      stopLoss: opts.stopLoss ?? null,
      takeProfit: opts.takeProfit ?? null,
      status: 'open',
      closePrice: null,
      realizedPnl: null,
      leadPositionId: opts.leadPositionId,
      copySubscriptionId: opts.copySubscriptionId,
    });
    return this.repo.save(position);
  }

  /** System close for a mirrored follower position. */
  async closeMirror(
    positionId: number,
    closePrice?: number,
  ): Promise<Position> {
    const pos = await this.repo.findOne({ where: { id: positionId } });
    if (!pos) throw new NotFoundException(`Position #${positionId} not found`);
    if (pos.status !== 'open') {
      throw new BadRequestException('Position already closed');
    }

    let price = closePrice && closePrice > 0 ? closePrice : 0;
    if (!(price > 0)) {
      price = await this.markPrice(this.toContract(pos.symbol));
    }
    if (!(price > 0)) price = Number(pos.entryPrice);

    const pnl = PositionService.unrealizedPnl(pos, price);
    pos.closePrice = price;
    pos.realizedPnl = pnl;
    pos.status = 'closed';
    const saved = await this.repo.save(pos);

    const margin =
      (Number(pos.quantity) * Number(pos.entryPrice)) / pos.leverage;
    await this.accounts.addBalance(pos.accountId, margin + pnl);
    return saved;
  }

  /**
   * System: force-close every open position on an account at mark
   * (funding fail / breach). Returns how many were closed.
   */
  async closeAllOpenForAccount(accountId: number): Promise<number> {
    const open = await this.findOpenByAccount(accountId);
    let closed = 0;
    for (const pos of open) {
      try {
        await this.closeMirror(pos.id);
        closed += 1;
      } catch (err) {
        this.logger.warn(
          `closeAllOpenForAccount #${accountId} pos #${pos.id}: ${(err as Error).message}`,
        );
      }
    }
    return closed;
  }

  async findOpenByLeadPosition(leadPositionId: number): Promise<Position[]> {
    return this.repo.find({
      where: { leadPositionId, status: 'open' },
    });
  }
}
