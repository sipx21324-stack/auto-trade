import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { ExchangeOp } from './exchange-op.entity';
import { HdWalletService } from './hd-wallet.service';
import { TronGridService } from './trongrid.service';
import { EvmRpcService } from './evm-rpc.service';
import { EvmSendService } from './evm-send.service';
import { GasWalletService } from './gas-wallet.service';
import { WalletService } from './wallet.service';
import { ExchangeOpsService } from './exchange-ops.service';
import { TronWatcherService } from './tron-watcher.service';
import { EvmWatcherService } from './evm-watcher.service';
import { WalletController } from './wallet.controller';
import { AccountModule } from '../account/account.module';
import { LBankModule } from '../lbank/lbank.module';
import { ToobitModule } from '../toobit/toobit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DepositAddress,
      WalletDeposit,
      WalletState,
      ExchangeOp,
    ]),
    AccountModule,
    forwardRef(() => LBankModule),
    forwardRef(() => ToobitModule),
  ],
  controllers: [WalletController],
  providers: [
    HdWalletService,
    TronGridService,
    EvmRpcService,
    EvmSendService,
    GasWalletService,
    WalletService,
    ExchangeOpsService,
    TronWatcherService,
    EvmWatcherService,
  ],
  exports: [
    WalletService,
    ExchangeOpsService,
    HdWalletService,
    TronGridService,
    EvmRpcService,
    EvmSendService,
    GasWalletService,
  ],
})
export class WalletModule {}
