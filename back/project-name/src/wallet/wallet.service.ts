import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DepositAddress, WalletDeposit, WalletState } from './wallet.entity';
import { HdWalletService } from './hd-wallet.service';
import { TronGridService } from './trongrid.service';
import { EvmRpcService, type EvmNetwork } from './evm-rpc.service';
import { AccountService } from '../account/account.service';
import { TransactionService } from '../account/transaction.service';
import {
  DEPOSIT_NETWORKS,
  DepositNetwork,
  EXPLORER_ADDRESS_URL,
  NETWORK_LABELS,
  creditNote,
  isDepositNetwork,
} from './networks';

export type NetworkDepositStatus = {
  network: DepositNetwork;
  label: string;
  address: string | null;
  onChainUsdt: number;
  explorerUrl: string | null;
};

export type AccountDepositStatus = {
  accountBalance: number;
  networks: NetworkDepositStatus[];
  /** @deprecated Prefer networks[]. Kept for older clients (TRC20). */
  address: string | null;
  onChainUsdt: number;
  onChainTrx: number;
};

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);
  private readonly enabledNetworks: DepositNetwork[];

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
    private readonly evm: EvmRpcService,
    private readonly config: ConfigService,
  ) {
    const raw = (this.config.get<string>('WALLET_NETWORKS') ??
      'trc20,bep20,erc20')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(isDepositNetwork);
    this.enabledNetworks =
      raw.length > 0 ? raw : (['trc20'] as DepositNetwork[]);
  }

  private get masterSeed(): string {
    const seed = this.config.get<string>('WALLET_MASTER_SEED');
    if (!seed || seed.trim().split(/\s+/).length < 11) {
      throw new BadRequestException(
        'Server is missing WALLET_MASTER_SEED. Generate one and store it securely.',
      );
    }
    return seed.trim();
  }

  /** Returns (or assigns) the deposit address for one account + network. */
  async getOrAssignAddress(
    accountId: number,
    network: DepositNetwork = 'trc20',
  ): Promise<DepositAddress> {
    if (!this.enabledNetworks.includes(network)) {
      throw new BadRequestException(`Network ${network} is disabled`);
    }

    const existing = await this.addressRepo.findOne({
      where: { accountId, network },
    });
    if (existing) return existing;

    const account = await this.accounts.findById(accountId);
    if (account.type !== 'real') {
      throw new BadRequestException(
        'Deposit addresses are only available for real accounts',
      );
    }

    return this.assignNewAddress(account.id, account.userId, network);
  }

  /** Multi-network deposit status for the user deposit page. */
  async getAccountDepositStatus(
    accountId: number,
  ): Promise<AccountDepositStatus> {
    const account = await this.accounts.findById(accountId);
    const accountBalance = Number(account.balance ?? 0);

    if (account.type !== 'real') {
      return {
        accountBalance,
        networks: this.enabledNetworks.map((n) => ({
          network: n,
          label: NETWORK_LABELS[n],
          address: null,
          onChainUsdt: 0,
          explorerUrl: null,
        })),
        address: null,
        onChainUsdt: 0,
        onChainTrx: 0,
      };
    }

    const networks: NetworkDepositStatus[] = [];
    let trc20Address: string | null = null;
    let trc20Usdt = 0;
    let trc20Trx = 0;

    for (const network of this.enabledNetworks) {
      const row = await this.getOrAssignAddress(accountId, network);
      const onChainUsdt = await this.getOnChainUsdt(network, row.address);
      let onChainTrx = 0;
      if (network === 'trc20') {
        const bal = await this.tron.getBalance(row.address);
        onChainTrx = bal.trx;
        trc20Address = row.address;
        trc20Usdt = onChainUsdt;
        trc20Trx = onChainTrx;
      }
      networks.push({
        network,
        label: NETWORK_LABELS[network],
        address: row.address,
        onChainUsdt,
        explorerUrl: EXPLORER_ADDRESS_URL[network](row.address),
      });
    }

    return {
      accountBalance,
      networks,
      address: trc20Address,
      onChainUsdt: trc20Usdt,
      onChainTrx: trc20Trx,
    };
  }

  private async getOnChainUsdt(
    network: DepositNetwork,
    address: string,
  ): Promise<number> {
    if (network === 'trc20') {
      return (await this.tron.getBalance(address)).usdt;
    }
    return this.evm.getUsdtBalance(network as EvmNetwork, address);
  }

  /** Ensure every real account has an address on each enabled network. */
  async ensureAddressesForRealAccounts(): Promise<void> {
    const reals = await this.accounts.findAllReal();
    for (const network of this.enabledNetworks) {
      const have = await this.addressRepo.find({ where: { network } });
      const owned = new Set(have.map((a) => a.accountId));
      for (const acc of reals) {
        if (!owned.has(acc.id)) {
          await this.assignNewAddress(acc.id, acc.userId, network);
        }
      }
    }
  }

  async getRealAccountsWithWallet(): Promise<
    Array<{
      account: any;
      addresses: Partial<Record<DepositNetwork, string>>;
      onChainUsdt: Partial<Record<DepositNetwork, number>>;
      /** @deprecated TRC20 only */
      address: string | null;
      onChainTrx: number | null;
    }>
  > {
    await this.ensureAddressesForRealAccounts();
    const all = await this.addressRepo.find();
    const byAccount = new Map<number, DepositAddress[]>();
    for (const a of all) {
      const list = byAccount.get(a.accountId) ?? [];
      list.push(a);
      byAccount.set(a.accountId, list);
    }

    const result: Array<{
      account: any;
      addresses: Partial<Record<DepositNetwork, string>>;
      onChainUsdt: Partial<Record<DepositNetwork, number>>;
      address: string | null;
      onChainTrx: number | null;
    }> = [];

    for (const [accountId, addrs] of byAccount) {
      const account = await this.accounts.findById(accountId);
      if (account.type !== 'real') continue;

      const addresses: Partial<Record<DepositNetwork, string>> = {};
      const onChainUsdt: Partial<Record<DepositNetwork, number>> = {};
      let address: string | null = null;
      let onChainTrx: number | null = null;

      for (const row of addrs) {
        addresses[row.network] = row.address;
        const usdt = await this.getOnChainUsdt(row.network, row.address);
        onChainUsdt[row.network] = usdt;
        if (row.network === 'trc20') {
          address = row.address;
          onChainTrx = (await this.tron.getBalance(row.address)).trx;
        }
      }

      result.push({ account, addresses, onChainUsdt, address, onChainTrx });
    }
    return result;
  }

  private async assignNewAddress(
    accountId: number,
    userId: number,
    network: DepositNetwork,
  ): Promise<DepositAddress> {
    const state = await this.ensureState(network);
    const index = state.nextIndex;
    const derived = this.hd.deriveForNetwork(this.masterSeed, network, index);

    const saved = await this.addressRepo.save(
      this.addressRepo.create({
        index,
        network,
        address: derived.address,
        accountId,
        userId,
        scanned: false,
      }),
    );

    state.nextIndex = index + 1;
    await this.stateRepo.save(state);

    this.logger.log(
      `Assigned ${network} address ${derived.address} (index ${index}) to account #${accountId}`,
    );
    return saved;
  }

  async getState(): Promise<{
    networks: Array<{
      network: DepositNetwork;
      nextIndex: number;
      lastBlock: number;
      addresses: number;
    }>;
  }> {
    const networks: Array<{
      network: DepositNetwork;
      nextIndex: number;
      lastBlock: number;
      addresses: number;
    }> = [];
    for (const network of DEPOSIT_NETWORKS) {
      const state = await this.ensureState(network);
      const addresses = await this.addressRepo.count({ where: { network } });
      networks.push({
        network,
        nextIndex: state.nextIndex,
        lastBlock: Number(state.lastBlock),
        addresses,
      });
    }
    return { networks };
  }

  async setLastBlock(network: DepositNetwork, block: number): Promise<void> {
    const state = await this.ensureState(network);
    if (block > Number(state.lastBlock)) {
      state.lastBlock = block;
      await this.stateRepo.save(state);
    }
  }

  async getLastBlock(network: DepositNetwork): Promise<number> {
    const state = await this.ensureState(network);
    return Number(state.lastBlock ?? 0);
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

  async creditDeposit(deposit: WalletDeposit): Promise<void> {
    if (deposit.status === 'credited') return;

    const network = (deposit.network ?? 'trc20') as DepositNetwork;
    const account = await this.accounts.findById(deposit.accountId);
    await this.transactions.systemDeposit(
      account.id,
      Number(deposit.amount),
      creditNote(network, deposit.txId),
    );

    deposit.status = 'credited';
    await this.depositRepo.save(deposit);
    this.logger.log(
      `Credited ${deposit.amount} USDT (${network}) to account #${account.id} (tx ${deposit.txId})`,
    );
  }

  /**
   * Admin / recovery: credit an EVM USDT deposit by tx hash.
   * Uses receipt logs (works when eth_getLogs is rate-limited).
   */
  async creditEvmTx(network: EvmNetwork, txId: string) {
    const transfers = await this.evm.transfersFromTx(network, txId);
    if (transfers.length === 0) {
      throw new BadRequestException(
        'No USDT transfer found in this transaction receipt.',
      );
    }

    const credited: WalletDeposit[] = [];
    for (const t of transfers) {
      const addr = await this.addressRepo.findOne({
        where: { network, address: t.to },
      });
      // Some rows may be checksum-cased — try lowercase match
      const row =
        addr ??
        (
          await this.addressRepo
            .createQueryBuilder('a')
            .where('a.network = :network', { network })
            .andWhere('LOWER(a.address) = :to', { to: t.to.toLowerCase() })
            .getOne()
        );
      if (!row) {
        this.logger.warn(
          `Ignoring ${network} tx ${txId}: to=${t.to} is not a deposit address`,
        );
        continue;
      }

      let deposit = await this.depositRepo.findOne({
        where: { network, txId: t.txId },
      });
      if (!deposit) {
        const amount = this.evm.rawToUsdt(network, t.valueRaw);
        if (amount <= 0) continue;
        deposit = await this.depositRepo.save(
          this.depositRepo.create({
            network,
            txId: t.txId,
            address: row.address.toLowerCase(),
            accountId: row.accountId,
            userId: row.userId,
            amount,
            status: 'pending',
            blockNumber: t.blockNumber,
          }),
        );
      }
      await this.creditDeposit(deposit);
      credited.push(deposit);
    }

    if (credited.length === 0) {
      throw new BadRequestException(
        'Transaction did not pay any known deposit address.',
      );
    }
    return credited;
  }

  private async ensureState(network: DepositNetwork): Promise<WalletState> {
    let state = await this.stateRepo.findOne({ where: { network } });
    if (!state) {
      // Migrate legacy singleton row (no network / default) once for trc20
      if (network === 'trc20') {
        const legacy = (await this.stateRepo.find())[0];
        if (legacy && !(legacy as any).network) {
          (legacy as any).network = 'trc20';
          return this.stateRepo.save(legacy);
        }
      }
      state = await this.stateRepo.save(
        this.stateRepo.create({ network, nextIndex: 0, lastBlock: 0 }),
      );
    }
    return state;
  }
}
