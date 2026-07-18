import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Position } from './position.entity';
import { PositionService } from './position.service';
import { PositionController } from './position.controller';
import { UserModule } from '../user/user.module';
import { AccountModule } from '../account/account.module';
import { LBankModule } from '../lbank/lbank.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Position]),
    UserModule,
    AccountModule,
    LBankModule,
  ],
  controllers: [PositionController],
  providers: [PositionService],
  exports: [PositionService],
})
export class PositionModule {}
