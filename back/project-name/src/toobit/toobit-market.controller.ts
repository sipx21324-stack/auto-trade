import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Query,
  forwardRef,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ToobitService } from './toobit.service';
import { ToobitMarketCatalogService } from './toobit-market-catalog.service';
import { ToobitSpotAssetService } from './toobit-spot-asset.service';
import { BingxService } from '../bingx/bingx.service';
import { MexcService } from '../mexc/mexc.service';
import { BrokerMarketService } from '../markets/broker-market.service';
import {
  isBingxFuturesSymbol,
  normalizeFuturesSymbol,
} from '../markets/futures-symbol';
import type { ExchangeVenue } from '../markets/symbol-normalize';
import { RedisService } from '../redis/redis.service';

/**
 * Public market data (no auth) — chart candles + mark for live PnL.
 * Routes by admin preferredVenue when the symbol is in broker_markets;
 * otherwise falls back to BingX/Toobit heuristics.
 */
@ApiTags('toobit-market')
@Controller('toobit/market')
export class ToobitMarketController {
  constructor(
    private readonly toobit: ToobitService,
    private readonly catalog: ToobitMarketCatalogService,
    private readonly spotAssets: ToobitSpotAssetService,
    private readonly bingx: BingxService,
    private readonly mexc: MexcService,
    private readonly redis: RedisService,
    @Optional()
    @Inject(forwardRef(() => BrokerMarketService))
    private readonly brokers?: BrokerMarketService,
  ) {}

  private quoteSymbol(raw?: string): string {
    return normalizeFuturesSymbol(raw?.trim() || 'BTC-SWAP-USDT');
  }

  private async resolveVenue(raw?: string): Promise<{
    venue: ExchangeVenue | 'auto';
    exchangeSymbol: string;
    displaySymbol: string;
  }> {
    const displaySymbol = this.quoteSymbol(raw);
    const route = await this.brokers
      ?.resolveQuoteRoute(raw?.trim() || displaySymbol)
      .catch(() => null);
    if (route) {
      return {
        venue: route.venue,
        exchangeSymbol: route.exchangeSymbol,
        displaySymbol,
      };
    }
    if (isBingxFuturesSymbol(displaySymbol)) {
      return {
        venue: 'bingx',
        exchangeSymbol: displaySymbol,
        displaySymbol,
      };
    }
    if (displaySymbol.includes('-SWAP-')) {
      return {
        venue: 'toobit',
        exchangeSymbol: displaySymbol,
        displaySymbol,
      };
    }
    return {
      venue: 'auto',
      exchangeSymbol: displaySymbol,
      displaySymbol,
    };
  }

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
  @ApiOperation({ summary: 'Spot/futures ticker 24hr (public)' })
  async ticker(@Query('symbol') symbol?: string) {
    try {
      const raw = symbol?.trim() || 'BTCUSDT';
      if (/^[A-Z0-9]+(USDT|USDC)$/i.test(raw) && !raw.includes('-')) {
        return await this.toobit.getSpotTicker(raw.toUpperCase());
      }
      const route = await this.resolveVenue(raw);
      if (route.venue === 'bingx') {
        return await this.bingx.getSwapTicker(route.exchangeSymbol);
      }
      if (route.venue === 'mexc') {
        return await this.mexc.getContractTicker(route.exchangeSymbol);
      }
      if (route.venue === 'toobit' || route.exchangeSymbol.includes('-SWAP-')) {
        return await this.toobit.getFuturesTicker(route.exchangeSymbol);
      }
      if (isBingxFuturesSymbol(route.exchangeSymbol)) {
        return await this.bingx.getSwapTicker(route.exchangeSymbol);
      }
      return await this.toobit.getSpotTicker(
        raw.replace(/-/g, '').toUpperCase(),
      );
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Market ticker failed',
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
    summary: 'Order book depth — venue-aware (public)',
  })
  async depth(
    @Query('symbol') symbol?: string,
    @Query('limit') limitRaw?: string,
  ) {
    try {
      const route = await this.resolveVenue(symbol);
      const limit = Number(limitRaw ?? 20);
      if (route.venue === 'bingx') {
        return await this.bingx.getDepth(route.exchangeSymbol, limit);
      }
      if (route.venue === 'mexc') {
        // No MEXC depth helper yet — try BingX alias if present via route fallback
        if (isBingxFuturesSymbol(route.displaySymbol)) {
          return await this.bingx.getDepth(route.displaySymbol, limit);
        }
        return {
          symbol: route.exchangeSymbol,
          bids: [],
          asks: [],
          ts: Date.now(),
        };
      }
      return await this.toobit.getSpotDepth(route.exchangeSymbol, limit);
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Market depth failed',
      );
    }
  }

  @Get('trades')
  @ApiOperation({
    summary: 'Recent market trades — venue-aware (public)',
  })
  async trades(
    @Query('symbol') symbol?: string,
    @Query('limit') limitRaw?: string,
  ) {
    try {
      const route = await this.resolveVenue(symbol);
      const limit = Number(limitRaw ?? 40);
      if (route.venue === 'bingx') {
        return await this.bingx.getRecentTrades(route.exchangeSymbol, limit);
      }
      if (route.venue === 'mexc') {
        return { symbol: route.exchangeSymbol, trades: [] };
      }
      return await this.toobit.getRecentTrades(route.exchangeSymbol, limit);
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Market trades failed',
      );
    }
  }

  @Get('mark-price')
  @ApiOperation({ summary: 'Futures mark price — venue-aware (public)' })
  async markPrice(@Query('symbol') symbol?: string) {
    try {
      const route = await this.resolveVenue(symbol);
      // Fast path: Redis live tick
      const cached =
        (await this.redis.getMarketTick(route.displaySymbol)) ||
        (await this.redis.getMarketTick(route.exchangeSymbol));
      if (cached && (cached.mark > 0 || cached.last > 0)) {
        const age = Date.now() - (cached.ts || 0);
        if (age < 15_000) {
          return {
            symbol: route.displaySymbol,
            price: String(cached.mark || cached.last),
            venue: route.venue,
            source: 'redis',
          };
        }
      }

      let price = 0;
      if (route.venue === 'bingx') {
        price = await this.bingx.getMarkPrice(route.exchangeSymbol);
      } else if (route.venue === 'mexc') {
        const t = await this.mexc.getContractTicker(route.exchangeSymbol);
        price = t.last;
      } else if (route.venue === 'toobit') {
        price = await this.toobit.getMarkPrice(route.exchangeSymbol);
      } else if (isBingxFuturesSymbol(route.exchangeSymbol)) {
        price = await this.bingx.getMarkPrice(route.exchangeSymbol);
      } else {
        price = await this.toobit.getMarkPrice(route.exchangeSymbol);
      }
      if (price > 0) {
        void this.redis.setMarketTickAliases(
          [route.displaySymbol, route.exchangeSymbol],
          { mark: price, last: price, venue: String(route.venue) },
        );
      }
      return {
        symbol: route.displaySymbol,
        price: String(price),
        venue: route.venue,
        source: 'rest',
      };
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Mark price failed',
      );
    }
  }

  @Get('funding-rate')
  @ApiOperation({ summary: 'Futures funding rate (public)' })
  async fundingRate(@Query('symbol') symbol?: string) {
    try {
      const route = await this.resolveVenue(symbol);
      if (route.venue === 'bingx' || route.venue === 'mexc') {
        return {
          symbol: route.displaySymbol,
          rate: 0,
          period: '8H',
          nextFundingTime: null,
        };
      }
      return await this.toobit.getFundingRate(route.exchangeSymbol);
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Toobit funding rate failed',
      );
    }
  }

  @Get('klines')
  @ApiOperation({ summary: 'Futures klines — venue-aware (public)' })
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

    const route = await this.resolveVenue(symbol);
    const lim = Number.isFinite(limit) ? limit : 500;
    const cacheSym = route.displaySymbol || route.exchangeSymbol;

    // Hot path: serve recent successful fetch (TradingView hammers getBars)
    if (endMs == null) {
      const cached = await this.redis.getCachedKlines(cacheSym, iv, lim);
      if (cached?.length) {
        return { bars: cached, interval: iv, venue: 'cache' };
      }
    }

    const live = async () => {
      if (route.venue === 'bingx') {
        return {
          bars: await this.bingx.getKlines({
            symbol: route.exchangeSymbol,
            interval: iv,
            limit: lim,
            endTime: endMs,
          }),
          venue: 'bingx' as const,
        };
      }
      if (route.venue === 'mexc') {
        return {
          bars: await this.mexc.getKlines({
            symbol: route.exchangeSymbol,
            interval: iv,
            limit: lim,
          }),
          venue: 'mexc' as const,
        };
      }
      if (
        route.venue === 'toobit' ||
        route.exchangeSymbol.includes('-SWAP-')
      ) {
        return {
          bars: await this.toobit.getKlines({
            symbol: route.exchangeSymbol,
            interval: iv,
            limit: lim,
            endTime: endMs,
          }),
          venue: 'toobit' as const,
        };
      }
      if (isBingxFuturesSymbol(route.exchangeSymbol)) {
        return {
          bars: await this.bingx.getKlines({
            symbol: route.exchangeSymbol,
            interval: iv,
            limit: lim,
            endTime: endMs,
          }),
          venue: 'bingx' as const,
        };
      }
      return {
        bars: await this.toobit.getKlines({
          symbol: route.exchangeSymbol,
          interval: iv,
          limit: lim,
          endTime: endMs,
        }),
        venue: 'toobit' as const,
      };
    };

    try {
      const { bars, venue } = await live();
      if (bars.length && endMs == null) {
        void this.redis.setCachedKlines(cacheSym, iv, lim, bars, 60);
      }
      return { bars, interval: iv, venue };
    } catch (e) {
      // BingX TradFi (USDJPY etc.) often rate-limits — fall back to Redis then DB
      const soft = await this.redis.getCachedKlines(cacheSym, iv, lim);
      if (soft?.length) {
        return { bars: soft, interval: iv, venue: 'cache' };
      }
      const dbBars = await this.catalog.getDbKlines({
        symbol: cacheSym,
        interval: iv,
        limit: lim,
        endTime: endMs,
      });
      if (dbBars.length) {
        return { bars: dbBars, interval: iv, venue: 'db' };
      }
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Market klines failed',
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
