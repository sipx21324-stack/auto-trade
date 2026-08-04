import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Account } from '../account/account.entity';
import { Position } from '../position/position.entity';
import { Bet } from '../autotrade/bet.entity';
import { BotBet } from '../autotrade/bot-bet.entity';
import { IntelligenceController } from './intelligence.controller';
import { IntelligenceService } from './intelligence.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Account, Position, Bet, BotBet]),
    AuthModule,
  ],
  controllers: [IntelligenceController],
  providers: [IntelligenceService],
  exports: [IntelligenceService],
})
export class IntelligenceModule {}
