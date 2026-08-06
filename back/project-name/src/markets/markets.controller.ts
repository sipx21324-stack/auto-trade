import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { BrokerMarketService } from './broker-market.service';
import { CoinInfoService } from './coin-info.service';
import type { PreferredVenue } from './symbol-normalize';

@ApiTags('markets')
@Controller('markets')
export class MarketsController {
  constructor(
    private readonly markets: BrokerMarketService,
    private readonly coins: CoinInfoService,
  ) {}

  @Get('spot')
  @ApiOperation({ summary: 'Public merged spot markets (Toobit+BingX+MEXC)' })
  publicSpot() {
    return this.markets.listPublicSpot();
  }

  @Get('futures')
  @ApiOperation({ summary: 'Public merged futures markets (Toobit+BingX+MEXC)' })
  publicFutures(
    @Query('status') status?: string,
    @Query('assetClass') assetClass?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
  ) {
    return this.markets.listPublicFutures({
      status,
      assetClass,
      q,
      limit: Number(limit ?? 200),
    });
  }
}

@ApiTags('markets-admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'admin')
@Controller('markets/admin')
export class MarketsAdminController {
  constructor(
    private readonly markets: BrokerMarketService,
    private readonly coins: CoinInfoService,
  ) {}

  @Post('sync')
  @ApiOperation({ summary: 'Force sync + merge Toobit, BingX & MEXC catalogs' })
  sync() {
    return this.markets.syncAll();
  }

  @Get('spot')
  @ApiOperation({ summary: 'Admin merged spot catalog' })
  spot() {
    return this.markets.listAdmin('spot');
  }

  @Get('futures')
  @ApiOperation({ summary: 'Admin merged futures catalog' })
  futures() {
    return this.markets.listAdmin('futures');
  }

  @Get('market/:key')
  detail(@Param('key') key: string) {
    return this.markets.getDetail(key);
  }

  @Patch('market/:key')
  update(
    @Param('key') key: string,
    @Body()
    body: {
      displayName?: string | null;
      iconUrl?: string | null;
      shortTagline?: string | null;
      description?: string | null;
      descriptionFa?: string | null;
      descriptionEn?: string | null;
      website?: string | null;
      whitepaperUrl?: string | null;
      twitterUrl?: string | null;
      telegramUrl?: string | null;
      explorerUrl?: string | null;
      coingeckoId?: string | null;
      visible?: boolean;
      adminNote?: string | null;
      preferredVenue?: PreferredVenue;
      syncCoinInfo?: boolean;
      priceTickSize?: number | null;
      pricePrecision?: number | null;
      minTradeQty?: number | null;
      qtyPrecision?: number | null;
      minTradeValue?: number | null;
      maxLeverage?: number | null;
      fundingIntervalHours?: number | null;
      indexPriceSources?: string | null;
    },
  ) {
    return this.markets.updateMarket(key, body);
  }

  @Post('market/:key/sync-fundamentals')
  @ApiOperation({
    summary: 'Admin: sync Coin Info fundamentals from CoinGecko',
  })
  syncFundamentals(@Param('key') key: string) {
    return this.markets.syncCoinFundamentals(key);
  }

  @Post('market/:key/ai-complete')
  @ApiOperation({
    summary: 'Admin: AI-complete coin meta (DeepSeek/OpenRouter) for this market',
  })
  aiCompleteMarket(@Param('key') key: string) {
    return this.markets.aiCompleteMarket(key);
  }

  @Post('market/:key/icon')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Admin: upload market logo (broker_markets)' })
  marketIcon(
    @Param('key') key: string,
    @UploadedFile()
    file: { buffer: Buffer; originalname: string; mimetype?: string },
  ) {
    return this.markets.saveMarketIcon(key, file);
  }

  @Post('market/:key/reload-quotes')
  @ApiOperation({
    summary:
      'Admin: wipe + reload 1h candle/ticker cache from current execution venue',
  })
  reloadQuotes(@Param('key') key: string) {
    return this.markets.reloadQuotesByCanonicalKey(key);
  }

  @Post('futures/enrich-icons')
  @ApiOperation({
    summary:
      'Admin: fill missing/broken futures logos on broker_markets (CoinGecko + AI)',
  })
  enrichFuturesIcons(@Body() body?: { limit?: number; useAi?: boolean }) {
    return this.markets.enrichFuturesIcons({
      limit: body?.limit ?? 40,
      useAi: body?.useAi !== false,
    });
  }

  @Post('taxonomy/rebuild')
  @ApiOperation({
    summary:
      'Admin: rebuild structured market taxonomy on broker_markets + catalog',
  })
  rebuildTaxonomy(@Body() body?: { forceLocked?: boolean }) {
    return this.markets.rebuildTaxonomy({
      forceLocked: Boolean(body?.forceLocked),
    });
  }

  @Post('coins/enrich-icons')
  enrichIcons(@Body() body?: { limit?: number }) {
    return this.coins.enrichMissingIcons(body?.limit ?? 40);
  }

  @Post('coins/ai-complete')
  aiComplete(@Body() body?: { limit?: number; baseAsset?: string }) {
    if (body?.baseAsset) {
      return this.coins.aiComplete(body.baseAsset);
    }
    return this.coins.aiCompleteBatch(body?.limit ?? 15);
  }

  @Post('coins/:base/coingecko')
  coinGecko(@Param('base') base: string) {
    return this.coins.enrichFromCoinGecko(base);
  }

  @Patch('coins/:base')
  patchCoin(
    @Param('base') base: string,
    @Body()
    body: {
      name?: string | null;
      iconUrl?: string | null;
      shortTagline?: string | null;
      description?: string | null;
      descriptionFa?: string | null;
      descriptionEn?: string | null;
      website?: string | null;
      whitepaperUrl?: string | null;
      twitterUrl?: string | null;
      telegramUrl?: string | null;
      explorerUrl?: string | null;
      coingeckoId?: string | null;
      manualLock?: boolean;
    },
  ) {
    return this.coins.upsertManual(base, body);
  }
}
