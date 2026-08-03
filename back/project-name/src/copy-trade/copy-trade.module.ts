import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { AccountModule } from '../account/account.module';
import { PositionModule } from '../position/position.module';
import { User } from '../user/user.entity';
import { Account } from '../account/account.entity';
import { Position } from '../position/position.entity';
import { CopyTradeRequest } from './copy-trade-request.entity';
import { CopySubscription } from './copy-subscription.entity';
import { CopyFill } from './copy-fill.entity';
import { CopyTradeService } from './copy-trade.service';
import { CopyTradeController } from './copy-trade.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CopyTradeRequest,
      CopySubscription,
      CopyFill,
      User,
      Account,
      Position,
    ]),
    AuthModule,
    AccountModule,
    forwardRef(() => PositionModule),
  ],
  controllers: [CopyTradeController],
  providers: [CopyTradeService],
  exports: [CopyTradeService],
})
export class CopyTradeModule {}
