import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SpotHolding } from './spot-holding.entity';
import { SpotService } from './spot.service';
import { SpotController } from './spot.controller';
import { AccountModule } from '../account/account.module';
import { LedgerEntry } from '../account/ledger-entry.entity';
import { ToobitModule } from '../toobit/toobit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([SpotHolding, LedgerEntry]),
    AccountModule,
    ToobitModule,
  ],
  providers: [SpotService],
  controllers: [SpotController],
  exports: [SpotService],
})
export class SpotModule {}
