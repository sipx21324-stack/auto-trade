import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from './account.entity';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
import { Transaction } from './transaction.entity';
import { TransactionService } from './transaction.service';
import { LedgerEntry } from './ledger-entry.entity';
import { LedgerService } from './ledger.service';
import { UserModule } from '../user/user.module';
import { User } from '../user/user.entity';
import { FundingChallenge } from '../funding/funding-challenge.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Account,
      Transaction,
      LedgerEntry,
      User,
      FundingChallenge,
    ]),
    UserModule,
  ],
  controllers: [AccountController],
  providers: [AccountService, TransactionService, LedgerService],
  exports: [AccountService, TransactionService, LedgerService],
})
export class AccountModule {}
