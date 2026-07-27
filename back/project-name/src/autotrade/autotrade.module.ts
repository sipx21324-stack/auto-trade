import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutotradeService } from './autotrade.service';
import { BotBetService } from './bot-bet.service';
import { AutoSubscriptionService } from './auto-subscription.service';
import { RealAutoPrepareService } from './real-auto-prepare.service';
import { AutotradeSignal } from './autotrade-signal.entity';
import { Bet } from './bet.entity';
import { BotBet } from './bot-bet.entity';
import { ProfitHistory } from './profit-history.entity';
import { AutoSubscription } from './auto-subscription.entity';
import { LBankModule } from '../lbank/lbank.module';
import { AccountModule } from '../account/account.module';
import { WalletModule } from '../wallet/wallet.module';
import { ToobitModule } from '../toobit/toobit.module';
import { RedisModule } from '../redis/redis.module';

import { AutotradeController } from './autotrade.controller';
import { BetController } from './bet.controller';
import { BotBetController } from './bot-bet.controller';
import { AutoSubscriptionController } from './auto-subscription.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AutotradeSignal,
      Bet,
      BotBet,
      ProfitHistory,
      AutoSubscription,
    ]),
    LBankModule,
    AccountModule,
    RedisModule,
    forwardRef(() => WalletModule),
    forwardRef(() => ToobitModule),
  ],
  providers: [
    AutotradeService,
    BotBetService,
    AutoSubscriptionService,
    RealAutoPrepareService,
  ],
  controllers: [
    AutotradeController,
    BetController,
    BotBetController,
    AutoSubscriptionController,
  ],
  exports: [AutotradeService, BotBetService, AutoSubscriptionService],
})
export class AutotradeModule {}
