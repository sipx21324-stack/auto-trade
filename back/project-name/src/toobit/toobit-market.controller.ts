import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ToobitService } from './toobit.service';
import { ToobitMarketCatalogService } from './toobit-market-catalog.service';
import { ToobitSpotAssetService } from './toobit-spot-asset.service';

/**
 * Public Toobit market data (no auth) — chart candles + mark for live PnL.
 * Kept separate from admin ToobitController so guards stay on trading ops.
 */
@ApiTags('toobit-market')
@Controller('toobit/market')
export class ToobitMarketController {
  constructor(
    private readonly toobit: ToobitService,
    private readonly catalog: ToobitMarketCatalogService,
    private readonly spotAssets: ToobitSpotAssetService,
  ) {}

  @Get('spot')
  @ApiOperation({
    summary: 'Public Toobit spot symbol list with logos / display names',
  })
  async spotMarkets() {
    try {
      return await this.spotAssets.listMerged({ publicOnly: true });
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit spot markets failed',
      );
    }
  }

  @Get('futures')
  @ApiOperation({
    summary: 'Public futures contract list (DB cache, live fallback)',
  })
  async futures(
    @Query('status') status?: string,
    @Query('assetClass') assetClass?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
  ) {
    try {
      return await this.catalog.getOverview({
        status: status ?? 'TRADING',
        assetClass,
        q,
        limit: Number(limitRaw ?? 200),
      });
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit futures list failed',
      );
    }
  }

  @Get('overview')
  @ApiOperation({
    summary: 'Markets overview with prices + sparklines (public)',
  })
  async overview(
    @Query('status') status?: string,
    @Query('assetClass') assetClass?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
  ) {
    return this.futures(status, assetClass, q, limitRaw);
  }

  @Get('futures/:symbol')
  @ApiOperation({
    summary: 'Public futures market detail (visible markets only)',
  })
  async futuresDetail(@Param('symbol') symbol: string) {
    try {
      return await this.catalog.getPublicFuturesDetail(symbol);
    } catch (e) {
      if (e instanceof NotFoundException) throw e;
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Futures market detail failed',
      );
    }
  }

  @Get('ticker')
  @ApiOperation({ summary: 'Toobit spot/futures ticker 24hr (public)' })
  async ticker(@Query('symbol') symbol?: string) {
    try {
      return await this.toobit.getSpotTicker(symbol?.trim() || 'BTCUSDT');
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit spot ticker failed',
      );
    }
  }

  @Get('tickers')
  @ApiOperation({ summary: 'All 24hr tickers bulk (public)' })
  async tickers() {
    try {
      return { tickers: await this.toobit.getTickers24hBulk() };
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit bulk ticker failed',
      );
    }
  }

  @Get('depth')
  @ApiOperation({
    summary: 'Toobit order book depth — spot or futures (public)',
  })
  async depth(
    @Query('symbol') symbol?: string,
    @Query('limit') limitRaw?: string,
  ) {
    try {
      return await this.toobit.getSpotDepth(
        symbol?.trim() || 'BTC-SWAP-USDT',
        Number(limitRaw ?? 20),
      );
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit depth failed',
      );
    }
  }

  @Get('mark-price')
  @ApiOperation({ summary: 'Toobit futures mark price (public)' })
  async markPrice(@Query('symbol') symbol?: string) {
    const price = await this.toobit.getMarkPrice(
      symbol?.trim() || 'BTC-SWAP-USDT',
    );
    return { symbol: symbol?.trim() || 'BTC-SWAP-USDT', price: String(price) };
  }

  @Get('funding-rate')
  @ApiOperation({ summary: 'Toobit futures funding rate (public)' })
  async fundingRate(@Query('symbol') symbol?: string) {
    try {
      return await this.toobit.getFundingRate(
        symbol?.trim() || 'BTC-SWAP-USDT',
      );
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit funding rate failed',
      );
    }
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
      '360': '6h',
      '720': '12h',
      '1D': '1d',
      D: '1d',
      '1W': '1w',
      W: '1w',
      '1M': '1M',
      '1m': '1m',
      '5m': '5m',
      '15m': '15m',
      '30m': '30m',
      '1h': '1h',
      '2h': '2h',
      '4h': '4h',
      '6h': '6h',
      '12h': '12h',
      '1d': '1d',
      '1w': '1w',
    };
    return (
      map[r] ??
      (r.endsWith('m') || r.endsWith('h') || r.endsWith('d') ? r : '5m')
    );
  }
}
