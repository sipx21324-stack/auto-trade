import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  StakeOnChainResult,
  StakingAdapter,
  SyncRewardResult,
  UnstakeOnChainResult,
} from './staking-adapter.interface';

/**
 * Pure ledger staking — no blockchain.
 * Rewards are calculated by the cron using userApr.
 */
@Injectable()
export class OffchainStakingAdapter implements StakingAdapter {
  readonly key = 'offchain' as const;
  readonly asset = 'USDT';
  readonly network = 'offchain';
  private readonly logger = new Logger(OffchainStakingAdapter.name);

  constructor(private readonly config: ConfigService) {}

  isLive(): boolean {
    return false;
  }

  async getNetworkApr(): Promise<number> {
    return 0;
  }

  async stake(params: {
    amount: number;
    positionId: number;
  }): Promise<StakeOnChainResult> {
    this.logger.debug(
      `offchain stake position=#${params.positionId} amount=${params.amount}`,
    );
    return {
      txid: `offchain-stake-${params.positionId}-${Date.now()}`,
      shareAmount: String(params.amount),
      valueAmount: String(params.amount),
    };
  }

  async unstake(params: {
    shareAmount: string;
    amount: number;
    positionId: number;
  }): Promise<UnstakeOnChainResult> {
    return {
      txid: `offchain-unstake-${params.positionId}-${Date.now()}`,
      completed: true,
      returnedAmount: String(params.amount),
    };
  }

  async syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult> {
    const v = String(params.shareAmount);
    return { currentValue: v, networkReward: '0' };
  }
}
