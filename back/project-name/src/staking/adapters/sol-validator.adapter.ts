import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  StakeOnChainResult,
  StakingAdapter,
  SyncRewardResult,
  UnstakeOnChainResult,
} from './staking-adapter.interface';

/**
 * SOL native validator staking — scaffold.
 * Enable by installing @solana/web3.js and setting SOL_RPC_URL +
 * STAKING_SOL_HOT_PRIVATE_KEY + STAKING_SOL_VOTE_ACCOUNT.
 *
 * Until then, dry-run only (fee-split path works; no chain txs).
 */
@Injectable()
export class SolValidatorAdapter implements StakingAdapter {
  readonly key = 'sol-validator' as const;
  readonly asset = 'SOL';
  readonly network = 'solana';
  private readonly logger = new Logger(SolValidatorAdapter.name);

  constructor(private readonly config: ConfigService) {}

  isLive(): boolean {
    return (
      (this.config.get<string>('STAKING_ONCHAIN_LIVE') ?? 'false') === 'true' &&
      (this.config.get<string>('STAKING_SOL_ENABLED') ?? 'false') === 'true'
    );
  }

  async getNetworkApr(): Promise<number> {
    const configured = Number(
      this.config.get<string>('STAKING_SOL_NETWORK_APR') ?? '7',
    );
    return Number.isFinite(configured) && configured > 0 ? configured : 7;
  }

  async stake(params: {
    amount: number;
    positionId: number;
  }): Promise<StakeOnChainResult> {
    if (this.isLive()) {
      throw new ServiceUnavailableException(
        'SOL adapter live mode requires @solana/web3.js integration — not enabled yet',
      );
    }
    this.logger.warn(
      `DRY-RUN sol-validator stake #${params.positionId} amount=${params.amount}`,
    );
    return {
      txid: `dryrun-sol-stake-${params.positionId}-${Date.now()}`,
      shareAmount: String(params.amount),
      valueAmount: String(params.amount),
      raw: { dryRun: true },
    };
  }

  async unstake(params: {
    shareAmount: string;
    amount: number;
    positionId: number;
  }): Promise<UnstakeOnChainResult> {
    if (this.isLive()) {
      throw new ServiceUnavailableException(
        'SOL adapter live mode not enabled yet',
      );
    }
    return {
      txid: `dryrun-sol-unstake-${params.positionId}-${Date.now()}`,
      completed: true,
      returnedAmount: String(params.amount),
      raw: { dryRun: true },
    };
  }

  async syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult> {
    const apr = await this.getNetworkApr();
    return {
      currentValue: params.shareAmount,
      networkReward: '0',
      networkApr: apr,
    };
  }
}
