import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { HdWalletService } from './hd-wallet.service';
import { TronGridService } from './trongrid.service';
import { AccountService } from '../account/account.service';
import { TransactionService } from '../account/transaction.service';

/**
 * Owns the business logic for the HD wallet: assigning a deterministic TRON
 * deposit address to each real account and crediting confirmed USDT-TRC20
 * deposits back to the account balance.
 *
 * Security model:
 *  - The Master Seed lives ONLY in `WALLET_MASTER_SEED` (env / secrets manager).
 *  - Private keys are derived on demand and never stored or logged.
 *  - `WalletState.nextIndex` is the single source of truth for the next HD index.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    @InjectRepository(DepositAddress)
    private readonly addressRepo: Repository<DepositAddress>,
    @InjectRepository(WalletDeposit)
    private readonly depositRepo: Repository<WalletDeposit>,
    @InjectRepository(WalletState)
    private readonly stateRepo: Repository<WalletState>,
    private readonly hd: HdWalletService,
    private readonly accounts: AccountService,
    private readonly transactions: TransactionService,
    private readonly tron: TronGridService,
    private readonly config: ConfigService,
  ) {}

  private get masterSeed(): string {
    const seed = this.config.get<string>('WALLET_MASTER_SEED');
    if (!seed || seed.trim().split(/\s+/).length < 11) {
      throw new BadRequestException(
        'Server is missing WALLET_MASTER_SEED. Generate one and store it securely.',
      );
    }
    return seed.trim();
  }

  /** Returns (or lazily creates) the TRON deposit address for a real account. */
  async getOrAssignAddress(accountId: number): Promise<DepositAddress> {
    const existing = await this.addressRepo.findOne({ where: { accountId } });
    if (existing) return existing;

    const account = await this.accounts.findById(accountId);
    if (account.type !== 'real') {
      throw new BadRequestException(
        'Deposit addresses are only available for real accounts',
      );
    }

    return this.assignNewAddress(account.id, account.userId);
  }

  /** Returns the deposit address + on-chain balances for a single real account. */
  async getAccountDepositStatus(accountId: number): Promise<{
    address: string | null;
    onChainUsdt: number;
    onChainTrx: number;
    accountBalance: number;
  }> {
    const account = await this.accounts.findById(accountId);

    if (account.type !== 'real') {
      return {
        address: null,
        onChainUsdt: 0,
        onChainTrx: 0,
        accountBalance: Number(account.balance ?? 0),
      };
    }

    // Lazily assign an address if the real account doesn't have one yet.
    const depositAddress = await this.getOrAssignAddress(accountId);

    const balance = await this.tron.getBalance(depositAddress.address);

    if (Number(account.balance) !== balance.usdt) {
      account.balance = balance.usdt;
      await this.accounts.save(account);
    }

    return {
      address: depositAddress.address,
      onChainUsdt: balance.usdt,
      onChainTrx: balance.trx,
      accountBalance: balance.usdt,
    };
  }

  /**
   * Lazily ensures every real account has a deterministic deposit address.
   * Called when listing accounts so admins always see a TRC20 address for
   * each real account without a separate provisioning step.
   */
  async ensureAddressesForRealAccounts(): Promise<void> {
    const reals = await this.accounts.findAllReal();
    const have = await this.addressRepo.find();
    const owned = new Set(have.map((a) => a.accountId));
    for (const acc of reals) {
      if (!owned.has(acc.id)) {
        await this.assignNewAddress(acc.id, acc.userId);
      }
    }
  }

  /**
   * Returns all real accounts enriched with their TRON deposit address and
   * the on-chain USDT/TRX balance. The account `balance` is reconciled to the
   * on-chain USDT amount for real accounts.
   */
  async getRealAccountsWithWallet(): Promise<
    Array<{
      account: any;
      address: string | null;
      onChainUsdt: number | null;
      onChainTrx: number | null;
    }>
  > {
    await this.ensureAddressesForRealAccounts();
    const addresses = await this.addressRepo.find();
    const byAccount = new Map(addresses.map((a) => [a.accountId, a]));

    const result: Array<{
      account: any;
      address: string | null;
      onChainUsdt: number | null;
      onChainTrx: number | null;
    }> = [];

    for (const addr of addresses) {
      const account = await this.accounts.findById(addr.accountId);
      if (account.type !== 'real') continue;
      const balance = await this.tron.getBalance(addr.address);
      // Reconcile the account's off-chain balance to on-chain USDT.
      if (Number(account.balance) !== balance.usdt) {
        account.balance = balance.usdt;
        await this.accounts.save(account);
      }
      result.push({
        account,
        address: addr.address,
        onChainUsdt: balance.usdt,
        onChainTrx: balance.trx,
      });
    }
    return result;
  }

  /** Assigns the next HD index to an account and persists the address. */
  private async assignNewAddress(
    accountId: number,
    userId: number,
  ): Promise<DepositAddress> {
    const state = await this.ensureState();
    const index = state.nextIndex;
    const derived = this.hd.deriveFromMnemonic(this.masterSeed, index);

    const saved = await this.addressRepo.save(
      this.addressRepo.create({
        index,
        address: derived.address,
        accountId,
        userId,
        scanned: false,
      }),
    );

    state.nextIndex = index + 1;
    await this.stateRepo.save(state);

    this.logger.log(
      `Assigned deposit address ${derived.address} (index ${index}) to account #${accountId}`,
    );
    return saved;
  }

  /** Non-sensitive summary for the admin panel (no keys exposed). */
  async getState(): Promise<{ nextIndex: number; lastBlock: number; addresses: number }> {
    const state = await this.ensureState();
    const addresses = await this.addressRepo.count();
    return {
      nextIndex: state.nextIndex,
      lastBlock: state.lastBlock,
      addresses,
    };
  }

  async listDeposits(accountId?: number): Promise<WalletDeposit[]> {
    if (accountId == null) {
      return this.depositRepo.find({ order: { createdAt: 'DESC' }, take: 200 });
    }
    return this.depositRepo.find({
      where: { accountId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Credits a confirmed deposit to the account and records it as a deposit
   * transaction. Idempotent: a deposit that was already credited is ignored.
   */
  async creditDeposit(deposit: WalletDeposit): Promise<void> {
    if (deposit.status === 'credited') return;

    const account = await this.accounts.findById(deposit.accountId);
    await this.transactions.systemDeposit(
      account.id,
      Number(deposit.amount),
      `USDT-TRC20 deposit ${deposit.txId.slice(0, 12)}…`,
    );

    deposit.status = 'credited';
    await this.depositRepo.save(deposit);
    this.logger.log(
      `Credited ${deposit.amount} USDT to account #${account.id} (tx ${deposit.txId})`,
    );
  }

  private async ensureState(): Promise<WalletState> {
    let state = (await this.stateRepo.find())[0];
    if (!state) {
      state = await this.stateRepo.save(
        this.stateRepo.create({ nextIndex: 0, lastBlock: 0 }),
      );
    }
    return state;
  }
}
