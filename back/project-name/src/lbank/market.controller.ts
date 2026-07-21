import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { LBankService, Ticker } from './lbank.service';

@ApiTags('market')
@Controller('market')
export class MarketController {
  constructor(private readonly lbank: LBankService) {}

  @Get('ws-status')
  @ApiOperation({ summary: 'WebSocket connection diagnostics' })
  getWsStatus() {
    return this.lbank.getWsDiagnostics();
  }

  @Get('ticker/:symbol')
  @ApiOperation({ summary: 'Get 24h ticker for a pair (REST)' })
  @ApiResponse({ status: 200, type: Object })
  getTicker(@Param('symbol') symbol: string): Promise<Ticker> {
    return this.lbank.getTicker(symbol);
  }

  @Get('ticker')
  @ApiOperation({ summary: 'Get 24h ticker (defaults to btc_usdt)' })
  getTickerQuery(@Query('symbol') symbol = "btc_usdt"): Promise<Ticker> {
    return this.lbank.getTicker(symbol);
  }

  @Get('klines/:symbol')
  @ApiOperation({ summary: 'Get historical OHLCV candles (TradingView format)' })
  getKlines(
    @Param('symbol') symbol: string,
    @Query('resolution') resolution = "60",
    @Query('size') size = "200",
    @Query('to') to?: string,
  ) {
    return this.lbank.getKlines(
      symbol,
      resolution,
      parseInt(size, 10) || 200,
      to ? parseInt(to, 10) : undefined,
    );
  }
}
