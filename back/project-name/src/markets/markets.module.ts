import { Module, forwardRef, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BingxModule } from '../bingx/bingx.module';
import { MexcModule } from '../mexc/mexc.module';
import { ToobitModule } from '../toobit/toobit.module';
import { AiModule } from '../ai/ai.module';
import { BrokerMarket } from './broker-market.entity';
import { CoinInfo } from './coin-info.entity';
import { BrokerMarketService } from './broker-market.service';
import { CoinInfoService } from './coin-info.service';
import {
  MarketsAdminController,
  MarketsController,
} from './markets.controller';
import { ToobitCandle } from '../toobit/toobit-candle.entity';
import { ToobitFuturesTicker } from '../toobit/toobit-futures-ticker.entity';
import { ToobitFuturesMarket } from '../toobit/toobit-futures-market.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BrokerMarket,
      CoinInfo,
      ToobitCandle,
      ToobitFuturesTicker,
      ToobitFuturesMarket,
    ]),
    BingxModule,
    MexcModule,
    forwardRef(() => ToobitModule),
    forwardRef(() => AiModule),
  ],
  providers: [BrokerMarketService, CoinInfoService],
  controllers: [MarketsController, MarketsAdminController],
  exports: [BrokerMarketService, CoinInfoService],
})
export class MarketsModule implements OnModuleInit {
  private readonly logger = new Logger(MarketsModule.name);

  constructor(private readonly markets: BrokerMarketService) {}

  onModuleInit() {
    setTimeout(() => {
      void this.markets.syncAll().catch((e) =>
        this.logger.warn(
          `Initial broker market sync failed: ${(e as Error).message}`,
        ),
      );
    }, 6_000);
  }
}
