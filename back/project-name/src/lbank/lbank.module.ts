import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LBankService } from './lbank.service';
import { MarketController } from './market.controller';
import { MarketGateway } from './market.gateway';
import { Candle } from './candle.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Candle])],
  providers: [LBankService, MarketGateway],
  controllers: [MarketController],
  exports: [LBankService, MarketGateway],
})
export class LBankModule {}
