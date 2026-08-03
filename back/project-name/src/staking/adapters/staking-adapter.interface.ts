/**
 * Common interface for staking backends.
 * Off-chain (ledger) and on-chain (validator / liquid staking) share this contract.
 */
export type StakingAdapterKey =
  | 'offchain'
  | 'eth-lido'
  | 'sol-validator'
  | 'usdt-aave'
  | 'btc-aave'
  | 'gold-paxg';

export type StakeOnChainResult = {
  txid: string;
  /** Non-rebasing share units (e.g. Lido shares) attributed to this stake. */
  shareAmount: string;
  /** Current underlying value in asset units right after stake. */
  valueAmount: string;
  raw?: Record<string, unknown>;
};

export type UnstakeOnChainResult = {
  txid: string;
  /** true if funds are already back in hot wallet; false if withdrawal queued. */
  completed: boolean;
  /** Amount of asset returned (or expected) to hot wallet. */
  returnedAmount: string;
  raw?: Record<string, unknown>;
};

export type SyncRewardResult = {
  /** Current on-chain value of the position's shares. */
  currentValue: string;
  /** Growth since last sync (network reward, before platform fee). */
  networkReward: string;
  /** Live network APR estimate if adapter can compute it. */
  networkApr?: number;
};

export interface StakingAdapter {
  readonly key: StakingAdapterKey;
  readonly asset: string;
  readonly network: string;

  /** Whether live chain txs are enabled (vs dry-run ledger-only). */
  isLive(): boolean;

  /** Best-effort network APR % (e.g. 7). */
  getNetworkApr(): Promise<number>;

  stake(params: {
    amount: number;
    positionId: number;
    referral?: string;
  }): Promise<StakeOnChainResult>;

  unstake(params: {
    shareAmount: string;
    amount: number;
    positionId: number;
  }): Promise<UnstakeOnChainResult>;

  /** Read current value of shares held for a position. */
  syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult>;
}
