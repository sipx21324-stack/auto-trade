import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { DepositAddress, WalletDeposit } from './wallet.entity';
import { WalletService } from './wallet.service';
import { EvmRpcService, type EvmNetwork } from './evm-rpc.service';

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

    const raw = (config.get<string>('WALLET_NETWORKS') ?? 'trc20,bep20,erc20')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    this.networks = (['bep20', 'erc20'] as EvmNetwork[]).filter((n) =>
      raw.includes(n),
    );
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.warn(
        'EVM watcher disabled (no WALLET_MASTER_SEED or watcher off).',
      );
      return;
    }
    this.logger.log(
      `EVM watcher enabled for: ${this.networks.join(', ') || '(none)'}`,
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

    // Only advance watermark when EVERY address scanned successfully.
    // Otherwise deposits during RPC outages would be permanently skipped.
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

  /** Returns highest block number observed in transfers (0 if none). */
  private async scanAddress(
    network: EvmNetwork,
    addr: DepositAddress,
    fromHint: number,
  ): Promise<number> {
    // If on-chain USDT is ahead of credited deposits, force a deep rescan
    // (covers outages where the watermark advanced without seeing Transfer logs).
    let scanFrom = fromHint > 0 ? fromHint : undefined;
    try {
      const onChain = await this.evm.getUsdtBalance(network, addr.address);
      if (onChain > 0) {
        const row = await this.depositRepo
          .createQueryBuilder('d')
          .select('COALESCE(SUM(d.amount::numeric), 0)', 'sum')
          .where('d.network = :network', { network })
          .andWhere('LOWER(d.address) = :address', {
            address: addr.address.toLowerCase(),
          })
          .andWhere('d.status = :status', { status: 'credited' })
          .getRawOne<{ sum: string }>();
        const credited = Number(row?.sum ?? 0);
        if (onChain > credited + 1e-6) {
          this.logger.warn(
            `${network} ${addr.address}: on-chain ${onChain} > credited ${credited} — deep rescan`,
          );
          scanFrom = undefined; // full lookback window
        }
      }
    } catch {
      /* balance check is best-effort */
    }

    const transfers = await this.evm.fetchIncomingTransfers(
      network,
      addr.address,
      scanFrom,
      scanFrom == null ? 50_000 : 2500, // ~1.5d on BSC when reconciling
    );

    let highest = 0;
    for (const t of transfers) {
      if (t.blockNumber > highest) highest = t.blockNumber;

      const exists = await this.depositRepo.findOne({
        where: { network, txId: t.txId },
      });
      if (exists) {
        if (exists.status === 'pending') {
          await this.wallet.creditDeposit(exists);
        }
        continue;
      }

      const amount = this.evm.rawToUsdt(network, t.valueRaw);
      if (amount <= 0) continue;

      const deposit = await this.depositRepo.save(
        this.depositRepo.create({
          network,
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
}
