import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DerafeedService } from './derafeed.service';

@ApiTags('derafeed')
@Controller('v2/derafeed')
export class DerafeedController {
  constructor(private readonly derafeed: DerafeedService) {}

  @Get('config')
  @ApiOperation({ summary: 'TradingView UDF config (supported_resolutions, etc.)' })
  getConfig() {
    return {
      supported_resolutions: this.derafeed.getSupportedResolutions(),
      supports_groupes: false,
      supports_marks: false,
      supports_search: false,
      supports_timescale_marks: false,
    };
  }

  @Get('symbols')
  @ApiOperation({ summary: 'Symbol info by ticker name' })
  getSymbol(@Query('symbol') symbol = 'BTCUSDT') {
    return this.derafeed.getSymbolInfo(symbol);
  }

  @Get('history')
  @ApiOperation({ summary: 'Historical klines (TradingView UDF /history endpoint)' })
  async getHistory(
    @Query('symbol') symbol = 'BTCUSDT',
    @Query('resolution') resolution = '5',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('countback') countback?: string,
  ) {
    const limit = countback ? parseInt(countback, 10) || 300 : 300;
    const endTime = to ? parseInt(to, 10) : undefined;

    try {
      const bars = await this.derafeed.getKlines(symbol, resolution, limit, endTime);

      // TradingView UDF response format
      return {
        s: 'ok',
        t: bars.map((b) => Math.floor(b.time / 1000)),
        o: bars.map((b) => b.open),
        h: bars.map((b) => b.high),
        l: bars.map((b) => b.low),
        c: bars.map((b) => b.close),
        v: bars.map((b) => b.volume),
      };
    } catch (err) {
      return { s: 'error', errmsg: String(err) };
    }
  }

  @Get('klines/:symbol')
  @ApiOperation({ summary: 'Raw kline data for a symbol' })
  async getKlines(
    @Param('symbol') symbol: string,
    @Query('resolution') resolution = '5',
    @Query('size') size = '30',
    @Query('to') to?: string,
  ) {
    const endTime = to ? parseInt(to, 10) : undefined;
    return this.derafeed.getKlines(
      symbol,
      resolution,
      parseInt(size, 10) || 30,
      endTime,
    );
  }

  @Get('status')
  @ApiOperation({ summary: 'WebSocket connection + price diagnostics' })
  getStatus() {
    return this.derafeed.getWsStatus();
  }
}