import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Position, Side } from './position.entity';
import { OpenPositionDto, ClosePositionDto } from './dto/open-position.dto';
import { User } from '../user/user.entity';
import { UserService } from '../user/user.service';
import { AccountService } from '../account/account.service';
import { LBankService } from '../lbank/lbank.service';

@Injectable()
export class PositionService {
  constructor(
    @InjectRepository(Position)
    private readonly repo: Repository<Position>,
    private readonly users: UserService,
    private readonly accounts: AccountService,
    private readonly lbank: LBankService,
  ) {}

  private resolveOwner(requester: User, accountId: number): Promise<number> {
    return this.accounts
      .findOne(accountId, requester)
      .then((acc) => acc.userId);
  }

  /** Returns the unrealized PnL for an open position at the given price. */
  static unrealizedPnl(p: Position, price: number): number {
    const dir = p.side === 'long' ? 1 : -1;
    return dir * Number(p.quantity) * (price - Number(p.entryPrice));
  }

  async open(dto: OpenPositionDto, requester: User): Promise<Position> {
    const ownerId = await this.resolveOwner(requester, dto.accountId);

    const isPending = dto.orderType && dto.orderType !== 'market';
    if (isPending && !dto.triggerPrice) {
      throw new BadRequestException('triggerPrice is required for limit/stop orders');
    }

    let entryPrice = dto.entryPrice ?? dto.triggerPrice ?? 0;
    if (dto.orderType === 'market' || !dto.orderType) {
      // Market order: prefer the entryPrice forwarded by the client. The
      // frontend sizes the BTC quantity from its live price feed and forwards
      // that same price as entryPrice, so the margin we reserve here matches
      // exactly what the UI previewed. This avoids the classic false
      // "Insufficient account balance for margin" rejection that happened when
      // the backend re-fetched a slightly different LBank price than the one
      // the user sized the order against.
      // Fall back to the live ticker only when no entryPrice was provided
      // (e.g. direct API callers or non-market order paths).
      if (dto.entryPrice != null && Number.isFinite(Number(dto.entryPrice)) && Number(dto.entryPrice) > 0) {
        entryPrice = Number(dto.entryPrice);
      } else {
        const ticker = await this.lbank.getTicker('btc_usdt');
        entryPrice = Number(ticker.price);
      }
    } else {
      entryPrice = dto.triggerPrice!;
    }

    const notional = Number(dto.quantity) * entryPrice;
    const margin = notional / dto.leverage;

    // Reserve margin from the account balance.
    const account = await this.accounts.findOne(dto.accountId, requester);
    if (margin > Number(account.balance)) {
      throw new BadRequestException('Insufficient account balance for margin');
    }
    await this.accounts.applyBalance(
      account.id,
      Number(account.balance) - margin,
      requester,
    );

    const position = this.repo.create({
      symbol: dto.symbol,
      side: dto.side,
      orderType: (dto.orderType ?? 'market') as Position['orderType'],
      triggerPrice: dto.triggerPrice ?? null,
      accountId: dto.accountId,
      userId: ownerId,
      quantity: dto.quantity,
      entryPrice,
      fillPrice: entryPrice,
      leverage: dto.leverage,
      stopLoss: dto.stopLoss ?? null,
      takeProfit: dto.takeProfit ?? null,
      status: 'open',
      closePrice: null,
      realizedPnl: null,
    });

    return this.repo.save(position);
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

  async close(
    id: number,
    dto: ClosePositionDto,
    requester: User,
  ): Promise<Position> {
    const pos = await this.findOwned(id, requester);

    let closePrice = dto.price;
    if (!closePrice) {
      const ticker = await this.lbank.getTicker('btc_usdt');
      closePrice = Number(ticker.price);
    }

    const pnl = PositionService.unrealizedPnl(pos, closePrice);
    pos.closePrice = closePrice;
    pos.realizedPnl = pnl;
    pos.status = 'closed';

    const saved = await this.repo.save(pos);

    // Return margin + PnL back to the account.
    const account = await this.accounts.findOne(pos.accountId, requester);
    const margin = (Number(pos.quantity) * Number(pos.entryPrice)) / pos.leverage;
    const newBalance = Number(account.balance) + margin + pnl;
    await this.accounts.applyBalance(
      account.id,
      newBalance < 0 ? 0 : newBalance,
      requester,
    );

    return saved;
  }
}
