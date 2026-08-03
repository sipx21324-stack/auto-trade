import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { ExchangeOp } from './exchange-op.entity';
import { WalletTomanPayment } from './wallet-toman-payment.entity';
import { HdWalletService } from './hd-wallet.service';
import { TronGridService } from './trongrid.service';
import { EvmRpcService } from './evm-rpc.service';
import { EvmSendService } from './evm-send.service';
import { GasWalletService } from './gas-wallet.service';
import { WalletService } from './wallet.service';
import { ExchangeOpsService } from './exchange-ops.service';
import { WalletTomanChargeService } from './wallet-toman-charge.service';
import { TronWatcherService } from './tron-watcher.service';
import { EvmWatcherService } from './evm-watcher.service';
import { WalletController } from './wallet.controller';
import { WalletTomanController } from './wallet-toman.controller';
import { AccountModule } from '../account/account.module';
import { LBankModule } from '../lbank/lbank.module';
import { ToobitModule } from '../toobit/toobit.module';
import { NobitexModule } from '../nobitex/nobitex.module';
import { BitpinModule } from '../bitpin/bitpin.module';
import { User } from '../user/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DepositAddress,
      WalletDeposit,
      WalletState,
      ExchangeOp,
      WalletTomanPayment,
      User,
    ]),
    AccountModule,
    BitpinModule,
    NobitexModule,
    forwardRef(() => LBankModule),
    forwardRef(() => ToobitModule),
  ],
  controllers: [WalletController, WalletTomanController],
  providers: [
    HdWalletService,
    TronGridService,
    EvmRpcService,
    EvmSendService,
    GasWalletService,
    WalletService,
    ExchangeOpsService,
    WalletTomanChargeService,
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
    WalletTomanChargeService,
  ],
})
export class WalletModule {}
