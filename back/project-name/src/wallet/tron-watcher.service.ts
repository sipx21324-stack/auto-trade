import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import axios from 'axios';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { WalletService } from './wallet.service';

/** USDT TRC20 contract on TRON mainnet. */
export const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRONGRID_BASE = 'https://api.trongrid.io';

/**
 * Polls TronGrid for incoming USDT-TRC20 transfers to our deposit addresses
 * and credits them to the owning account. Runs purely as a deposit watcher: it
 * never spends from a deposit address, so there is no TRX-fee problem.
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
    @InjectRepository(WalletState)
    private readonly stateRepo: Repository<WalletState>,
    private readonly wallet: WalletService,
    config: ConfigService,
  ) {
    this.apiKey = config.get<string>('TRONGRID_API_KEY');
    this.enabled =
      config.get<string>('WALLET_WATCHER_ENABLED') !== 'false' &&
      !!config.get<string>('WALLET_MASTER_SEED');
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

    // Ensure every real account has a deposit address (lazy provisioning).
    await this.wallet.ensureAddressesForRealAccounts();

    const addresses = await this.addressRepo.find();
    if (addresses.length === 0) return;

    const state = await this.ensureState();
    let maxBlock = state.lastBlock;

    for (const addr of addresses) {
      const transfers = await this.fetchTransfers(addr.address);
      for (const t of transfers) {
        const blockNum = Number(t.block_timestamp ?? 0);
        if (blockNum > maxBlock) maxBlock = blockNum;

        // Skip transfers already recorded (idempotency by tx id).
        const exists = await this.depositRepo.findOne({
          where: { txId: t.transaction_id },
        });
        if (exists) continue;

        const amount = this.fromSun(t.value);
        if (amount <= 0) continue;

        const deposit = await this.depositRepo.save(
          this.depositRepo.create({
            txId: t.transaction_id,
            address: addr.address,
            accountId: addr.accountId,
            userId: addr.userId,
            amount,
            status: 'pending',
            blockNumber: blockNum,
          }),
        );

        // Mark address as scanned and credit immediately.
        addr.scanned = true;
        await this.addressRepo.save(addr);
        await this.wallet.creditDeposit(deposit);
      }
    }

    if (maxBlock > state.lastBlock) {
      state.lastBlock = maxBlock;
      await this.stateRepo.save(state);
    }
  }

  /** Queries TronGrid for TRC20 transfers into `address` (most recent first). */
  private async fetchTransfers(address: string): Promise<any[]> {
    const url = `${TRONGRID_BASE}/v1/contracts/${USDT_TRC20_CONTRACT}/triggers/transferFrom`;
    const params = {
      limit: 50,
      contract_address: USDT_TRC20_CONTRACT,
      order_by: 'block_timestamp,desc',
      'filter[to_address]': address,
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

  /** Converts TRC20 6-decimal integer string into a JS number. */
  private fromSun(value: string | number): number {
    return Number(value) / 1_000_000;
  }

  private async ensureState(): Promise<WalletState> {
    // Singleton row — find() avoids TypeORM's findOne() requiring a where clause.
    let state = (await this.stateRepo.find())[0];
    if (!state) {
      state = await this.stateRepo.save(
        this.stateRepo.create({ nextIndex: 0, lastBlock: 0 }),
      );
    }
    return state;
  }
}
