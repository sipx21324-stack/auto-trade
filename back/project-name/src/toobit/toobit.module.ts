import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ToobitService } from './toobit.service';
import { ToobitController } from './toobit.controller';
import { ToobitMarketController } from './toobit-market.controller';
import { ToobitMarketCatalogService } from './toobit-market-catalog.service';
import { ToobitSpotAssetService } from './toobit-spot-asset.service';
import { ToobitFuturesMarket } from './toobit-futures-market.entity';
import { ToobitFuturesTicker } from './toobit-futures-ticker.entity';
import { ToobitCandle } from './toobit-candle.entity';
import { ToobitSpotAsset } from './toobit-spot-asset.entity';
import { WalletModule } from '../wallet/wallet.module';
import { AccountModule } from '../account/account.module';

@Module({
  imports: [
    forwardRef(() => WalletModule),
    AccountModule,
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
  ],
  controllers: [ToobitController, ToobitMarketController],
  exports: [ToobitService, ToobitMarketCatalogService, ToobitSpotAssetService],
})
export class ToobitModule {}
