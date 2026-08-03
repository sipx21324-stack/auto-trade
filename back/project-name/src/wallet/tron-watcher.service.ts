import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import axios from 'axios';
import { DepositAddress, WalletDeposit } from './wallet.entity';
import { WalletService } from './wallet.service';
import { USDT_TRC20_CONTRACT } from './trongrid.service';

const TRONGRID_BASE = 'https://api.trongrid.io';

/**
 * Polls TronGrid for incoming USDT-TRC20 transfers to TRC20 deposit addresses.
 */
@Injectable()
export class TronWatcherService implements OnModuleInit {
  private readonly logger = new Logger(TronWatcherService.name);
  private readonly apiKey: string | undefined;
  private readonly enabled: boolean;

  constructor(
    @InjectRepository(DepositAddress)
    private readonly addressRepo: Repository<DepositAddress>,
    @InjectRepository(WalletDeposit)
    private readonly depositRepo: Repository<WalletDeposit>,
    private readonly wallet: WalletService,
    config: ConfigService,
  ) {
    this.apiKey = config.get<string>('TRONGRID_API_KEY');
    const networks = (config.get<string>('WALLET_NETWORKS') ?? 'trc20,bep20,erc20')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    this.enabled =
      config.get<string>('WALLET_WATCHER_ENABLED') !== 'false' &&
      !!config.get<string>('WALLET_MASTER_SEED') &&
      networks.includes('trc20');
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.warn(
        'Tron watcher disabled: set WALLET_MASTER_SEED (and optionally TRONGRID_API_KEY) to enable.',
      );
    }
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async poll(): Promise<void> {
    if (!this.enabled) return;

    await this.wallet.ensureAddressesForRealAccounts();

    const addresses = await this.addressRepo.find({
      where: { network: 'trc20' },
    });
    if (addresses.length === 0) return;

    let maxBlock = 0;

    for (const addr of addresses) {
      const transfers = await this.fetchTransfers(addr.address);
      for (const t of transfers) {
        const blockNum = Number(t.block_timestamp ?? 0);
        if (blockNum > maxBlock) maxBlock = blockNum;

        const txId = t.transaction_id as string;
        if (!txId) continue;

        const exists = await this.depositRepo.findOne({
          where: { network: 'trc20', txId, asset: 'USDT' },
        });
        if (exists) continue;

        const amount = this.fromSun(t.value ?? t.quant);
        if (amount <= 0) continue;

        const deposit = await this.depositRepo.save(
          this.depositRepo.create({
            network: 'trc20',
            asset: 'USDT',
            txId,
            address: addr.address,
            accountId: addr.accountId,
            userId: addr.userId,
            amount,
            status: 'pending',
            blockNumber: blockNum,
          }),
        );

        addr.scanned = true;
        await this.addressRepo.save(addr);
        await this.wallet.creditDeposit(deposit);
      }
    }

    if (maxBlock > 0) {
      await this.wallet.setLastBlock('trc20', maxBlock);
    }
  }

  /** Prefer account TRC20 history; fall back to empty on error. */
  private async fetchTransfers(address: string): Promise<any[]> {
    const url = `${TRONGRID_BASE}/v1/accounts/${address}/transactions/trc20`;
    const params = {
      limit: 50,
      contract_address: USDT_TRC20_CONTRACT,
      only_to: true,
      order_by: 'block_timestamp,desc',
    };
    try {
      const res = await axios.get(url, {
        params,
        headers: this.apiKey ? { 'TRON-PRO-API-KEY': this.apiKey } : {},
        timeout: 10_000,
      });
      return res.data?.data ?? [];
    } catch (err: any) {
      this.logger.error(
        `TronGrid query failed for ${address}: ${err.message}`,
      );
      return [];
    }
  }

  private fromSun(value: string | number | undefined): number {
    if (value == null) return 0;
    return Number(value) / 1_000_000;
  }
}
