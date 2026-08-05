import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ToobitService } from './toobit.service';
import { ToobitController } from './toobit.controller';
import { ToobitMarketController } from './toobit-market.controller';
import { ToobitMarketCatalogService } from './toobit-market-catalog.service';
import { ToobitSpotAssetService } from './toobit-spot-asset.service';
import { ToobitMarketStreamService } from './toobit-market-stream.service';
import { ToobitMarketGateway } from './toobit-market.gateway';
import { ToobitFuturesMarket } from './toobit-futures-market.entity';
import { ToobitFuturesTicker } from './toobit-futures-ticker.entity';
import { ToobitCandle } from './toobit-candle.entity';
import { ToobitSpotAsset } from './toobit-spot-asset.entity';
import { WalletModule } from '../wallet/wallet.module';
import { AccountModule } from '../account/account.module';
import { BingxModule } from '../bingx/bingx.module';
import { MarketsModule } from '../markets/markets.module';
import { MexcModule } from '../mexc/mexc.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    forwardRef(() => WalletModule),
    AccountModule,
    BingxModule,
    MexcModule,
    forwardRef(() => MarketsModule),
    forwardRef(() => AiModule),
    TypeOrmModule.forFeature([
      ToobitFuturesMarket,
      ToobitFuturesTicker,
      ToobitCandle,
      ToobitSpotAsset,
    ]),
  ],
  providers: [
    ToobitService,
    ToobitMarketCatalogService,
    ToobitSpotAssetService,
    ToobitMarketStreamService,
    ToobitMarketGateway,
  ],
  controllers: [ToobitController, ToobitMarketController],
  exports: [
    ToobitService,
    ToobitMarketCatalogService,
    ToobitSpotAssetService,
    ToobitMarketStreamService,
    ToobitMarketGateway,
  ],
})
export class ToobitModule {}
