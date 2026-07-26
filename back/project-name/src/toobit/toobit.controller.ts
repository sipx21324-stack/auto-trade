import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ToobitService } from './toobit.service';
import { ExchangeOpsService } from '../wallet/exchange-ops.service';
import { AccountService } from '../account/account.service';

@ApiTags('toobit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'admin')
@Controller('toobit')
export class ToobitController {
  constructor(
    private readonly toobit: ToobitService,
    private readonly exchangeOps: ExchangeOpsService,
    private readonly accounts: AccountService,
  ) {}

  private async resolveAccount(accountId?: number | null) {
    if (accountId == null || !(Number(accountId) > 0)) return null;
    try {
      return await this.accounts.findById(Number(accountId));
    } catch {
      return null;
    }
  }

  @Get('admin/spot')
  @ApiOperation({ summary: 'Admin: Toobit spot USDT balance' })
  spot() {
    return this.toobit.getSpotUsdt();
  }

  @Get('admin/futures')
  @ApiOperation({ summary: 'Admin: Toobit USDT-M futures balance' })
  futures() {
    return this.toobit.getFuturesUsdt();
  }

  @Get('admin/futures/positions')
  @ApiOperation({ summary: 'Admin: Toobit open futures positions' })
  futuresPositions(@Query('symbol') symbol?: string) {
    return this.toobit.getFuturesPositions(symbol || 'BTC-SWAP-USDT');
  }

  @Get('admin/futures/leverage')
  @ApiOperation({ summary: 'Admin: current futures leverage for symbol' })
  futuresLeverage(@Query('symbol') symbol?: string) {
    return this.toobit.getFuturesLeverage(symbol || 'BTC-SWAP-USDT');
  }

  @Post('admin/futures/leverage')
  @ApiOperation({ summary: 'Admin: set futures leverage' })
  setFuturesLeverage(
    @Body() body: { symbol?: string; leverage?: number | string },
  ) {
    const leverage = Number(body.leverage);
    if (!(leverage >= 1)) {
      throw new BadRequestException('leverage must be >= 1');
    }
    return this.toobit.setFuturesLeverage({
      symbol: body.symbol,
      leverage,
    });
  }

  @Get('admin/deposit-address')
  @ApiOperation({ summary: 'Admin: Toobit USDT deposit address' })
  depositAddress(@Query('network') network?: string) {
    const net =
      network === 'erc20' || network === 'trc20' ? network : 'bep20';
    return this.toobit.getDepositAddress('USDT', net);
  }

  @Get('admin/usdt-chains')
  @ApiOperation({ summary: 'Admin: public USDT chain types on Toobit' })
  usdtChains() {
    return this.toobit.getUsdtChains();
  }

  @Post('admin/transfer')
  @ApiOperation({
    summary: 'Admin: transfer USDT between spot (MAIN) and futures',
  })
  async transfer(
    @Body()
    body: {
      direction?: 'spot_to_futures' | 'futures_to_spot';
      amount?: number | string;
      accountId?: number;
    },
  ) {
    const direction =
      body.direction === 'futures_to_spot'
        ? 'futures_to_spot'
        : 'spot_to_futures';
    const amount = Number(body.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }
    const result = await this.toobit.transferSpotFutures({ direction, amount });
    const account = await this.resolveAccount(body.accountId);
    await this.exchangeOps.record({
      venue: 'toobit',
      op: 'spot_futures',
      accountId: account?.id ?? null,
      userId: account?.userId ?? null,
      amount,
      status: 'submitted',
      meta: { direction, raw: result },
    });
    return result;
  }

  /**
   * buy  → quantity = USDT to spend
   * sell → quantity = BTC amount
   */
  @Post('admin/order')
  @ApiOperation({ summary: 'Admin: Toobit spot market buy/sell BTCUSDT' })
  order(
    @Body()
    body: {
      side?: 'buy' | 'sell' | 'BUY' | 'SELL';
      amount?: number | string;
      symbol?: string;
    },
  ) {
    const sideRaw = String(body.side ?? 'buy').toUpperCase();
    const side = sideRaw === 'SELL' ? 'SELL' : 'BUY';
    const amount = Number(body.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }
    return this.toobit.placeSpotMarketOrder({
      symbol: body.symbol ?? 'BTCUSDT',
      side,
      quantity: amount,
    });
  }

  @Post('admin/futures/order')
  @ApiOperation({
    summary:
      'Admin: Toobit USDT-M futures market open (long/short) with leverage',
  })
  async futuresOrder(
    @Body()
    body: {
      side?: 'long' | 'short' | 'LONG' | 'SHORT' | 'buy' | 'sell';
      marginUsdt?: number | string;
      amount?: number | string;
      leverage?: number | string;
      symbol?: string;
      accountId?: number;
      betId?: number;
    },
  ) {
    const sideRaw = String(body.side ?? 'long').toLowerCase();
    const side =
      sideRaw === 'short' || sideRaw === 'sell' ? 'short' : 'long';
    const marginUsdt = Number(body.marginUsdt ?? body.amount);
    const leverage = Number(body.leverage ?? 5);
    if (!(marginUsdt > 0)) {
      throw new BadRequestException('marginUsdt must be > 0');
    }
    if (!(leverage >= 1)) {
      throw new BadRequestException('leverage must be >= 1');
    }
    const result = await this.toobit.placeFuturesMarketOrder({
      side,
      marginUsdt,
      leverage,
      symbol: body.symbol,
    });
    const account = await this.resolveAccount(body.accountId);
    await this.exchangeOps.record({
      venue: 'toobit',
      op: 'futures_open',
      accountId: account?.id ?? null,
      userId: account?.userId ?? null,
      betId: body.betId ?? null,
      amount: marginUsdt,
      leverage,
      side: result.side,
      notional: result.notionalUsdt,
      externalId: result.orderId,
      status: 'filled',
      meta: {
        symbol: result.symbol,
        quantity: result.quantity,
        markPrice: result.markPrice,
        status: result.status,
      },
    });
    return result;
  }

  @Post('admin/futures/close')
  @ApiOperation({ summary: 'Admin: flash-close a Toobit futures position' })
  async futuresClose(
    @Body()
    body: {
      side?: 'LONG' | 'SHORT' | 'long' | 'short';
      symbol?: string;
      accountId?: number;
      betId?: number;
      realizedPnl?: number;
    },
  ) {
    const sideRaw = String(body.side ?? '').toUpperCase();
    if (sideRaw !== 'LONG' && sideRaw !== 'SHORT') {
      throw new BadRequestException('side must be LONG or SHORT');
    }
    const result = await this.toobit.flashClosePosition({
      side: sideRaw,
      symbol: body.symbol,
    });
    const account = await this.resolveAccount(body.accountId);
    await this.exchangeOps.record({
      venue: 'toobit',
      op: 'futures_close',
      accountId: account?.id ?? null,
      userId: account?.userId ?? null,
      betId: body.betId ?? null,
      side: result.side,
      externalId: result.orderId,
      status: 'filled',
      realizedPnl:
        body.realizedPnl != null ? Number(body.realizedPnl) : null,
      meta: { symbol: result.symbol, raw: result.raw },
    });
    return result;
  }
}
