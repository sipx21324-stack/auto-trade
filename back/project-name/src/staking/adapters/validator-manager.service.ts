import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OffchainStakingAdapter } from './offchain.adapter';
import { EthLidoAdapter } from './eth-lido.adapter';
import { SolValidatorAdapter } from './sol-validator.adapter';
import { UsdtAaveAdapter } from './usdt-aave.adapter';
import { BtcAaveAdapter } from './btc-aave.adapter';
import { GoldPaxgAdapter } from './gold-paxg.adapter';
import type {
  StakingAdapter,
  StakingAdapterKey,
} from './staking-adapter.interface';

/**
 * Routes staking ops to the correct chain adapter.
 *
 *   product.adapterKey → adapter
 */
@Injectable()
export class ValidatorManager {
  private readonly logger = new Logger(ValidatorManager.name);
  private readonly byKey: Map<StakingAdapterKey, StakingAdapter>;

  constructor(
    offchain: OffchainStakingAdapter,
    ethLido: EthLidoAdapter,
    sol: SolValidatorAdapter,
    usdtAave: UsdtAaveAdapter,
    btcAave: BtcAaveAdapter,
    goldPaxg: GoldPaxgAdapter,
  ) {
    this.byKey = new Map<StakingAdapterKey, StakingAdapter>();
    this.byKey.set('offchain', offchain);
    this.byKey.set('eth-lido', ethLido);
    this.byKey.set('sol-validator', sol);
    this.byKey.set('usdt-aave', usdtAave);
    this.byKey.set('btc-aave', btcAave);
    this.byKey.set('gold-paxg', goldPaxg);
    this.logger.log(
      `Adapters ready: ${[...this.byKey.keys()].join(', ')}`,
    );
  }

  get(key: string | null | undefined): StakingAdapter {
    const k = (key ?? 'offchain') as StakingAdapterKey;
    const adapter = this.byKey.get(k);
    if (!adapter) {
      throw new NotFoundException(`Unknown staking adapter: ${k}`);
    }
    return adapter;
  }

  list() {
    return [...this.byKey.values()].map((a) => ({
      key: a.key,
      asset: a.asset,
      network: a.network,
      live: a.isLive(),
    }));
  }
}

/** Split network rewards between user and platform. */
export function splitReward(
  networkReward: number,
  platformFeeBps: number,
): { userReward: number; platformFee: number } {
  if (!(networkReward > 0)) return { userReward: 0, platformFee: 0 };
  const bps = Math.min(10_000, Math.max(0, platformFeeBps));
  const platformFee = (networkReward * bps) / 10_000;
  const userReward = networkReward - platformFee;
  return { userReward, platformFee };
}

/** Display user APR from network APR and fee bps. */
export function userAprFromNetwork(
  networkApr: number,
  platformFeeBps: number,
): number {
  const bps = Math.min(10_000, Math.max(0, platformFeeBps));
  return networkApr * (1 - bps / 10_000);
}
