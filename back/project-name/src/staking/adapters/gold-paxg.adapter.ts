import {
  Injectable,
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
  SyncRewardResult,
  UnstakeOnChainResult,
} from './staking-adapter.interface';

/** PAX Gold (PAXG) — Ethereum mainnet */
export const PAXG_TOKEN = '0x45804880De22913dAFE098bEd2FFC83a24E68F4e';

const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
];

/**
 * Tokenized gold (PAXG) on-chain custody yield.
 * PAXG is not on Aave V3 mainnet by default — live mode holds PAXG in the
 * staking hot wallet; rewards accrue via configured network APR (same as dry-run sync path).
 */
@Injectable()
export class GoldPaxgAdapter implements StakingAdapter {
  readonly key = 'gold-paxg' as const;
  readonly asset = 'GOLD';
  readonly network = 'ethereum';
  private readonly logger = new Logger(GoldPaxgAdapter.name);
  private readonly decimals = 18;

  constructor(
    private readonly config: ConfigService,
    private readonly hd: HdWalletService,
  ) {}

  isLive(): boolean {
    return (this.config.get<string>('STAKING_ONCHAIN_LIVE') ?? 'false') === 'true';
  }

  private rpcUrl(): string {
    return (
      this.config.get<string>('ETH_RPC_URL') ??
      'https://ethereum.publicnode.com'
    );
  }

  private provider(): JsonRpcProvider {
    return new JsonRpcProvider(this.rpcUrl(), 1);
  }

  private resolveHotWallet(): { address: string; wallet: Wallet } | null {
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
      this.config.get<string>('STAKING_GOLD_PAXG_APR') ?? '2.5',
    );
    return Number.isFinite(configured) && configured > 0 ? configured : 2.5;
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
        `DRY-RUN gold-paxg stake #${params.positionId} amount=${params.amount} GOLD`,
      );
      return {
        txid: `dryrun-gold-paxg-stake-${params.positionId}-${Date.now()}`,
        shareAmount: String(params.amount),
        valueAmount: String(params.amount),
        raw: { dryRun: true, token: PAXG_TOKEN },
      };
    }

    const hot = this.resolveHotWallet();
    if (!hot) {
      throw new ServiceUnavailableException(
        'Staking hot wallet not configured (STAKING_ETH_HOT_PRIVATE_KEY or WALLET_MASTER_SEED)',
      );
    }

    const token = new Contract(PAXG_TOKEN, ERC20_ABI, this.provider());
    const amountWei = parseUnits(String(params.amount), this.decimals);
    const bal = (await token.balanceOf(hot.address)) as bigint;
    if (bal < amountWei) {
      throw new ServiceUnavailableException(
        `Hot wallet PAXG insufficient: have ${formatUnits(bal, this.decimals)}, need ${params.amount}`,
      );
    }

    // Custody: funds already on hot wallet (credited off deposit rails).
    // Record a custody marker txid (no transfer needed if already held).
    this.logger.log(
      `PAXG custody lock ${params.amount} GOLD on ${hot.address} position=#${params.positionId}`,
    );
    return {
      txid: `paxg-custody-${params.positionId}-${Date.now()}`,
      shareAmount: String(params.amount),
      valueAmount: String(params.amount),
      raw: {
        hotWallet: hot.address,
        token: PAXG_TOKEN,
        custody: true,
        onHand: formatUnits(bal, this.decimals),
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
        txid: `dryrun-gold-paxg-unstake-${params.positionId}-${Date.now()}`,
        completed: true,
        returnedAmount: String(params.amount),
        raw: { dryRun: true },
      };
    }
    return {
      txid: `paxg-custody-release-${params.positionId}-${Date.now()}`,
      completed: true,
      returnedAmount: String(params.amount),
      raw: { custody: true, token: PAXG_TOKEN },
    };
  }

  async syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult> {
    return {
      currentValue: String(params.shareAmount),
      networkReward: '0',
      networkApr: await this.getNetworkApr(),
    };
  }
}
