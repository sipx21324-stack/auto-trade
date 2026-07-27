import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ToobitService } from './toobit.service';

/**
 * Public Toobit market data (no auth) — chart candles + mark for live PnL.
 * Kept separate from admin ToobitController so guards stay on trading ops.
 */
@ApiTags('toobit-market')
@Controller('toobit/market')
export class ToobitMarketController {
  constructor(private readonly toobit: ToobitService) {}

  @Get('mark-price')
  @ApiOperation({ summary: 'Toobit futures mark price (public)' })
  async markPrice(@Query('symbol') symbol?: string) {
    const price = await this.toobit.getMarkPrice(
      symbol?.trim() || 'BTC-SWAP-USDT',
    );
    return { symbol: symbol?.trim() || 'BTC-SWAP-USDT', price: String(price) };
  }

  @Get('klines')
  @ApiOperation({ summary: 'Toobit futures klines (public)' })
  async klines(
    @Query('symbol') symbol?: string,
    @Query('interval') interval?: string,
    @Query('resolution') resolution?: string,
    @Query('limit') limitRaw?: string,
    @Query('to') toRaw?: string,
    @Query('endTime') endTimeRaw?: string,
  ) {
    const iv = this.mapInterval(interval || resolution || '5m');
    const limit = Number(limitRaw ?? 500);
    const endTime = Number(endTimeRaw ?? toRaw ?? 0) || undefined;
    // TradingView `to` is often seconds — Toobit wants ms
    const endMs =
      endTime != null && endTime > 0
        ? endTime < 1e12
          ? endTime * 1000
          : endTime
        : undefined;

    try {
      const bars = await this.toobit.getKlines({
        symbol: symbol?.trim() || 'BTC-SWAP-USDT',
        interval: iv,
        limit: Number.isFinite(limit) ? limit : 500,
        endTime: endMs,
      });
      return { bars, interval: iv };
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit klines failed',
      );
    }
  }

  private mapInterval(raw: string): string {
    const r = String(raw || '5m').trim();
    const map: Record<string, string> = {
      '1': '1m',
      '3': '3m',
      '5': '5m',
      '15': '15m',
      '30': '30m',
      '60': '1h',
      '120': '2h',
      '240': '4h',
      '1D': '1d',
      D: '1d',
      '1W': '1w',
      W: '1w',
      '1m': '1m',
      '5m': '5m',
      '15m': '15m',
      '30m': '30m',
      '1h': '1h',
      '2h': '2h',
      '4h': '4h',
      '1d': '1d',
      '1w': '1w',
    };
    return map[r] ?? (r.endsWith('m') || r.endsWith('h') || r.endsWith('d') ? r : '5m');
  }
}
