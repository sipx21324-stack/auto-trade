import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SpotHolding } from './spot-holding.entity';
import { AccountService } from '../account/account.service';
import { LedgerService } from '../account/ledger.service';
import { LedgerEntry } from '../account/ledger-entry.entity';
import { ToobitService } from '../toobit/toobit.service';
import { ToobitConfig } from '../toobit/toobit.config';
import { User } from '../user/user.entity';
import { Account } from '../account/account.entity';

/** Featured receive assets for convert widget / wallet chips. */
export const SPOT_RECEIVE_ASSETS = ['BTC', 'ETH', 'SOL', 'XRP', 'TRX'] as const;
export type SpotReceiveAsset = (typeof SPOT_RECEIVE_ASSETS)[number];

const MIN_PAY_USDT = 1;
const MAX_PAY_USDT = 50_000;
/** Any Toobit spot base quoted in USDT (desk + convert). */
const BASE_ASSET_RE = /^[A-Z0-9]{2,20}$/;

@Injectable()
export class SpotService {
  private readonly logger = new Logger(SpotService.name);

  constructor(
    @InjectRepository(SpotHolding)
    private readonly holdings: Repository<SpotHolding>,
    @InjectRepository(LedgerEntry)
    private readonly ledgerRepo: Repository<LedgerEntry>,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
    private readonly toobit: ToobitService,
    private readonly dataSource: DataSource,
  ) {}

  private symbolFor(asset: string): string {
    return `${asset.toUpperCase()}USDT`;
  }

  /** Normalize base asset ticker (BTC, ETH, …) — not limited to featured five. */
  private assertBaseAsset(raw: string): string {
    const a = String(raw ?? '')
      .trim()
      .toUpperCase()
      .replace(/\/USDT$/i, '')
      .replace(/USDT$/i, '');
    if (!BASE_ASSET_RE.test(a) || a === 'USDT') {
      throw new BadRequestException('Invalid spot base asset');
    }
    return a;
  }

  async listHoldings(accountId: number, requester: User) {
    await this.accounts.findOne(accountId, requester);
    const rows = await this.holdings.find({
      where: { accountId },
      order: { asset: 'ASC' },
    });
    const map = new Map(
      rows.map((r) => [r.asset.toUpperCase(), Number(r.amount) || 0]),
    );
    // Always include supported spot assets (even 0) so wallet UI can list them
    const assets = new Set<string>([
      ...SPOT_RECEIVE_ASSETS,
      ...map.keys(),
    ]);
    return [...assets]
      .sort()
      .map((asset) => ({
        asset,
        amount: map.get(asset) ?? 0,
      }));
  }

  async quote(params: {
    payAsset?: string;
    receiveAsset: string;
    payAmount?: number;
    receiveAmount?: number;
  }) {
    const receive = this.assertBaseAsset(params.receiveAsset);
    const payAsset = String(params.payAsset ?? 'USDT').toUpperCase();
    if (payAsset !== 'USDT') {
      throw new BadRequestException('Currently only pay with USDT (account assets)');
    }
    const ticker = await this.toobit.getSpotTicker(this.symbolFor(receive));
    const price = ticker.ask > 0 ? ticker.ask : ticker.last;
    if (!(price > 0)) {
      throw new BadRequestException(`No price for ${receive}/USDT`);
    }

    let payAmount = Number(params.payAmount);
    let receiveAmount = Number(params.receiveAmount);

    if (Number.isFinite(payAmount) && payAmount > 0) {
      receiveAmount = payAmount / price;
    } else if (Number.isFinite(receiveAmount) && receiveAmount > 0) {
      payAmount = receiveAmount * price;
    } else {
      payAmount = 0;
      receiveAmount = 0;
    }

    return {
      payAsset: 'USDT',
      receiveAsset: receive,
      symbol: ticker.symbol,
      price,
      bid: ticker.bid,
      ask: ticker.ask,
      change24hPct: ticker.change24hPct,
      payAmount: Number.isFinite(payAmount) ? payAmount : 0,
      receiveAmount: Number.isFinite(receiveAmount) ? receiveAmount : 0,
      minPay: MIN_PAY_USDT,
      maxPay: MAX_PAY_USDT,
      rateLabel: `1 ${receive} ≈ ${price.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT`,
    };
  }

  async convertBuy(
    requester: User,
    body: {
      accountId?: number;
      payAmount: number;
      receiveAsset: string;
    },
  ) {
    const receive = this.assertBaseAsset(body.receiveAsset);
    const payAmount = Number(body.payAmount);
    if (!(payAmount >= MIN_PAY_USDT)) {
      throw new BadRequestException(`Minimum pay is ${MIN_PAY_USDT} USDT`);
    }
    if (payAmount > MAX_PAY_USDT) {
      throw new BadRequestException(`Maximum pay is ${MAX_PAY_USDT} USDT`);
    }

    const account = await this.resolveAccount(requester, body.accountId);
    if (account.type === 'real') {
      await this.accounts.assertRealTradingAllowed(account.userId, requester);
    }

    const available = Number(account.balance);
    if (available < payAmount) {
      throw new BadRequestException(
        `Insufficient assets: ${available.toFixed(2)} USDT available`,
      );
    }

    const symbol = this.symbolFor(receive);
    let executedBase = 0;
    let executedQuote = payAmount;
    let orderId: string | null = null;
    let mode: 'demo_sim' | 'live_toobit' | 'real_sim' = 'demo_sim';
    let fillPrice = 0;

    if (account.type === 'real' && ToobitConfig.liveOrdersEnabled) {
      mode = 'live_toobit';
      const before = await this.toobit.getSpotAsset(receive);
      const order = await this.toobit.placeSpotMarketOrder({
        symbol,
        side: 'BUY',
        quantity: payAmount,
      });
      orderId = order.orderId;
      const quoteFilled = Number(order.cummulativeQuoteQty);
      if (quoteFilled > 0) executedQuote = quoteFilled;
      const baseFilled = Number(order.executedQty);
      if (baseFilled > 0) {
        executedBase = baseFilled;
      } else {
        // Fallback: delta on master balance (some responses omit executedQty briefly)
        await new Promise((r) => setTimeout(r, 400));
        const after = await this.toobit.getSpotAsset(receive);
        executedBase = Math.max(0, after.free - before.free);
      }
      if (!(executedBase > 0)) {
        const ticker = await this.toobit.getSpotTicker(symbol);
        const px = ticker.ask || ticker.last;
        executedBase = px > 0 ? executedQuote / px : 0;
      }
      fillPrice = executedBase > 0 ? executedQuote / executedBase : 0;
    } else {
      mode = account.type === 'demo' ? 'demo_sim' : 'real_sim';
      const ticker = await this.toobit.getSpotTicker(symbol);
      fillPrice = ticker.ask > 0 ? ticker.ask : ticker.last;
      if (!(fillPrice > 0)) {
        throw new BadRequestException(`No price for ${symbol}`);
      }
      executedBase = payAmount / fillPrice;
      executedQuote = payAmount;
    }

    if (!(executedBase > 0)) {
      throw new BadRequestException('Convert failed: zero fill');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const accRepo = manager.getRepository(Account);
      const holdRepo = manager.getRepository(SpotHolding);
      const acc = await accRepo.findOne({ where: { id: account.id } });
      if (!acc) throw new NotFoundException('Account not found');
      const bal = Number(acc.balance);
      if (bal < executedQuote) {
        throw new BadRequestException('Insufficient assets');
      }
      acc.balance = bal - executedQuote;
      await accRepo.save(acc);

      let holding = await holdRepo.findOne({
        where: { accountId: acc.id, asset: receive },
      });
      if (!holding) {
        holding = holdRepo.create({
          accountId: acc.id,
          asset: receive,
          amount: 0,
        });
      }
      holding.amount = Number(holding.amount) + executedBase;
      await holdRepo.save(holding);

      return {
        accountId: acc.id,
        balanceAfter: Number(acc.balance),
        holdingAmount: Number(holding.amount),
      };
    });

    try {
      await this.ledger.post({
        type: 'spot_buy',
        direction: 'debit',
        amount: executedQuote,
        accountId: result.accountId,
        userId: account.userId,
        currency: 'USDT',
        balanceAfter: result.balanceAfter,
        externalTxId: orderId,
        refTable: 'spot_holdings',
        meta: {
          venue: 'toobit',
          mode,
          symbol,
          receiveAsset: receive,
          receiveAmount: executedBase,
          fillPrice,
          orderId,
        },
      });
    } catch (err) {
      this.logger.warn(`ledger spot_buy failed: ${String(err)}`);
    }

    return {
      ok: true,
      mode,
      symbol,
      payAsset: 'USDT',
      payAmount: executedQuote,
      receiveAsset: receive,
      receiveAmount: executedBase,
      fillPrice,
      orderId,
      balanceUsdt: result.balanceAfter,
      holding: { asset: receive, amount: result.holdingAmount },
    };
  }

  async convertSell(
    requester: User,
    body: {
      accountId?: number;
      sellAmount: number;
      sellAsset: string;
    },
  ) {
    const sellAsset = this.assertBaseAsset(body.sellAsset);
    const sellAmount = Number(body.sellAmount);
    if (!(sellAmount > 0)) {
      throw new BadRequestException('sellAmount must be > 0');
    }

    const account = await this.resolveAccount(requester, body.accountId);
    if (account.type === 'real') {
      await this.accounts.assertRealTradingAllowed(account.userId, requester);
    }

    const holding = await this.holdings.findOne({
      where: { accountId: account.id, asset: sellAsset },
    });
    const have = Number(holding?.amount ?? 0);
    if (have < sellAmount) {
      throw new BadRequestException(
        `Insufficient ${sellAsset}: ${have} available`,
      );
    }

    const symbol = this.symbolFor(sellAsset);
    let creditUsdt = 0;
    let orderId: string | null = null;
    let mode: 'demo_sim' | 'live_toobit' | 'real_sim' = 'demo_sim';
    let fillPrice = 0;

    if (account.type === 'real' && ToobitConfig.liveOrdersEnabled) {
      mode = 'live_toobit';
      const order = await this.toobit.placeSpotMarketOrder({
        symbol,
        side: 'SELL',
        quantity: sellAmount,
      });
      orderId = order.orderId;
      const quote = Number(order.cummulativeQuoteQty);
      if (quote > 0) {
        creditUsdt = quote;
      } else {
        const ticker = await this.toobit.getSpotTicker(symbol);
        fillPrice = ticker.bid || ticker.last;
        creditUsdt = sellAmount * fillPrice;
      }
      fillPrice = sellAmount > 0 ? creditUsdt / sellAmount : 0;
    } else {
      mode = account.type === 'demo' ? 'demo_sim' : 'real_sim';
      const ticker = await this.toobit.getSpotTicker(symbol);
      fillPrice = ticker.bid > 0 ? ticker.bid : ticker.last;
      if (!(fillPrice > 0)) {
        throw new BadRequestException(`No price for ${symbol}`);
      }
      creditUsdt = sellAmount * fillPrice;
    }

    if (!(creditUsdt > 0)) {
      throw new BadRequestException('Sell failed: zero proceeds');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const accRepo = manager.getRepository(Account);
      const holdRepo = manager.getRepository(SpotHolding);
      const hold = await holdRepo.findOne({
        where: { accountId: account.id, asset: sellAsset },
      });
      if (!hold || Number(hold.amount) < sellAmount) {
        throw new BadRequestException(`Insufficient ${sellAsset}`);
      }
      hold.amount = Number(hold.amount) - sellAmount;
      await holdRepo.save(hold);

      const acc = await accRepo.findOne({ where: { id: account.id } });
      if (!acc) throw new NotFoundException('Account not found');
      acc.balance = Number(acc.balance) + creditUsdt;
      await accRepo.save(acc);

      return {
        accountId: acc.id,
        balanceAfter: Number(acc.balance),
        holdingAmount: Number(hold.amount),
      };
    });

    try {
      await this.ledger.post({
        type: 'spot_sell',
        direction: 'credit',
        amount: creditUsdt,
        accountId: result.accountId,
        userId: account.userId,
        currency: 'USDT',
        balanceAfter: result.balanceAfter,
        externalTxId: orderId,
        refTable: 'spot_holdings',
        meta: {
          venue: 'toobit',
          mode,
          symbol,
          sellAsset,
          sellAmount,
          fillPrice,
          orderId,
        },
      });
    } catch (err) {
      this.logger.warn(`ledger spot_sell failed: ${String(err)}`);
    }

    return {
      ok: true,
      mode,
      symbol,
      sellAsset,
      sellAmount,
      receiveAsset: 'USDT',
      receiveAmount: creditUsdt,
      fillPrice,
      orderId,
      balanceUsdt: result.balanceAfter,
      holding: { asset: sellAsset, amount: result.holdingAmount },
    };
  }

  private async resolveAccount(
    requester: User,
    accountId?: number,
  ): Promise<Account> {
    if (accountId != null && Number(accountId) > 0) {
      return this.accounts.findOne(Number(accountId), requester);
    }
    const active = await this.accounts.findUserActiveAccount(requester.id);
    if (!active) {
      throw new ForbiddenException('No active trading account');
    }
    return active;
  }

  /** Admin: all non-zero spot holdings with account / user context. */
  async adminListHoldings(): Promise<
    Array<{
      id: number;
      accountId: number;
      userId: number;
      asset: string;
      amount: number;
      accountLabel: string | null;
      accountType: string | null;
      userEmail: string | null;
      userName: string | null;
      updatedAt: Date;
    }>
  > {
    const rows = await this.holdings
      .createQueryBuilder('h')
      .innerJoinAndSelect('h.account', 'a')
      .leftJoinAndSelect('a.user', 'u')
      .where('h.amount > 0')
      .orderBy('h.updatedAt', 'DESC')
      .getMany();

    return rows.map((h) => ({
      id: h.id,
      accountId: h.accountId,
      userId: h.account?.userId ?? 0,
      asset: String(h.asset ?? '').toUpperCase(),
      amount: Number(h.amount) || 0,
      accountLabel: h.account?.label ?? null,
      accountType: h.account?.type ?? null,
      userEmail: h.account?.user?.email ?? null,
      userName: h.account?.user?.name ?? null,
      updatedAt: h.updatedAt,
    }));
  }

  /** Admin: recent spot_buy / spot_sell ledger rows. */
  async adminListTrades(limit = 200): Promise<
    Array<{
      id: number;
      type: string;
      direction: string;
      amount: number;
      currency: string;
      status: string;
      accountId: number;
      userId: number;
      symbol: string | null;
      baseAsset: string | null;
      fillPrice: number | null;
      baseAmount: number | null;
      meta: Record<string, unknown> | null;
      createdAt: Date;
    }>
  > {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const rows = await this.ledgerRepo
      .createQueryBuilder('e')
      .where(`e.type IN ('spot_buy', 'spot_sell')`)
      .orderBy('e.createdAt', 'DESC')
      .take(take)
      .getMany();

    return rows.map((e) => {
      const meta = (e.meta ?? {}) as Record<string, unknown>;
      const baseAsset = String(
        meta.receiveAsset ?? meta.sellAsset ?? '',
      ).toUpperCase() || null;
      const fillPrice = Number(meta.fillPrice);
      const baseAmount = Number(
        meta.receiveAmount ?? meta.sellAmount ?? 0,
      );
      return {
        id: e.id,
        type: e.type,
        direction: e.direction,
        amount: Number(e.amount) || 0,
        currency: e.currency,
        status: e.status,
        accountId: e.accountId,
        userId: e.userId,
        symbol: meta.symbol != null ? String(meta.symbol) : null,
        baseAsset,
        fillPrice: Number.isFinite(fillPrice) && fillPrice > 0 ? fillPrice : null,
        baseAmount:
          Number.isFinite(baseAmount) && baseAmount > 0 ? baseAmount : null,
        meta,
        createdAt: e.createdAt,
      };
    });
  }
}
