import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { DepositAddress, WalletDeposit } from './wallet.entity';
import { WalletService } from './wallet.service';
import { EvmRpcService, type EvmNetwork } from './evm-rpc.service';
import {
  ERC20_EXTRA_TOKENS,
  USDT_CONTRACT,
  USDT_DECIMALS,
  type DepositAsset,
} from './networks';

@Injectable()
export class EvmWatcherService implements OnModuleInit {
  private readonly logger = new Logger(EvmWatcherService.name);
  private readonly enabled: boolean;
  private readonly networks: EvmNetwork[];
  private running = false;

  constructor(
    @InjectRepository(DepositAddress)
    private readonly addressRepo: Repository<DepositAddress>,
    @InjectRepository(WalletDeposit)
    private readonly depositRepo: Repository<WalletDeposit>,
    private readonly wallet: WalletService,
    private readonly evm: EvmRpcService,
    config: ConfigService,
  ) {
    this.enabled =
      config.get<string>('WALLET_WATCHER_ENABLED') !== 'false' &&
      !!config.get<string>('WALLET_MASTER_SEED');

    const raw = (config.get<string>('WALLET_NETWORKS') ??
      'trc20,bep20,erc20,polygon,arbitrum,base,solana')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    this.networks = (
      ['bep20', 'erc20', 'polygon', 'arbitrum', 'base'] as EvmNetwork[]
    ).filter((n) => raw.includes(n));
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.warn(
        'EVM watcher disabled (no WALLET_MASTER_SEED or watcher off).',
      );
      return;
    }
    this.logger.log(
      `EVM watcher enabled for: ${this.networks.join(', ') || '(none)'} (+ ETH/WBTC/PAXG on erc20)`,
    );
  }

  @Cron('*/30 * * * * *')
  async poll(): Promise<void> {
    if (!this.enabled || this.networks.length === 0 || this.running) return;
    this.running = true;
    try {
      await this.wallet.ensureAddressesForRealAccounts();

      for (const network of this.networks) {
        await this.pollNetwork(network);
      }
    } finally {
      this.running = false;
    }
  }

  private async pollNetwork(network: EvmNetwork): Promise<void> {
    const fromHint = await this.wallet.getLastBlock(network);
    const addresses = await this.addressRepo.find({ where: { network } });
    let allOk = true;
    let maxSeenBlock = fromHint;

    for (const addr of addresses) {
      try {
        const highest = await this.scanAddress(network, addr, fromHint);
        if (highest > maxSeenBlock) maxSeenBlock = highest;
      } catch (err) {
        allOk = false;
        this.logger.error(
          `${network} scan failed for ${addr.address}: ${(err as Error).message}`,
        );
      }
    }

    if (!allOk) {
      this.logger.warn(
        `${network}: skipping watermark advance after scan failures (last=${fromHint})`,
      );
      return;
    }

    try {
      const latest = await this.evm.getBlockNumber(network);
      await this.wallet.setLastBlock(network, Math.max(latest, maxSeenBlock));
    } catch (err) {
      this.logger.warn(
        `${network}: could not refresh block number: ${(err as Error).message}`,
      );
    }
  }

  private tokensFor(network: EvmNetwork): Array<{
    asset: DepositAsset;
    contract: string;
    decimals: number;
  }> {
    const usdt = {
      asset: 'USDT' as DepositAsset,
      contract: USDT_CONTRACT[network],
      decimals: USDT_DECIMALS[network],
    };
    if (network === 'erc20') {
      return [usdt, ...ERC20_EXTRA_TOKENS];
    }
    return [usdt];
  }

  /** Returns highest block number observed in transfers (0 if none). */
  private async scanAddress(
    network: EvmNetwork,
    addr: DepositAddress,
    fromHint: number,
  ): Promise<number> {
    let highest = 0;
    const tokens = this.tokensFor(network);

    for (const token of tokens) {
      const h = await this.scanToken(network, addr, fromHint, token);
      if (h > highest) highest = h;
    }

    if (network === 'erc20') {
      const h = await this.scanNativeEth(addr);
      if (h > highest) highest = h;
    }

    return highest;
  }

  private async scanToken(
    network: EvmNetwork,
    addr: DepositAddress,
    fromHint: number,
    token: { asset: DepositAsset; contract: string; decimals: number },
  ): Promise<number> {
    let scanFrom = fromHint > 0 ? fromHint : undefined;
    try {
      const onChain = await this.evm.getErc20Balance(
        network,
        addr.address,
        token.contract,
        token.decimals,
      );
      if (onChain > 0) {
        const row = await this.depositRepo
          .createQueryBuilder('d')
          .select('COALESCE(SUM(d.amount::numeric), 0)', 'sum')
          .where('d.network = :network', { network })
          .andWhere('LOWER(d.address) = :address', {
            address: addr.address.toLowerCase(),
          })
          .andWhere('d.asset = :asset', { asset: token.asset })
          .andWhere('d.status = :status', { status: 'credited' })
          .getRawOne<{ sum: string }>();
        const credited = Number(row?.sum ?? 0);
        if (onChain > credited + 1e-8) {
          this.logger.warn(
            `${network} ${token.asset} ${addr.address}: on-chain ${onChain} > credited ${credited} — deep rescan`,
          );
          scanFrom = undefined;
        }
      }
    } catch {
      /* balance check is best-effort */
    }

    const transfers = await this.evm.fetchIncomingTokenTransfers(
      network,
      addr.address,
      token.contract,
      scanFrom,
      scanFrom == null ? 50_000 : 2500,
    );

    let highest = 0;
    for (const t of transfers) {
      if (t.blockNumber > highest) highest = t.blockNumber;

      const exists = await this.depositRepo.findOne({
        where: { network, txId: t.txId, asset: token.asset },
      });
      if (exists) {
        if (exists.status === 'pending') {
          await this.wallet.creditDeposit(exists);
        }
        continue;
      }

      const amount = this.evm.rawToHuman(t.valueRaw, token.decimals);
      if (amount <= 0) continue;

      const deposit = await this.depositRepo.save(
        this.depositRepo.create({
          network,
          asset: token.asset,
          txId: t.txId,
          address: addr.address.toLowerCase(),
          accountId: addr.accountId,
          userId: addr.userId,
          amount,
          status: 'pending',
          blockNumber: t.blockNumber,
        }),
      );

      addr.scanned = true;
      await this.addressRepo.save(addr);
      await this.wallet.creditDeposit(deposit);
    }
    return highest;
  }

  /**
   * Native ETH on erc20 deposit addresses.
   * Credits balance increases (minus tiny dust) via deterministic synthetic tx ids
   * when explorer-less RPC cannot enumerate native transfers cheaply.
   */
  private async scanNativeEth(addr: DepositAddress): Promise<number> {
    const network: EvmNetwork = 'erc20';
    const onChain = await this.evm.getNativeBalance(network, addr.address);
    const row = await this.depositRepo
      .createQueryBuilder('d')
      .select('COALESCE(SUM(d.amount::numeric), 0)', 'sum')
      .where('d.network = :network', { network })
      .andWhere('LOWER(d.address) = :address', {
        address: addr.address.toLowerCase(),
      })
      .andWhere('d.asset = :asset', { asset: 'ETH' })
      .andWhere('d.status = :status', { status: 'credited' })
      .getRawOne<{ sum: string }>();
    const credited = Number(row?.sum ?? 0);
    const delta = onChain - credited;
    // Ignore dust / leftover gas under 0.0002 ETH
    if (!(delta > 0.0002)) return 0;

    const block = await this.evm.getBlockNumber(network);
    const amountRaw = Math.floor(delta * 1e8);
    const txId = `eth-native-${addr.address.toLowerCase()}-${amountRaw}-${block}`;

    const exists = await this.depositRepo.findOne({
      where: { network, txId, asset: 'ETH' },
    });
    if (exists) {
      if (exists.status === 'pending') await this.wallet.creditDeposit(exists);
      return block;
    }

    const deposit = await this.depositRepo.save(
      this.depositRepo.create({
        network,
        asset: 'ETH',
        txId,
        address: addr.address.toLowerCase(),
        accountId: addr.accountId,
        userId: addr.userId,
        amount: delta,
        status: 'pending',
        blockNumber: block,
      }),
    );
    addr.scanned = true;
    await this.addressRepo.save(addr);
    await this.wallet.creditDeposit(deposit);
    this.logger.log(
      `ETH native deposit Δ=${delta} → account #${addr.accountId} (${txId})`,
    );
    return block;
  }
}
