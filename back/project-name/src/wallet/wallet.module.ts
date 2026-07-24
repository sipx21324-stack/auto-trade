import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { HdWalletService } from './hd-wallet.service';
import { TronGridService } from './trongrid.service';
import { EvmRpcService } from './evm-rpc.service';
import { WalletService } from './wallet.service';
import { TronWatcherService } from './tron-watcher.service';
import { EvmWatcherService } from './evm-watcher.service';
import { WalletController } from './wallet.controller';
import { AccountModule } from '../account/account.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([DepositAddress, WalletDeposit, WalletState]),
    AccountModule,
  ],
  controllers: [WalletController],
  providers: [
    HdWalletService,
    TronGridService,
    EvmRpcService,
    WalletService,
    TronWatcherService,
    EvmWatcherService,
  ],
  exports: [WalletService, HdWalletService, TronGridService, EvmRpcService],
})
export class WalletModule {}
