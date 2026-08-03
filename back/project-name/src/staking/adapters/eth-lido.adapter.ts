import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Contract, JsonRpcProvider, Wallet, formatEther, parseEther } from 'ethers';
import { HdWalletService } from '../../wallet/hd-wallet.service';
import type {
  StakeOnChainResult,
  StakingAdapter,
  SyncRewardResult,
  UnstakeOnChainResult,
} from './staking-adapter.interface';

/** Lido stETH (mainnet) */
export const LIDO_STETH = '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84';

/** Lido Withdrawal Queue (mainnet) */
export const LIDO_WITHDRAWAL_QUEUE =
  '0x889edC2eDab5f40e902b864aD4d7AdE8E412F9B1';

const LIDO_ABI = [
  'function submit(address _referral) payable returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
  'function sharesOf(address) view returns (uint256)',
  'function getPooledEthByShares(uint256) view returns (uint256)',
  'function getSharesByPooledEth(uint256) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
];

const WITHDRAWAL_ABI = [
  'function requestWithdrawals(uint256[] _amounts, address _owner) returns (uint256[])',
];

/**
 * ETH → Lido liquid staking adapter.
 *
 * Live mode (`STAKING_ONCHAIN_LIVE=true` + hot wallet key):
 *   sends real ETH to Lido submit(), tracks stETH shares.
 *
 * Dry-run (default): simulates stake and accrues via networkApr formula
 *   so the fee-split path can be tested without mainnet funds.
 */
@Injectable()
export class EthLidoAdapter implements StakingAdapter {
  readonly key = 'eth-lido' as const;
  readonly asset = 'ETH';
  readonly network = 'ethereum';
  private readonly logger = new Logger(EthLidoAdapter.name);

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

  /**
   * Hot wallet for staking ops.
   * Prefer STAKING_ETH_HOT_PRIVATE_KEY, else derive from WALLET_MASTER_SEED
   * at STAKING_ETH_HOT_HD_INDEX (default 999100).
   */
  resolveHotWallet(): { address: string; wallet: Wallet } | null {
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

  async getHotWalletAddress(): Promise<string | null> {
    return this.resolveHotWallet()?.address ?? null;
  }

  async getNetworkApr(): Promise<number> {
    const configured = Number(
      this.config.get<string>('STAKING_ETH_LIDO_APR') ?? '3.5',
    );
    return Number.isFinite(configured) && configured > 0 ? configured : 3.5;
  }

  async getHotBalances(): Promise<{
    eth: string;
    stEth: string;
    shares: string;
    address: string | null;
  }> {
    const hot = this.resolveHotWallet();
    if (!hot) {
      return { eth: '0', stEth: '0', shares: '0', address: null };
    }
    const provider = this.provider();
    const lido = new Contract(LIDO_STETH, LIDO_ABI, provider);
    const [ethBal, stEth, shares] = await Promise.all([
      provider.getBalance(hot.address),
      lido.balanceOf(hot.address) as Promise<bigint>,
      lido.sharesOf(hot.address) as Promise<bigint>,
    ]);
    return {
      address: hot.address,
      eth: formatEther(ethBal),
      stEth: formatEther(stEth),
      shares: shares.toString(),
    };
  }

  async stake(params: {
    amount: number;
    positionId: number;
    referral?: string;
  }): Promise<StakeOnChainResult> {
    if (!(params.amount > 0)) {
      throw new ServiceUnavailableException('Invalid stake amount');
    }

    if (!this.isLive()) {
      this.logger.warn(
        `DRY-RUN eth-lido stake #${params.positionId} amount=${params.amount} ETH (set STAKING_ONCHAIN_LIVE=true for mainnet)`,
      );
      return {
        txid: `dryrun-lido-stake-${params.positionId}-${Date.now()}`,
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

    const provider = this.provider();
    const ethBal = await provider.getBalance(hot.address);
    const need = parseEther(String(params.amount));
    // leave some ETH for gas
    const gasReserve = parseEther('0.005');
    if (ethBal < need + gasReserve) {
      throw new ServiceUnavailableException(
        `Hot wallet ETH insufficient: have ${formatEther(ethBal)}, need ${params.amount} + gas`,
      );
    }

    const lido = new Contract(LIDO_STETH, LIDO_ABI, hot.wallet);
    const sharesBefore = (await lido.sharesOf(hot.address)) as bigint;

    const referral =
      params.referral ??
      this.config.get<string>('STAKING_LIDO_REFERRAL') ??
      '0x0000000000000000000000000000000000000000';

    this.logger.log(
      `Lido submit ${params.amount} ETH from ${hot.address} position=#${params.positionId}`,
    );
    const tx = await lido.submit(referral, { value: need });
    const receipt = await tx.wait();
    const txid: string = receipt?.hash ?? tx.hash;

    const sharesAfter = (await lido.sharesOf(hot.address)) as bigint;
    const gained = sharesAfter - sharesBefore;
    const value = (await lido.getPooledEthByShares(gained)) as bigint;

    return {
      txid,
      shareAmount: gained.toString(),
      valueAmount: formatEther(value),
      raw: {
        hotWallet: hot.address,
        sharesBefore: sharesBefore.toString(),
        sharesAfter: sharesAfter.toString(),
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
        txid: `dryrun-lido-unstake-${params.positionId}-${Date.now()}`,
        completed: true,
        returnedAmount: String(params.amount),
        raw: { dryRun: true },
      };
    }

    const hot = this.resolveHotWallet();
    if (!hot) {
      throw new ServiceUnavailableException('Staking hot wallet not configured');
    }

    const lido = new Contract(LIDO_STETH, LIDO_ABI, hot.wallet);
    const shares = BigInt(params.shareAmount);
    const ethAmount = (await lido.getPooledEthByShares(shares)) as bigint;

    // Approve + request withdrawal (Lido queue — funds arrive after finalization)
    const queue = new Contract(
      LIDO_WITHDRAWAL_QUEUE,
      WITHDRAWAL_ABI,
      hot.wallet,
    );

    // Convert shares → stETH amount for requestWithdrawals (uses stETH amounts)
    const stEthAmount = ethAmount; // 1:1 accounting via pooled ETH
    const approveTx = await lido.approve(LIDO_WITHDRAWAL_QUEUE, stEthAmount);
    await approveTx.wait();

    const reqTx = await queue.requestWithdrawals([stEthAmount], hot.address);
    const receipt = await reqTx.wait();

    return {
      txid: receipt?.hash ?? reqTx.hash,
      completed: false,
      returnedAmount: formatEther(stEthAmount),
      raw: { queued: true, shares: params.shareAmount },
    };
  }

  async syncValue(params: {
    shareAmount: string;
  }): Promise<SyncRewardResult> {
    const shares = BigInt(params.shareAmount || '0');
    if (shares === 0n) {
      return { currentValue: '0', networkReward: '0' };
    }

    // Even in dry-run, if we have fake decimal shares, treat as 1:1 ETH
    if (!this.isLive() || params.shareAmount.includes('.')) {
      const apr = await this.getNetworkApr();
      return {
        currentValue: params.shareAmount,
        networkReward: '0',
        networkApr: apr,
      };
    }

    try {
      const provider = this.provider();
      const lido = new Contract(LIDO_STETH, LIDO_ABI, provider);
      const value = (await lido.getPooledEthByShares(shares)) as bigint;
      const apr = await this.getNetworkApr();
      return {
        currentValue: formatEther(value),
        networkReward: '0', // caller computes delta vs lastOnchainValue
        networkApr: apr,
      };
    } catch (err) {
      this.logger.warn(`Lido syncValue failed: ${(err as Error).message}`);
      const apr = await this.getNetworkApr();
      return {
        currentValue: params.shareAmount,
        networkReward: '0',
        networkApr: apr,
      };
    }
  }
}
