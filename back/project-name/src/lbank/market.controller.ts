import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LBankService, Ticker } from './lbank.service';
import {
  MARKET_SYMBOLS,
  resolveMarketSymbolId,
  findMarketSymbol,
  pricescaleFor,
} from './market-symbols';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('market')
@Controller('market')
export class MarketController {
  constructor(private readonly lbank: LBankService) {}

  @Get('ws-status')
  @ApiOperation({ summary: 'WebSocket connection diagnostics' })
  getWsStatus() {
    return this.lbank.getWsDiagnostics();
  }

  @Get('symbols')
  @ApiOperation({
    summary: 'Chart instruments (LBank spot) — crypto + gold (PAXG)',
  })
  listSymbols() {
    return {
      source: 'lbank',
      default: 'btc_usdt',
      symbols: MARKET_SYMBOLS.map((s) => ({
        id: s.id,
        ticker: s.ticker,
        base: s.base,
        quote: s.quote,
        name: s.name,
        assetClass: s.assetClass,
        short: s.short,
        priceDecimals: s.priceDecimals,
        pricescale: pricescaleFor(s),
      })),
    };
  }

  @Get('ticker/:symbol')
  @ApiOperation({ summary: 'Get 24h ticker for a pair (REST)' })
  @ApiResponse({ status: 200, type: Object })
  getTicker(@Param('symbol') symbol: string): Promise<Ticker> {
    return this.lbank.getTicker(resolveMarketSymbolId(this.lbank.sanitizeSymbol(symbol)));
  }

  @Get('ticker')
  @ApiOperation({ summary: 'Get 24h ticker (defaults to btc_usdt)' })
  getTickerQuery(@Query('symbol') symbol = 'btc_usdt'): Promise<Ticker> {
    return this.lbank.getTicker(
      resolveMarketSymbolId(this.lbank.sanitizeSymbol(symbol)),
    );
  }

  @Get('klines/:symbol')
  @ApiOperation({
    summary: 'Historical OHLCV candles normalized for TradingView charts',
  })
  async getKlines(
    @Param('symbol') symbol: string,
    @Query('resolution') resolution = '60',
    @Query('size') size = '200',
    @Query('to') to?: string,
  ) {
    const id = resolveMarketSymbolId(this.lbank.sanitizeSymbol(symbol));
    const meta = findMarketSymbol(id);
    const res = resolution || '60';
    const bars = await this.lbank.getKlines(
      id,
      res,
      parseInt(size, 10) || 200,
      to ? parseInt(to, 10) : undefined,
    );
    return {
      symbol: id,
      ticker: meta?.ticker ?? id.toUpperCase().replace('_', '/'),
      resolution: res,
      priceDecimals: meta?.priceDecimals ?? 2,
      count: bars.length,
      bars: this.lbank.normalizeChartBars(bars),
    };
  }

  @Get('admin/lbank-spot')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: LBank spot USDT balance' })
  async adminSpotBalance() {
    return this.lbank.getSpotUsdt();
  }

  /**
   * Admin live spot market order on LBank.
   * buy  → spend `amount` USDT (buy_market quote)
   * sell → sell `amount` BTC (sell_market base)
   */
  @Post('admin/lbank-order')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: LBank spot market buy/sell (force)' })
  async adminLbankOrder(
    @Body()
    body: {
      symbol?: string;
      side?: 'buy' | 'sell';
      amount?: number | string;
    },
  ) {
    const side = body.side === 'sell' ? 'sell' : 'buy';
    const symbol = resolveMarketSymbolId(
      this.lbank.sanitizeSymbol(body.symbol ?? 'btc_usdt'),
    );
    const amount = Number(body.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }
    const order = await this.lbank.placeMarketOrder(symbol, side, amount, {
      force: true,
    });
    if (!order) {
      throw new BadRequestException('LBank order failed — see server logs');
    }
    return { ok: true, symbol, side, amount, order };
  }
}
