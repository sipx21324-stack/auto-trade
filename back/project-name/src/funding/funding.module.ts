import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { AccountModule } from '../account/account.module';
import { PositionModule } from '../position/position.module';
import { User } from '../user/user.entity';
import { FundingChallenge } from './funding-challenge.entity';
import { FundingService } from './funding.service';
import { FundingSyncService } from './funding-sync.service';
import { FundingController } from './funding.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([FundingChallenge, User]),
    AuthModule,
    AccountModule,
    PositionModule,
  ],
  controllers: [FundingController],
  providers: [FundingService, FundingSyncService],
  exports: [FundingService],
})
export class FundingModule {}
