import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { AccountModule } from '../account/account.module';
import { WalletModule } from '../wallet/wallet.module';
import { StakingProduct } from './staking-product.entity';
import { StakingPosition } from './staking-position.entity';
import { StakingReward } from './staking-reward.entity';
import { StakingTransaction } from './staking-transaction.entity';
import { StakingService } from './staking.service';
import { StakingRewardJob } from './staking-reward.job';
import { StakingController } from './staking.controller';
import { OffchainStakingAdapter } from './adapters/offchain.adapter';
import { EthLidoAdapter } from './adapters/eth-lido.adapter';
import { SolValidatorAdapter } from './adapters/sol-validator.adapter';
import { UsdtAaveAdapter } from './adapters/usdt-aave.adapter';
import { BtcAaveAdapter } from './adapters/btc-aave.adapter';
import { GoldPaxgAdapter } from './adapters/gold-paxg.adapter';
import { ValidatorManager } from './adapters/validator-manager.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StakingProduct,
      StakingPosition,
      StakingReward,
      StakingTransaction,
    ]),
    AuthModule,
    AccountModule,
    WalletModule,
  ],
  controllers: [StakingController],
  providers: [
    StakingService,
    StakingRewardJob,
    OffchainStakingAdapter,
    EthLidoAdapter,
    SolValidatorAdapter,
    UsdtAaveAdapter,
    BtcAaveAdapter,
    GoldPaxgAdapter,
    ValidatorManager,
  ],
  exports: [StakingService, ValidatorManager],
})
export class StakingModule {}
