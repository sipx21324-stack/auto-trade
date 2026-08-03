import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { AccountService } from '../account/account.service';
import { LedgerService } from '../account/ledger.service';
import { StakingProduct } from './staking-product.entity';
import {
  StakingPosition,
  StakingPositionStatus,
} from './staking-position.entity';
import { StakingReward } from './staking-reward.entity';
import { StakingTransaction } from './staking-transaction.entity';
import {
  AdminCreateProductDto,
  AdminUpdateProductDto,
  ClaimDto,
  StakeDto,
  UnstakeDto,
} from './dto/staking.dto';
import {
  ValidatorManager,
  splitReward,
  userAprFromNetwork,
} from './adapters/validator-manager.service';
import { EthLidoAdapter } from './adapters/eth-lido.adapter';

function asNum(v: string | number | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Daily reward: amount × (apr%/100) / 365 */
export function dailyReward(amount: number, aprPercent: number): number {
  if (!(amount > 0) || !(aprPercent > 0)) return 0;
  return (amount * (aprPercent / 100)) / 365;
}

const DEFAULT_PRODUCTS: Array<Partial<StakingProduct>> = [
  {
    name: 'USDT Flexible',
    asset: 'USDT',
    network: 'offchain',
    mode: 'offchain',
    adapterKey: 'offchain',
    networkApr: 5,
    platformFeeBps: 0,
    apr: 5,
    minAmount: 10,
    lockDays: 0,
    autoCompound: false,
    enabled: true,
    rewardAsset: 'USDT',
    validatorAddress: null,
    description: 'Off-chain USDT yield — paid by platform treasury.',
  },
  {
    name: 'ETH Lido (On-chain)',
    asset: 'ETH',
    network: 'ethereum',
    mode: 'onchain',
    adapterKey: 'eth-lido',
    networkApr: 3.5,
    platformFeeBps: 1429, // ~14.29% of rewards ≈ 0.5pp of 3.5% → user ~3%
    apr: userAprFromNetwork(3.5, 1429),
    minAmount: 0.01,
    lockDays: 0,
    autoCompound: true,
    enabled: true,
    rewardAsset: 'ETH',
    validatorAddress: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
    description:
      'Real Ethereum staking via Lido. Network yield → user share + platform fee.',
  },
  {
    name: 'SOL Validator (On-chain)',
    asset: 'SOL',
    network: 'solana',
    mode: 'onchain',
    adapterKey: 'sol-validator',
    networkApr: 7,
    platformFeeBps: 1429, // 7% → user ~6%, exchange ~1pp
    apr: userAprFromNetwork(7, 1429),
    minAmount: 0.1,
    lockDays: 0,
    autoCompound: true,
    enabled: true,
    rewardAsset: 'SOL',
    validatorAddress: null,
    description:
      'Solana validator staking (dry-run until SOL adapter goes live). Network 7% → user ~6%.',
  },
  {
    name: 'USDT Aave (On-chain)',
    asset: 'USDT',
    network: 'ethereum',
    mode: 'onchain',
    adapterKey: 'usdt-aave',
    networkApr: 4.5,
    platformFeeBps: 1429,
    apr: userAprFromNetwork(4.5, 1429),
    minAmount: 10,
    lockDays: 0,
    autoCompound: true,
    enabled: true,
    rewardAsset: 'USDT',
    validatorAddress: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2',
    description:
      'USDT supplied to Aave V3 on Ethereum. Network yield → user share + platform fee.',
  },
  {
    name: 'Bitcoin WBTC (On-chain)',
    asset: 'BTC',
    network: 'ethereum',
    mode: 'onchain',
    adapterKey: 'btc-aave',
    networkApr: 0.8,
    platformFeeBps: 1429,
    apr: userAprFromNetwork(0.8, 1429),
    minAmount: 0.001,
    lockDays: 0,
    autoCompound: true,
    enabled: true,
    rewardAsset: 'BTC',
    validatorAddress: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    description:
      'Wrapped Bitcoin (WBTC) supplied to Aave V3. Network yield → user share + platform fee.',
  },
  {
    name: 'Gold PAXG (On-chain)',
    asset: 'GOLD',
    network: 'ethereum',
    mode: 'onchain',
    adapterKey: 'gold-paxg',
    networkApr: 2.5,
    platformFeeBps: 1429,
    apr: userAprFromNetwork(2.5, 1429),
    minAmount: 0.01,
    lockDays: 0,
    autoCompound: true,
    enabled: true,
    rewardAsset: 'GOLD',
    validatorAddress: '0x45804880De22913dAFE098bEd2FFC83a24E68F4e',
    description:
      'Tokenized gold (PAXG) on-chain custody. Configured yield → user share + platform fee.',
  },
];

@Injectable()
export class StakingService implements OnModuleInit {
  private readonly logger = new Logger(StakingService.name);

  constructor(
    @InjectRepository(StakingProduct)
    private readonly products: Repository<StakingProduct>,
    @InjectRepository(StakingPosition)
    private readonly positions: Repository<StakingPosition>,
    @InjectRepository(StakingReward)
    private readonly rewards: Repository<StakingReward>,
    @InjectRepository(StakingTransaction)
    private readonly txs: Repository<StakingTransaction>,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
    private readonly validators: ValidatorManager,
    private readonly ethLido: EthLidoAdapter,
  ) {}

  async onModuleInit() {
    const count = await this.products.count();
    if (count === 0) {
      await this.products.save(this.products.create(DEFAULT_PRODUCTS));
      this.logger.log(`Seeded ${DEFAULT_PRODUCTS.length} staking products`);
    } else {
      // Ensure on-chain products exist even if USDT products were seeded earlier
      for (const p of DEFAULT_PRODUCTS.filter((x) => x.mode === 'onchain')) {
        const exists = await this.products.findOne({
          where: { adapterKey: p.adapterKey!, asset: p.asset! },
        });
        if (!exists) {
          await this.products.save(this.products.create(p));
          this.logger.log(`Seeded on-chain product ${p.name}`);
        }
      }
    }
  }

  // ─── Products ───────────────────────────────────────────────

  async listProducts(includeDisabled = false) {
    const where = includeDisabled ? {} : { enabled: true };
    const rows = await this.products.find({ where, order: { id: 'ASC' } });
    return rows.map((p) => this.enrichProduct(p));
  }

  private enrichProduct(p: StakingProduct) {
    const networkApr = asNum(p.networkApr) || asNum(p.apr);
    const feeBps = p.platformFeeBps ?? 0;
    const userApr =
      p.mode === 'onchain'
        ? userAprFromNetwork(networkApr, feeBps)
        : asNum(p.apr);
    return {
      ...p,
      networkApr,
      userApr,
      platformFeeBps: feeBps,
      platformAprTake: networkApr - userApr,
    };
  }

  async adminCreateProduct(dto: AdminCreateProductDto) {
    const mode = dto.mode ?? 'offchain';
    const adapterKey =
      dto.adapterKey ?? (mode === 'onchain' ? 'eth-lido' : 'offchain');
    const networkApr = dto.networkApr ?? dto.apr;
    const feeBps = dto.platformFeeBps ?? (mode === 'onchain' ? 1429 : 0);
    const userApr =
      mode === 'onchain'
        ? userAprFromNetwork(networkApr, feeBps)
        : dto.apr;

    const row = this.products.create({
      name: dto.name,
      asset: dto.asset.toUpperCase(),
      network: dto.network ?? (mode === 'onchain' ? 'ethereum' : 'offchain'),
      mode,
      adapterKey,
      networkApr,
      platformFeeBps: feeBps,
      apr: userApr,
      minAmount: dto.minAmount,
      lockDays: dto.lockDays ?? 0,
      autoCompound: dto.autoCompound ?? false,
      enabled: dto.enabled ?? true,
      rewardAsset: (dto.rewardAsset ?? dto.asset).toUpperCase(),
      validatorAddress: dto.validatorAddress ?? null,
      description: dto.description ?? null,
    });
    return this.enrichProduct(await this.products.save(row));
  }

  async adminUpdateProduct(id: number, dto: AdminUpdateProductDto) {
    const row = await this.products.findOne({ where: { id } });
    if (!row) throw new NotFoundException(`Product #${id} not found`);
    if (dto.name !== undefined) row.name = dto.name;
    if (dto.networkApr !== undefined) row.networkApr = dto.networkApr;
    if (dto.platformFeeBps !== undefined)
      row.platformFeeBps = dto.platformFeeBps;
    if (dto.apr !== undefined) row.apr = dto.apr;
    if (dto.minAmount !== undefined) row.minAmount = dto.minAmount;
    if (dto.lockDays !== undefined) row.lockDays = dto.lockDays;
    if (dto.autoCompound !== undefined) row.autoCompound = dto.autoCompound;
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    if (dto.rewardAsset !== undefined)
      row.rewardAsset = dto.rewardAsset.toUpperCase();
    if (dto.description !== undefined) row.description = dto.description;
    if (dto.validatorAddress !== undefined)
      row.validatorAddress = dto.validatorAddress;
    if (dto.mode !== undefined) row.mode = dto.mode;
    if (dto.adapterKey !== undefined) row.adapterKey = dto.adapterKey;

    // Keep displayed apr in sync for onchain
    if (row.mode === 'onchain') {
      row.apr = userAprFromNetwork(
        asNum(row.networkApr),
        row.platformFeeBps ?? 0,
      );
    }
    return this.enrichProduct(await this.products.save(row));
  }

  // ─── Stake ──────────────────────────────────────────────────

  async stake(user: User, dto: StakeDto) {
    const product = await this.products.findOne({
      where: { id: dto.productId },
    });
    if (!product || !product.enabled) {
      throw new NotFoundException('Staking product not available');
    }

    const amount = Number(dto.amount);
    if (!(amount > 0)) throw new BadRequestException('Invalid amount');
    if (amount + 1e-12 < asNum(product.minAmount)) {
      throw new BadRequestException(
        `Minimum stake is ${asNum(product.minAmount)} ${product.asset}`,
      );
    }

    const account = await this.accounts.findOne(dto.accountId, user);
    if (!account) throw new NotFoundException('Account not found');
    if (account.type !== 'real' && account.type !== 'demo') {
      throw new BadRequestException(
        'Staking is only available on real or demo accounts',
      );
    }

    const asset = product.asset.toUpperCase();
    const isOnchain = product.mode === 'onchain';
    const ledgerAssets = new Set(['USDT', 'ETH', 'EUR', 'GBP', 'BTC', 'GOLD']);

    // 1) Lock / debit user balance
    if (asset === 'USDT' && !isOnchain) {
      const frozen = await this.accounts.freezeBalance(account.id, amount, {
        ledgerType: 'staking_freeze',
        refTable: 'staking_positions',
        meta: { productId: product.id, source: 'staking' },
        skipRealTradingGate: true,
      });
      if (!frozen) {
        throw new BadRequestException(
          `Insufficient USDT. Available: ${Number(account.balance)}`,
        );
      }
    } else if (ledgerAssets.has(asset)) {
      const bal = this.accounts.getAssetBalance(account, asset);
      if (bal + 1e-12 < amount) {
        throw new BadRequestException(
          `Insufficient ${asset}. Available: ${bal}`,
        );
      }
      await this.accounts.addAssetBalance(
        account.id,
        asset as 'USDT' | 'EUR' | 'GBP' | 'ETH' | 'BTC' | 'GOLD',
        -amount,
      );
      try {
        const acc = await this.accounts.findById(account.id);
        await this.ledger.post({
          type: 'staking_freeze',
          direction: 'debit',
          amount,
          accountId: account.id,
          userId: user.id,
          currency: asset,
          balanceAfter: this.accounts.getAssetBalance(acc, asset),
          refTable: 'staking_positions',
          meta: { productId: product.id, mode: product.mode, onchain: isOnchain },
        });
      } catch (err) {
        this.logger.warn(`ledger stake debit failed: ${String(err)}`);
      }
    } else if (asset === 'SOL') {
      // SOL ledger not yet on Account — use dry-run path with meta only
      // until SOL balance column lands. For now require demo simulation via amount check skip... 
      // Better: reject until SOL balance exists, OR allow demo accounts free stake in dry-run.
      if (account.type !== 'demo') {
        throw new BadRequestException(
          'SOL balance ledger not live yet — use a demo account for dry-run, or wait for SOL deposits',
        );
      }
    } else {
      throw new BadRequestException(`Asset ${asset} not supported yet`);
    }

    const networkApr = asNum(product.networkApr) || asNum(product.apr);
    const feeBps = product.platformFeeBps ?? 0;
    const userApr =
      isOnchain
        ? userAprFromNetwork(networkApr, feeBps)
        : asNum(product.apr);

    const now = new Date();
    const lockDays = product.lockDays ?? 0;
    const unlockAt =
      lockDays > 0
        ? new Date(now.getTime() + lockDays * 24 * 60 * 60 * 1000)
        : null;

    // Create position first to get id for adapter
    let position = await this.positions.save(
      this.positions.create({
        userId: user.id,
        accountId: account.id,
        productId: product.id,
        amount,
        rewardPending: 0,
        rewardClaimed: 0,
        platformFeeAccrued: 0,
        status: 'active' as StakingPositionStatus,
        aprSnapshot: userApr,
        networkAprSnapshot: networkApr,
        feeBpsSnapshot: feeBps,
        adapterKey: product.adapterKey ?? 'offchain',
        mode: product.mode ?? 'offchain',
        shareAmount: null,
        lastOnchainValue: null,
        onchainTxid: null,
        unstakeTxid: null,
        autoCompound: product.autoCompound,
        startAt: now,
        unlockAt,
        // null = not yet accrued → admin/cron can reward same UTC day
        lastRewardAt: null,
        closedAt: null,
      }),
    );

    // 2) Call adapter (on-chain or off-chain)
    const adapter = this.validators.get(product.adapterKey);
    try {
      const result = await adapter.stake({
        amount,
        positionId: position.id,
      });
      position.shareAmount = result.shareAmount;
      position.lastOnchainValue = asNum(result.valueAmount);
      position.onchainTxid = result.txid;
      position = await this.positions.save(position);
    } catch (err) {
      // Rollback ledger
      this.logger.error(
        `Adapter stake failed, rolling back: ${(err as Error).message}`,
      );
      position.status = 'cancelled';
      position.closedAt = new Date();
      await this.positions.save(position);

      if (asset === 'USDT' && !isOnchain) {
        await this.accounts.unfreezeBalance(account.id, amount, {
          ledgerType: 'staking_unfreeze',
          refTable: 'staking_positions',
          refId: position.id,
          meta: { rollback: true },
        });
      } else if (
        asset === 'ETH' ||
        asset === 'USDT' ||
        asset === 'EUR' ||
        asset === 'GBP' ||
        asset === 'BTC' ||
        asset === 'GOLD'
      ) {
        await this.accounts.addAssetBalance(
          account.id,
          asset as 'USDT' | 'EUR' | 'GBP' | 'ETH' | 'BTC' | 'GOLD',
          amount,
        );
      }
      throw err;
    }

    await this.txs.save(
      this.txs.create({
        userId: user.id,
        positionId: position.id,
        accountId: account.id,
        type: 'STAKE',
        asset,
        amount,
        meta: {
          productId: product.id,
          mode: product.mode,
          adapterKey: product.adapterKey,
          txid: position.onchainTxid,
          networkApr,
          userApr,
          feeBps,
          live: adapter.isLive(),
        },
      }),
    );

    return this.positions.findOne({
      where: { id: position.id },
      relations: { product: true },
    });
  }

  // ─── Positions / history ────────────────────────────────────

  async listMine(user: User) {
    return this.positions.find({
      where: { userId: user.id },
      relations: { product: true },
      order: { id: 'DESC' },
    });
  }

  async history(user: User) {
    return this.txs.find({
      where: { userId: user.id },
      order: { id: 'DESC' },
      take: 200,
    });
  }

  // ─── Claim ──────────────────────────────────────────────────

  async claim(user: User, dto: ClaimDto) {
    const position = await this.positions.findOne({
      where: { id: dto.positionId },
      relations: { product: true },
    });
    if (!position || position.userId !== user.id) {
      throw new NotFoundException('Position not found');
    }
    if (position.status !== 'active' && position.status !== 'unlocking') {
      throw new BadRequestException('Position is closed');
    }

    const pending = asNum(position.rewardPending);
    if (!(pending > 0)) {
      throw new BadRequestException('No pending rewards');
    }

    const rewardAsset = (
      position.product?.rewardAsset ??
      position.product?.asset ??
      'USDT'
    ).toUpperCase();

    await this.creditReward(position.accountId, user.id, pending, rewardAsset, {
      positionId: position.id,
      source: 'claim',
    });

    position.rewardClaimed = asNum(position.rewardClaimed) + pending;
    position.rewardPending = 0;
    await this.positions.save(position);

    const rewardRow = await this.rewards.save(
      this.rewards.create({
        positionId: position.id,
        userId: user.id,
        amount: pending,
        rewardAsset,
        txid: `claim-${position.id}-${Date.now()}`,
        status: 'credited',
        meta: { source: 'claim' },
      }),
    );

    await this.txs.save(
      this.txs.create({
        userId: user.id,
        positionId: position.id,
        accountId: position.accountId,
        type: 'CLAIM',
        asset: rewardAsset,
        amount: pending,
        meta: { rewardId: rewardRow.id },
      }),
    );

    return {
      claimed: pending,
      position: await this.positions.findOne({
        where: { id: position.id },
        relations: { product: true },
      }),
    };
  }

  private async creditReward(
    accountId: number,
    userId: number,
    amount: number,
    asset: string,
    meta: Record<string, unknown>,
  ) {
    const a = asset.toUpperCase();
    if (a === 'USDT') {
      await this.accounts.addBalance(accountId, amount);
    } else if (
      a === 'ETH' ||
      a === 'EUR' ||
      a === 'GBP' ||
      a === 'BTC' ||
      a === 'GOLD'
    ) {
      await this.accounts.addAssetBalance(
        accountId,
        a as 'ETH' | 'EUR' | 'GBP' | 'BTC' | 'GOLD',
        amount,
      );
    } else {
      // SOL etc. — ledger credit not wired; record only
      this.logger.warn(`creditReward: asset ${a} not on account ledger yet`);
      return;
    }
    try {
      const acc = await this.accounts.findById(accountId);
      await this.ledger.post({
        type: 'staking_reward',
        direction: 'credit',
        amount,
        accountId,
        userId,
        currency: a,
        balanceAfter: this.accounts.getAssetBalance(acc, a),
        refTable: 'staking_positions',
        refId: meta.positionId as number | undefined,
        meta,
      });
    } catch (err) {
      this.logger.warn(`ledger staking_reward failed: ${String(err)}`);
    }
  }

  // ─── Unstake ────────────────────────────────────────────────

  async unstake(user: User, dto: UnstakeDto) {
    const position = await this.positions.findOne({
      where: { id: dto.positionId },
      relations: { product: true },
    });
    if (!position || position.userId !== user.id) {
      throw new NotFoundException('Position not found');
    }
    if (position.status !== 'active' && position.status !== 'unlocking') {
      throw new BadRequestException('Position already closed');
    }

    const now = new Date();
    if (position.unlockAt && position.unlockAt.getTime() > now.getTime()) {
      throw new BadRequestException(
        `Position is locked until ${position.unlockAt.toISOString()}`,
      );
    }

    const staked = asNum(position.amount);
    const amount =
      dto.amount != null && Number(dto.amount) > 0
        ? Number(dto.amount)
        : staked;
    if (amount + 1e-12 > staked) {
      throw new BadRequestException('Amount exceeds staked balance');
    }

    // Sync rewards once before exit
    await this.accrueOne(position);

    const refreshed = await this.positions.findOne({
      where: { id: position.id },
      relations: { product: true },
    });
    if (!refreshed) throw new NotFoundException('Position not found');

    const pending = asNum(refreshed.rewardPending);
    if (pending > 0 && amount + 1e-12 >= staked) {
      await this.claim(user, { positionId: refreshed.id });
    }

    const adapter = this.validators.get(refreshed.adapterKey);
    const share =
      refreshed.shareAmount ??
      String(amount);
    const onchain = await adapter.unstake({
      shareAmount: share,
      amount,
      positionId: refreshed.id,
    });
    refreshed.unstakeTxid = onchain.txid;

    const asset = (
      refreshed.product?.asset ?? 'USDT'
    ).toUpperCase();
    const isOnchain = refreshed.mode === 'onchain';

    if (onchain.completed) {
      if (asset === 'USDT' && !isOnchain) {
        await this.accounts.unfreezeBalance(refreshed.accountId, amount, {
          ledgerType: 'staking_unfreeze',
          refTable: 'staking_positions',
          refId: refreshed.id,
          meta: { source: 'unstake' },
        });
      } else if (
        asset === 'ETH' ||
        asset === 'USDT' ||
        asset === 'EUR' ||
        asset === 'GBP' ||
        asset === 'BTC' ||
        asset === 'GOLD'
      ) {
        await this.accounts.addAssetBalance(
          refreshed.accountId,
          asset as 'USDT' | 'EUR' | 'GBP' | 'ETH' | 'BTC' | 'GOLD',
          amount,
        );
        try {
          const acc = await this.accounts.findById(refreshed.accountId);
          await this.ledger.post({
            type: 'staking_unfreeze',
            direction: 'credit',
            amount,
            accountId: refreshed.accountId,
            userId: user.id,
            currency: asset,
            balanceAfter: this.accounts.getAssetBalance(acc, asset),
            refTable: 'staking_positions',
            refId: refreshed.id,
            meta: { source: 'unstake', txid: onchain.txid },
          });
        } catch (err) {
          this.logger.warn(`ledger unstake credit failed: ${String(err)}`);
        }
      }

      const remaining = staked - amount;
      if (remaining < 1e-12) {
        refreshed.amount = 0;
        refreshed.status = 'closed';
        refreshed.closedAt = now;
        refreshed.shareAmount = '0';
      } else {
        refreshed.amount = remaining;
      }
    } else {
      // Withdrawal queued on-chain (e.g. Lido) — mark unlocking, keep amount
      refreshed.status = 'unlocking';
    }

    await this.positions.save(refreshed);

    await this.txs.save(
      this.txs.create({
        userId: user.id,
        positionId: refreshed.id,
        accountId: refreshed.accountId,
        type: 'UNSTAKE',
        asset,
        amount,
        meta: {
          txid: onchain.txid,
          completed: onchain.completed,
          returnedAmount: onchain.returnedAmount,
        },
      }),
    );

    return this.positions.findOne({
      where: { id: refreshed.id },
      relations: { product: true },
    });
  }

  // ─── Reward engine ──────────────────────────────────────────

  async accrueRewards(): Promise<{ processed: number; rewarded: number }> {
    const active = await this.positions.find({
      where: { status: 'active' },
      relations: { product: true },
    });
    let rewarded = 0;
    for (const pos of active) {
      try {
        const did = await this.accrueOne(pos);
        if (did) rewarded += 1;
      } catch (err) {
        this.logger.warn(
          `accrue position #${pos.id}: ${(err as Error).message}`,
        );
      }
    }
    return { processed: active.length, rewarded };
  }

  /**
   * Accrue for one position.
   * - onchain + live shares: sync value from adapter, fee-split the delta
   * - otherwise: daily userApr formula (still fee-aware via aprSnapshot)
   */
  private async accrueOne(pos: StakingPosition): Promise<boolean> {
    const todayKey = new Date().toISOString().slice(0, 10);
    const lastKey = pos.lastRewardAt
      ? pos.lastRewardAt.toISOString().slice(0, 10)
      : null;

    const isOnchain = pos.mode === 'onchain';
    const adapter = this.validators.get(pos.adapterKey);

    // On-chain live: sync whenever called (delta-based), still throttle log once/day
    if (isOnchain && pos.shareAmount && adapter.isLive()) {
      const sync = await adapter.syncValue({ shareAmount: pos.shareAmount });
      const current = asNum(sync.currentValue);
      const previous = asNum(pos.lastOnchainValue ?? pos.amount);
      const networkReward = Math.max(0, current - previous);

      if (networkReward > 1e-12) {
        const { userReward, platformFee } = splitReward(
          networkReward,
          pos.feeBpsSnapshot ?? 0,
        );
        await this.applyReward(pos, userReward, platformFee, {
          source: 'onchain-sync',
          currentValue: current,
          networkReward,
          networkApr: sync.networkApr,
        });
        pos.lastOnchainValue = current;
        // Grow principal view to current value for TVL
        pos.amount = current;
        pos.lastRewardAt = new Date();
        await this.positions.save(pos);
        return true;
      }

      pos.lastOnchainValue = current;
      if (lastKey !== todayKey) {
        pos.lastRewardAt = new Date();
        await this.positions.save(pos);
      }
      return false;
    }

    // Off-chain / dry-run onchain: once per UTC day using user APR snapshot
    if (lastKey === todayKey) return false;

    const amount = asNum(pos.amount);
    const apr = asNum(pos.aprSnapshot);
    const networkApr = asNum(pos.networkAprSnapshot) || apr;
    const gross = dailyReward(amount, networkApr || apr);
    if (!(gross > 0)) {
      pos.lastRewardAt = new Date();
      await this.positions.save(pos);
      return false;
    }

    // If we stored user apr only (offchain fee=0), use apr directly
    let userReward: number;
    let platformFee: number;
    if (isOnchain && (pos.feeBpsSnapshot ?? 0) > 0) {
      ({ userReward, platformFee } = splitReward(
        gross,
        pos.feeBpsSnapshot ?? 0,
      ));
    } else {
      userReward = dailyReward(amount, apr);
      platformFee = Math.max(0, gross - userReward);
    }

    await this.applyReward(pos, userReward, platformFee, {
      source: isOnchain ? 'onchain-dryrun-daily' : 'offchain-daily',
      networkApr,
      userApr: apr,
    });
    pos.lastRewardAt = new Date();
    await this.positions.save(pos);
    return true;
  }

  private async applyReward(
    pos: StakingPosition,
    userReward: number,
    platformFee: number,
    meta: Record<string, unknown>,
  ) {
    const asset =
      pos.product?.rewardAsset ?? pos.product?.asset ?? 'USDT';

    if (pos.autoCompound && userReward > 0) {
      pos.amount = asNum(pos.amount) + userReward;
      await this.rewards.save(
        this.rewards.create({
          positionId: pos.id,
          userId: pos.userId,
          amount: userReward,
          rewardAsset: asset,
          txid: `compound-${pos.id}-${Date.now()}`,
          status: 'compounded',
          meta: { ...meta, platformFee },
        }),
      );
      await this.txs.save(
        this.txs.create({
          userId: pos.userId,
          positionId: pos.id,
          accountId: pos.accountId,
          type: 'COMPOUND',
          asset,
          amount: userReward,
          meta: { ...meta, platformFee },
        }),
      );
    } else if (userReward > 0) {
      pos.rewardPending = asNum(pos.rewardPending) + userReward;
      await this.rewards.save(
        this.rewards.create({
          positionId: pos.id,
          userId: pos.userId,
          amount: userReward,
          rewardAsset: asset,
          txid: `accrue-${pos.id}-${Date.now()}`,
          status: 'pending',
          meta: { ...meta, platformFee },
        }),
      );
    }

    if (platformFee > 0) {
      pos.platformFeeAccrued = asNum(pos.platformFeeAccrued) + platformFee;
    }
  }

  // ─── Admin ──────────────────────────────────────────────────

  async adminStats() {
    const active = await this.positions.find({ where: { status: 'active' } });
    let tvl = 0;
    let pendingRewards = 0;
    let platformFees = 0;
    for (const p of active) {
      tvl += asNum(p.amount);
      pendingRewards += asNum(p.rewardPending);
      platformFees += asNum(p.platformFeeAccrued);
    }

    const paid = await this.rewards
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.amount::numeric), 0)', 'total')
      .where('r.status IN (:...sts)', { sts: ['credited', 'compounded'] })
      .getRawOne<{ total: string }>();

    const products = await this.listProducts(true);
    const positions = await this.positions.find({
      relations: { product: true },
      order: { id: 'DESC' },
      take: 100,
    });

    let ethHot: Awaited<ReturnType<EthLidoAdapter['getHotBalances']>> | null =
      null;
    try {
      ethHot = await this.ethLido.getHotBalances();
    } catch {
      ethHot = null;
    }

    return {
      tvl,
      pendingRewards,
      platformFeesAccrued: platformFees,
      totalRewardsPaid: asNum(paid?.total),
      activePositions: active.length,
      adapters: this.validators.list(),
      ethHotWallet: ethHot,
      products,
      recentPositions: positions,
    };
  }

  async adminForceUnstake(positionId: number, admin: User) {
    const position = await this.positions.findOne({
      where: { id: positionId },
      relations: { product: true },
    });
    if (!position) throw new NotFoundException('Position not found');
    if (position.status === 'closed' || position.status === 'cancelled') {
      throw new BadRequestException('Already closed');
    }
    const fakeUser = { id: position.userId } as User;
    position.unlockAt = new Date(0);
    await this.positions.save(position);
    void admin;
    return this.unstake(fakeUser, { positionId: position.id });
  }

  async adminCreditEth(accountId: number, amount: number, admin: User) {
    return this.adminCreditAsset(accountId, 'ETH', amount, admin);
  }

  async adminCreditAsset(
    accountId: number,
    asset: 'ETH' | 'BTC' | 'GOLD' | 'USDT',
    amount: number,
    admin: User,
  ) {
    if (!(amount > 0)) throw new BadRequestException('Invalid amount');
    const a = asset.toUpperCase() as 'ETH' | 'BTC' | 'GOLD' | 'USDT';
    if (a === 'USDT') {
      await this.accounts.addBalance(accountId, amount);
    } else {
      await this.accounts.addAssetBalance(accountId, a, amount);
    }
    try {
      const acc = await this.accounts.findById(accountId);
      await this.ledger.post({
        type: 'adjustment',
        direction: 'credit',
        amount,
        accountId,
        userId: acc.userId,
        currency: a,
        balanceAfter: this.accounts.getAssetBalance(acc, a),
        meta: { source: 'admin_staking_credit', asset: a, by: admin.id },
      });
    } catch (err) {
      this.logger.warn(`ledger ${a} credit: ${String(err)}`);
    }
    return this.accounts.findById(accountId);
  }

  async assertOwned(positionId: number, user: User) {
    const position = await this.positions.findOne({
      where: { id: positionId },
    });
    if (!position || position.userId !== user.id) {
      throw new ForbiddenException('Not your position');
    }
    return position;
  }
}
