import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Position } from './position.entity';
import { PositionService } from './position.service';
import { PositionController } from './position.controller';
import { UserModule } from '../user/user.module';
import { AccountModule } from '../account/account.module';
import { ToobitModule } from '../toobit/toobit.module';
import { CopyTradeModule } from '../copy-trade/copy-trade.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Position]),
    UserModule,
    AccountModule,
    forwardRef(() => ToobitModule),
    forwardRef(() => CopyTradeModule),
  ],
  controllers: [PositionController],
  providers: [PositionService],
  exports: [PositionService],
})
export class PositionModule {}
