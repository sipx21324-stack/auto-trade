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
import { EvmSendService } from './evm-send.service';
import { GasWalletService } from './gas-wallet.service';
import { AccountService } from '../account/account.service';
import { TransactionService } from '../account/transaction.service';
import { LedgerService } from '../account/ledger.service';
import { LBankService } from '../lbank/lbank.service';
import { ToobitService } from '../toobit/toobit.service';
import { ExchangeOpsService } from './exchange-ops.service';
import {
  DEPOSIT_NETWORKS,
  DepositAsset,
  DepositNetwork,
  EVM_DEPOSIT_NETWORKS,
  ERC20_EXTRA_TOKENS,
  EXPLORER_ADDRESS_URL,
  EXPLORER_TX_URL,
  NETWORK_ASSETS,
  NETWORK_LABELS,
  creditNote,
  isDepositNetwork,
  isEvmDepositNetwork,
} from './networks';

export type AssetOnChainBalances = Partial<Record<DepositAsset, number>>;

export type NetworkDepositStatus = {
  network: DepositNetwork;
  label: string;
  address: string | null;
  onChainUsdt: number;
  /** Per-asset on-chain balances for this deposit address. */
  onChainAssets: AssetOnChainBalances;
  /** Assets accepted on this network. */
  assets: DepositAsset[];
  explorerUrl: string | null;
};

export type AccountDepositStatus = {
  /** USDT trading wallet */
  accountBalance: number;
  /** Separate EUR wallet */
  balanceEur: number;
  /** Separate GBP wallet */
  balanceGbp: number;
  balanceEth: number;
  balanceBtc: number;
  balanceGold: number;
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
  private static readonly ONCHAIN_CACHE_TTL_MS = 30_000;
  /** accountId → last on-chain USDT sum (all deposit networks). */
  private readonly onChainSumCache = new Map<
    number,
    { at: number; usdt: number }
  >();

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
    private readonly evmSend: EvmSendService,
    private readonly gasWallet: GasWalletService,
    private readonly lbank: LBankService,
    private readonly toobit: ToobitService,
    private readonly ledger: LedgerService,
    private readonly exchangeOps: ExchangeOpsService,
    private readonly config: ConfigService,
  ) {
    const raw = (this.config.get<string>('WALLET_NETWORKS') ??
      'trc20,bep20,erc20,polygon,arbitrum,base,solana')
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
    const balanceEur = Number(account.balanceEur ?? 0);
    const balanceGbp = Number(account.balanceGbp ?? 0);
    const balanceEth = Number(account.balanceEth ?? 0);
    const balanceBtc = Number(account.balanceBtc ?? 0);
    const balanceGold = Number(account.balanceGold ?? 0);

    if (account.type !== 'real') {
      return {
        accountBalance,
        balanceEur,
        balanceGbp,
        balanceEth,
        balanceBtc,
        balanceGold,
        networks: this.enabledNetworks.map((n) => ({
          network: n,
          label: NETWORK_LABELS[n],
          address: null,
          onChainUsdt: 0,
          onChainAssets: {},
          assets: NETWORK_ASSETS[n],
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
      try {
        const row = await this.getOrAssignAddress(accountId, network);
        const onChainAssets = await this.getOnChainAssets(network, row.address);
        let onChainTrx = 0;
        if (network === 'trc20') {
          const bal = await this.tron.getBalance(row.address);
          onChainTrx = bal.trx;
          trc20Address = row.address;
          trc20Usdt = onChainAssets.USDT ?? 0;
          trc20Trx = onChainTrx;
        }
        networks.push({
          network,
          label: NETWORK_LABELS[network],
          address: row.address,
          onChainUsdt: onChainAssets.USDT ?? 0,
          onChainAssets,
          assets: NETWORK_ASSETS[network],
          explorerUrl: EXPLORER_ADDRESS_URL[network](row.address),
        });
      } catch (err) {
        this.logger.error(
          `deposit-status ${network} account#${accountId}: ${(err as Error).message}`,
        );
        networks.push({
          network,
          label: NETWORK_LABELS[network],
          address: null,
          onChainUsdt: 0,
          onChainAssets: {},
          assets: NETWORK_ASSETS[network],
          explorerUrl: null,
        });
      }
    }

    return {
      accountBalance,
      balanceEur,
      balanceGbp,
      balanceEth,
      balanceBtc,
      balanceGold,
      networks,
      address: trc20Address,
      onChainUsdt: trc20Usdt,
      onChainTrx: trc20Trx,
    };
  }

  private async getOnChainAssets(
    network: DepositNetwork,
    address: string,
  ): Promise<AssetOnChainBalances> {
    const out: AssetOnChainBalances = {};
    if (network === 'solana') {
      out.SOL = await this.getSolanaBalance(address);
      return out;
    }
    if (network === 'trc20') {
      out.USDT = (await this.tron.getBalance(address)).usdt;
      return out;
    }
    const evmNet = network as EvmNetwork;
    out.USDT = await this.evm.getUsdtBalance(evmNet, address);
    if (network === 'erc20') {
      out.ETH = await this.evm.getNativeBalance(evmNet, address);
      for (const t of ERC20_EXTRA_TOKENS) {
        out[t.asset] = await this.evm.getErc20Balance(
          evmNet,
          address,
          t.contract,
          t.decimals,
        );
      }
    }
    return out;
  }

  private async getSolanaBalance(address: string): Promise<number> {
    const rpc =
      this.config.get<string>('SOL_RPC_URL') ??
      'https://api.mainnet-beta.solana.com';
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBalance',
          params: [address],
        }),
      });
      const json = (await res.json()) as {
        result?: { value?: number };
      };
      const lamports = Number(json.result?.value ?? 0);
      return lamports / 1e9;
    } catch (err) {
      this.logger.warn(
        `SOL balance failed for ${address}: ${(err as Error).message}`,
      );
      return 0;
    }
  }

  private async getOnChainUsdt(
    network: DepositNetwork,
    address: string,
  ): Promise<number> {
    if (network === 'solana') return 0;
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
    // Reuse the same 0x across EVM chains for one account (exchange UX).
    if (isEvmDepositNetwork(network)) {
      const existing = await this.addressRepo.find({ where: { accountId } });
      const sibling = existing.find((a) => isEvmDepositNetwork(a.network));
      if (sibling) {
        const saved = await this.addressRepo.save(
          this.addressRepo.create({
            index: sibling.index,
            network,
            address: sibling.address,
            accountId,
            userId,
            scanned: false,
          }),
        );
        this.logger.log(
          `Reused EVM address ${sibling.address} (index ${sibling.index}) as ${network} for account #${accountId}`,
        );
        return saved;
      }

      let index = 0;
      for (const n of EVM_DEPOSIT_NETWORKS) {
        const st = await this.ensureState(n);
        index = Math.max(index, st.nextIndex);
      }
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
      for (const n of EVM_DEPOSIT_NETWORKS) {
        const st = await this.ensureState(n);
        if (st.nextIndex <= index) {
          st.nextIndex = index + 1;
          await this.stateRepo.save(st);
        }
      }
      this.logger.log(
        `Assigned ${network} address ${derived.address} (index ${index}) to account #${accountId}`,
      );
      return saved;
    }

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
    const asset = (
      (deposit.asset ?? 'USDT') as string
    ).toUpperCase() as DepositAsset;
    const account = await this.accounts.findById(deposit.accountId);

    if (asset === 'SOL') {
      // SOL ledger column not yet on Account — mark credited for history only
      this.logger.warn(
        `SOL deposit #${deposit.id} recorded but SOL ledger not live yet`,
      );
      deposit.status = 'credited';
      await this.depositRepo.save(deposit);
      return;
    }

    const currency =
      asset === 'ETH' || asset === 'BTC' || asset === 'GOLD' || asset === 'USDT'
        ? asset
        : 'USDT';

    await this.transactions.systemDeposit(
      account.id,
      Number(deposit.amount),
      creditNote(network, currency, deposit.txId),
      {
        refTable: 'wallet_deposits',
        refId: deposit.id,
        externalTxId: deposit.txId,
        currency,
        meta: { network, asset: currency },
      },
    );

    deposit.status = 'credited';
    await this.depositRepo.save(deposit);
    this.logger.log(
      `Credited ${deposit.amount} ${currency} (${network}) to account #${account.id} (tx ${deposit.txId})`,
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
        where: { network, txId: t.txId, asset: 'USDT' },
      });
      if (!deposit) {
        const amount = this.evm.rawToUsdt(network, t.valueRaw);
        if (amount <= 0) continue;
        deposit = await this.depositRepo.save(
          this.depositRepo.create({
            network,
            asset: 'USDT',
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

  /**
   * Admin: on-chain USDT transfer from an account deposit address → LBank deposit address.
   * Default network BEP20. Does not debit the ledger (funds leave the HD address).
   */
  async transferToLbank(params: {
    accountId: number;
    network?: EvmNetwork;
    amount: number;
  }) {
    const network: EvmNetwork =
      params.network === 'erc20' ? 'erc20' : 'bep20';
    const amount = Number(params.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }

    const account = await this.accounts.findById(params.accountId);
    if (account.type !== 'real') {
      throw new BadRequestException('Only real accounts have deposit wallets');
    }

    const addrRow = await this.getOrAssignAddress(account.id, network);
    const derived = this.hd.deriveForNetwork(
      this.masterSeed,
      network,
      addrRow.index,
    );
    if (derived.address.toLowerCase() !== addrRow.address.toLowerCase()) {
      throw new BadRequestException(
        'Derived address mismatch — refuse to sign (check WALLET_MASTER_SEED)',
      );
    }

    const onChain = await this.evm.getUsdtBalance(network, addrRow.address);
    if (onChain + 1e-8 < amount) {
      throw new BadRequestException(
        `On-chain ${network} USDT is ${onChain}, need ${amount}`,
      );
    }

    const deposit = await this.lbank.getDepositAddress('usdt', network);
    if (!/^0x[a-fA-F0-9]{40}$/.test(deposit.address)) {
      throw new BadRequestException(
        `LBank returned non-EVM deposit address: ${deposit.address}`,
      );
    }

    const sent = await this.evmSend.sendUsdt({
      network,
      privateKeyHex: derived.privateKey,
      to: deposit.address,
      amount,
    });

    this.logger.warn(
      `Admin transferred ${amount} USDT ${network} account#${account.id} → LBank ${deposit.address} tx=${sent.txId}`,
    );

    return {
      ...sent,
      accountId: account.id,
      lbank: {
        address: deposit.address,
        memo: deposit.memo,
        networkName: deposit.networkName,
        coin: deposit.coin,
      },
      remainingOnChainApprox: Math.max(0, onChain - amount),
      explorerFrom: EXPLORER_ADDRESS_URL[network](addrRow.address),
      explorerTx: EXPLORER_TX_URL[network](sent.txId),
    };
  }

  /** Admin preview: balances + LBank deposit address (no send). */
  async transferToLbankPreview(params: {
    accountId: number;
    network?: EvmNetwork;
  }) {
    const network: EvmNetwork =
      params.network === 'erc20' ? 'erc20' : 'bep20';
    const addrRow = await this.getOrAssignAddress(params.accountId, network);
    const onChainUsdt = await this.evm.getUsdtBalance(network, addrRow.address);
    const native = await this.evmSend.getNativeBalance(network, addrRow.address);
    const lbank = await this.lbank.getDepositAddress('usdt', network);
    const spot = await this.lbank.getSpotUsdt();
    return {
      accountId: params.accountId,
      network,
      fromAddress: addrRow.address,
      onChainUsdt,
      nativeBalance: native,
      nativeSymbol: network === 'bep20' ? 'BNB' : 'ETH',
      lbankDeposit: lbank,
      lbankSpotUsdt: spot.usable,
    };
  }

  /**
   * Admin: on-chain USDT from account HD wallet → Toobit deposit address.
   * BEP20 maps to Toobit chainType BSC.
   */
  async transferToToobit(params: {
    accountId: number;
    network?: EvmNetwork;
    amount: number;
    /** Merged into exchange_ops / ledger meta (e.g. source: user_prepare_real_auto). */
    meta?: Record<string, unknown>;
  }) {
    const network: EvmNetwork =
      params.network === 'erc20' ? 'erc20' : 'bep20';
    const amount = Number(params.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }

    const account = await this.accounts.findById(params.accountId);
    if (account.type !== 'real') {
      throw new BadRequestException('Only real accounts have deposit wallets');
    }

    const addrRow = await this.getOrAssignAddress(account.id, network);
    const derived = this.hd.deriveForNetwork(
      this.masterSeed,
      network,
      addrRow.index,
    );
    if (derived.address.toLowerCase() !== addrRow.address.toLowerCase()) {
      throw new BadRequestException(
        'Derived address mismatch — refuse to sign (check WALLET_MASTER_SEED)',
      );
    }

    const onChain = await this.evm.getUsdtBalance(network, addrRow.address);
    if (onChain + 1e-8 < amount) {
      throw new BadRequestException(
        `On-chain ${network} USDT is ${onChain}, need ${amount}`,
      );
    }

    const deposit = await this.toobit.getDepositAddress('USDT', network);
    if (!/^0x[a-fA-F0-9]{40}$/.test(deposit.address)) {
      throw new BadRequestException(
        `Toobit returned non-EVM deposit address: ${deposit.address}`,
      );
    }
    if (deposit.minQuantity != null && amount < Number(deposit.minQuantity)) {
      throw new BadRequestException(
        `Amount ${amount} below Toobit min deposit ${deposit.minQuantity}`,
      );
    }

    // BSC only: top up BNB from master gas wallet if deposit address is dry
    let gasTopup: Awaited<
      ReturnType<GasWalletService['ensureBnbGas']>
    > | null = null;
    if (network === 'bep20') {
      gasTopup = await this.gasWallet.ensureBnbGas(addrRow.address);
    }

    const sent = await this.evmSend.sendUsdt({
      network,
      privateKeyHex: derived.privateKey,
      to: deposit.address,
      amount,
    });

    this.logger.warn(
      `Admin transferred ${amount} USDT ${network} account#${account.id} → Toobit ${deposit.address} (${deposit.chainType}) tx=${sent.txId}`,
    );

    try {
      await this.exchangeOps.record({
        venue: 'toobit',
        op: 'transfer_to_exchange',
        accountId: account.id,
        userId: account.userId,
        amount,
        externalId: sent.txId,
        status: 'submitted',
        meta: {
          network,
          toAddress: deposit.address,
          chainType: deposit.chainType,
          explorerTx: EXPLORER_TX_URL[network](sent.txId),
          gasTopup: gasTopup ?? null,
          ...(params.meta ?? {}),
        },
      });
      await this.ledger.post({
        type: 'transfer_to_exchange',
        direction: 'debit',
        amount,
        accountId: account.id,
        userId: account.userId,
        currency: 'USDT',
        balanceAfter: Number(account.balance),
        externalTxId: sent.txId,
        refTable: 'exchange_ops',
        meta: {
          venue: 'toobit',
          network,
          custody: 'hd_to_exchange',
          note: 'On-chain HD → Toobit; platform ledger balance unchanged',
          ...(params.meta ?? {}),
        },
      });
    } catch (err) {
      this.logger.warn(`accounting transferToToobit failed: ${String(err)}`);
    }

    return {
      ...sent,
      accountId: account.id,
      exchange: 'toobit',
      gasTopup,
      toobit: {
        address: deposit.address,
        memo: deposit.memo,
        chainType: deposit.chainType,
        coin: deposit.coin,
        minQuantity: deposit.minQuantity,
      },
      remainingOnChainApprox: Math.max(0, onChain - amount),
      explorerFrom: EXPLORER_ADDRESS_URL[network](addrRow.address),
      explorerTx: EXPLORER_TX_URL[network](sent.txId),
    };
  }

  /**
   * Sum on-chain USDT across deposit addresses for each account.
   * Cached briefly so admin auto-sub polling does not hammer RPCs.
   */
  async getOnChainUsdtSumByAccountIds(
    accountIds: number[],
  ): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    const ids = [
      ...new Set(
        accountIds.filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];
    if (ids.length === 0) return out;

    const now = Date.now();
    const missing: number[] = [];
    for (const id of ids) {
      const hit = this.onChainSumCache.get(id);
      if (hit && now - hit.at < WalletService.ONCHAIN_CACHE_TTL_MS) {
        out.set(id, hit.usdt);
      } else {
        missing.push(id);
      }
    }
    if (missing.length === 0) return out;

    const addrs = await this.addressRepo
      .createQueryBuilder('a')
      .where('a.accountId IN (:...ids)', { ids: missing })
      .getMany();

    const byAccount = new Map<number, DepositAddress[]>();
    for (const a of addrs) {
      const list = byAccount.get(a.accountId) ?? [];
      list.push(a);
      byAccount.set(a.accountId, list);
    }

    await Promise.all(
      missing.map(async (accountId) => {
        const rows = byAccount.get(accountId) ?? [];
        let sum = 0;
        for (const row of rows) {
          try {
            sum += await this.getOnChainUsdt(row.network, row.address);
          } catch (err) {
            this.logger.warn(
              `on-chain USDT read failed account#${accountId} ${row.network}: ${(err as Error).message}`,
            );
          }
        }
        const rounded = Number(sum.toFixed(6));
        this.onChainSumCache.set(accountId, { at: Date.now(), usdt: rounded });
        out.set(accountId, rounded);
      }),
    );

    return out;
  }

  async transferToToobitPreview(params: {
    accountId: number;
    network?: EvmNetwork;
  }) {
    const network: EvmNetwork =
      params.network === 'erc20' ? 'erc20' : 'bep20';
    const addrRow = await this.getOrAssignAddress(params.accountId, network);
    const onChainUsdt = await this.evm.getUsdtBalance(network, addrRow.address);
    const native = await this.evmSend.getNativeBalance(network, addrRow.address);
    const toobitDeposit = await this.toobit.getDepositAddress('USDT', network);
    const spot = await this.toobit.getSpotUsdt();
    let gasWallet: Awaited<
      ReturnType<GasWalletService['getStatus']>
    > | null = null;
    if (network === 'bep20') {
      try {
        gasWallet = await this.gasWallet.getStatus();
      } catch (err) {
        this.logger.warn(
          `Gas wallet status unavailable: ${(err as Error).message}`,
        );
      }
    }
    return {
      accountId: params.accountId,
      network,
      exchange: 'toobit',
      fromAddress: addrRow.address,
      onChainUsdt,
      nativeBalance: native,
      nativeSymbol: network === 'bep20' ? 'BNB' : 'ETH',
      needsGasTopup: network === 'bep20' && native < (gasWallet?.minBnb ?? 0.0004),
      gasWallet,
      toobitDeposit,
      toobitSpotUsdt: spot.usable,
    };
  }

  /** Admin: BSC master gas wallet status. */
  getBscGasWalletStatus() {
    return this.gasWallet.getStatus();
  }

  /** Admin: manually top up BNB onto an account deposit address. */
  async topupAccountBnb(accountId: number, amount?: number) {
    const addrRow = await this.getOrAssignAddress(accountId, 'bep20');
    const amt = amount != null && amount > 0 ? amount : this.gasWallet.topupBnb;
    const topup = await this.gasWallet.sendBnb(addrRow.address, amt);
    const balanceAfter = await this.evmSend.getNativeBalance(
      'bep20',
      addrRow.address,
    );
    return {
      accountId,
      address: addrRow.address,
      balanceAfter,
      topup,
    };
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
