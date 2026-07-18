import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QuantController } from './quant.controller';
import { QuantService } from './quant.service';
import { QuantSnapshotEntity } from './quant-snapshot.entity';
import { LBankModule } from '../lbank/lbank.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([QuantSnapshotEntity]),
    LBankModule,
  ],
  controllers: [QuantController],
  providers: [QuantService],
  exports: [QuantService],
})
export class QuantModule {}