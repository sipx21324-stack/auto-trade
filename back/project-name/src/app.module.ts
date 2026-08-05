import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health.controller';
import { RoleModule } from './role/role.module';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { LBankModule } from './lbank/lbank.module';
import { ToobitModule } from './toobit/toobit.module';
import { SpotModule } from './spot/spot.module';
import { AccountModule } from './account/account.module';
import { WalletModule } from './wallet/wallet.module';
import { NobitexModule } from './nobitex/nobitex.module';
import { BitpinModule } from './bitpin/bitpin.module';
import { PositionModule } from './position/position.module';
import { AutotradeModule } from './autotrade/autotrade.module';
import { QuantModule } from './quant/quant.module';
import { AiModule } from './ai/ai.module';
import { SupportModule } from './support/support.module';
import { FundingModule } from './funding/funding.module';
import { CopyTradeModule } from './copy-trade/copy-trade.module';
import { StakingModule } from './staking/staking.module';
import { RedisModule } from './redis/redis.module';
import { DerafeedModule } from './v2/derafeed/derafeed.module';
import { TelegramModule } from './telegram/telegram.module';
import { NotificationModule } from './notification/notification.module';
import { BulletChatModule } from './bullet-chat/bullet-chat.module';
import { MarketsModule } from './markets/markets.module';
import { NewsModule } from './news/news.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { WorkspaceModule } from './workspace/workspace.module';
import { LeanModule } from './lean/lean.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { ScannerModule } from './scanner/scanner.module';
import { AiStrategyModule } from './ai-strategy/ai-strategy.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    RedisModule,
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST ?? 'localhost',
      port: parseInt(process.env.POSTGRES_PORT ?? '5432', 10),
      username: process.env.POSTGRES_USER ?? 'autotrade',
      password: process.env.POSTGRES_PASSWORD ?? 'autotrade',
      database: process.env.POSTGRES_DB ?? 'autotrade',
      autoLoadEntities: true,
      synchronize: true,
    }),
    RoleModule,
    UserModule,
    TelegramModule,
    NotificationModule,
    AuthModule,
    LBankModule,
    ToobitModule,
    SpotModule,
    AccountModule,
    WalletModule,
    NobitexModule,
    BitpinModule,
    PositionModule,
    AutotradeModule,
    QuantModule,
    AiModule,
    LeanModule,
    MarketplaceModule,
    ScannerModule,
    AiStrategyModule,
    SupportModule,
    FundingModule,
    CopyTradeModule,
    StakingModule,
    DerafeedModule,
    BulletChatModule,
    MarketsModule,
    NewsModule,
    IntelligenceModule,
    WorkspaceModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
