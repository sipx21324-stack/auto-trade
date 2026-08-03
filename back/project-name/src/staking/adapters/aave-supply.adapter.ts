import {
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Contract,
  JsonRpcProvider,
  Wallet,
  formatUnits,
  parseUnits,
} from 'ethers';
import { HdWalletService } from '../../wallet/hd-wallet.service';
import type {
  StakeOnChainResult,
  StakingAdapter,
  StakingAdapterKey,
  SyncRewardResult,
  UnstakeOnChainResult,
} from './staking-adapter.interface';

/** Aave V3 Pool — Ethereum mainnet */
export const AAVE_V3_POOL = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';

const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
];

const POOL_ABI = [
  'function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)',
  'function withdraw(address asset, uint256 amount, address to) returns (uint256)',
  'function getReserveNormalizedIncome(address asset) view returns (uint256)',
];

const RAY = 10n ** 27n;

/**
 * Aave V3 ERC-20 supply adapter (USDT / WBTC / …).
 * Dry-run by default; live when STAKING_ONCHAIN_LIVE=true.
 * shareAmount = scaled aToken units (non-rebasing); value = scaled * liquidityIndex / RAY.
 */
export abstract class AaveSupplyAdapter implements StakingAdapter {
  abstract readonly key: StakingAdapterKey;
  abstract readonly asset: string;
  readonly network = 'ethereum';

  protected abstract readonly tokenAddress: string;
  protected abstract readonly decimals: number;
  protected abstract readonly defaultApr: number;
  protected abstract readonly aprEnvKey: string;

  protected readonly logger: Logger;

  constructor(
    protected readonly config: ConfigService,
    protected readonly hd: HdWalletService,
    loggerContext: string,
  ) {
    this.logger = new Logger(loggerContext);
  }

  isLive(): boolean {
    return (this.config.get<string>('STAKING_ONCHAIN_LIVE') ?? 'false') === 'true';
  }

  protected rpcUrl(): string {
    return (
      this.config.get<string>('ETH_RPC_URL') ??
      'https://ethereum.publicnode.com'
    );
  }

  protected provider(): JsonRpcProvider {
    return new JsonRpcProvider(this.rpcUrl(), 1);
  }

  protected resolveHotWallet(): { address: string; wallet: Wallet } | null {
    const raw = this.config.get<string>('STAKING_ETH_HOT_PRIVATE_KEY')?.trim();
    const provider = this.provider();
    if (raw) {
      const pk = raw.startsWith('0x') ? raw : `0x${raw}`;
      const wallet = new Wallet(pk, provider);
      return { address: wallet.address.toLowerCase(), wallet };
    }
    const seed = this.config.get<string>('WALLET_MASTER_SEED')?.trim();
    if (!seed) return null;
    const index = parseInt(
      this.config.get<string>('STAKING_ETH_HOT_HD_INDEX') ?? '999100',
      10,
    );
    const derived = this.hd.deriveForNetwork(seed, 'erc20', index);
    const pk = derived.privateKey.startsWith('0x')
      ? derived.privateKey
      : `0x${derived.privateKey}`;
    const wallet = new Wallet(pk, provider);
    return { address: wallet.address.toLowerCase(), wallet };
  }

  async getNetworkApr(): Promise<number> {
    const configured = Number(
      this.config.get<string>(this.aprEnvKey) ?? String(this.defaultApr),
    );
    return Number.isFinite(configured) && configured > 0
      ? configured
      : this.defaultApr;
  }

  async stake(params: {
    amount: number;
    positionId: number;
  }): Promise<StakeOnChainResult> {
    if (!(params.amount > 0)) {
      throw new ServiceUnavailableException('Invalid stake amount');
    }

    if (!this.isLive()) {
      this.logger.warn(
        `DRY-RUN ${this.key} stake #${params.positionId} amount=${params.amount} ${this.asset}`,
      );
      return {
        txid: `dryrun-${this.key}-stake-${params.positionId}-${Date.now()}`,
        shareAmount: String(params.amount),
        valueAmount: String(params.amount),
        raw: { dryRun: true },
      };
    }

    const hot = this.resolveHotWallet();
    if (!hot) {
      throw new ServiceUnavailableException(
        'Staking hot wallet not configured (STAKING_ETH_HOT_PRIVATE_KEY or WALLET_MASTER_SEED)',
      );
    }

    const token = new Contract(this.tokenAddress, ERC20_ABI, hot.wallet);
    const pool = new Contract(AAVE_V3_POOL, POOL_ABI, hot.wallet);
    const amountWei = parseUnits(String(params.amount), this.decimals);

    const bal = (await token.balanceOf(hot.address)) as bigint;
    if (bal < amountWei) {
      throw new ServiceUnavailableException(
        `Hot wallet ${this.asset} insufficient: have ${formatUnits(bal, this.decimals)}, need ${params.amount}`,
      );
    }

    const incomeBefore = (await pool.getReserveNormalizedIncome(
      this.tokenAddress,
    )) as bigint;

    const allowance = (await token.allowance(
      hot.address,
      AAVE_V3_POOL,
    )) as bigint;
    if (allowance < amountWei) {
      const txA = await token.approve(AAVE_V3_POOL, amountWei);
      await txA.wait();
    }

    this.logger.log(
      `Aave supply ${params.amount} ${this.asset} from ${hot.address} position=#${params.positionId}`,
    );
    const tx = await pool.supply(this.tokenAddress, amountWei, hot.address, 0);
    const receipt = await tx.wait();
    const txid: string = receipt?.hash ?? tx.hash;

    const incomeAfter = (await pool.getReserveNormalizedIncome(
      this.tokenAddress,
    )) as bigint;
    // scaled ≈ amount * RAY / index (use after-index)
    const index = incomeAfter > 0n ? incomeAfter : incomeBefore;
    const scaled =
      index > 0n ? (amountWei * RAY) / index : amountWei;

    return {
      txid,
      shareAmount: scaled.toString(),
      valueAmount: formatUnits(amountWei, this.decimals),
      raw: {
        hotWallet: hot.address,
        token: this.tokenAddress,
        pool: AAVE_V3_POOL,
        index: index.toString(),
      },
    };
  }

  async unstake(params: {
    shareAmount: string;
    amount: number;
    positionId: number;
  }): Promise<UnstakeOnChainResult> {
    if (!this.isLive()) {
      return {
        txid: `dryrun-${this.key}-unstake-${params.positionId}-${Date.now()}`,
        completed: true,
        returnedAmount: String(params.amount),
        raw: { dryRun: true },
      };
    }

    const hot = this.resolveHotWallet();
    if (!hot) {
      throw new ServiceUnavailableException('Staking hot wallet not configured');
    }

    const pool = new Contract(AAVE_V3_POOL, POOL_ABI, hot.wallet);
    const amountWei = parseUnits(String(params.amount), this.decimals);

    this.logger.log(
      `Aave withdraw ${params.amount} ${this.asset} position=#${params.positionId}`,
    );
    const tx = await pool.withdraw(
      this.tokenAddress,
      amountWei,
      hot.address,
    );
    const receipt = await tx.wait();
    const txid: string = receipt?.hash ?? tx.hash;

    return {
      txid,
      completed: true,
      returnedAmount: String(params.amount),
      raw: { pool: AAVE_V3_POOL },
    };
  }

  async syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult> {
    const apr = await this.getNetworkApr();
    if (!this.isLive()) {
      return {
        currentValue: String(params.shareAmount),
        networkReward: '0',
        networkApr: apr,
      };
    }

    try {
      const pool = new Contract(AAVE_V3_POOL, POOL_ABI, this.provider());
      const index = (await pool.getReserveNormalizedIncome(
        this.tokenAddress,
      )) as bigint;
      const scaled = BigInt(params.shareAmount);
      const underlying = (scaled * index) / RAY;
      return {
        currentValue: formatUnits(underlying, this.decimals),
        networkReward: '0',
        networkApr: apr,
      };
    } catch (err) {
      this.logger.warn(`syncValue ${this.key}: ${(err as Error).message}`);
      return {
        currentValue: String(params.shareAmount),
        networkReward: '0',
        networkApr: apr,
      };
    }
  }
}
