import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from './account.entity';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
import { Transaction } from './transaction.entity';
import { TransactionService } from './transaction.service';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Account, Transaction]),
    UserModule,
  ],
  controllers: [AccountController],
  providers: [AccountService, TransactionService],
  exports: [AccountService, TransactionService],
})
export class AccountModule {}
