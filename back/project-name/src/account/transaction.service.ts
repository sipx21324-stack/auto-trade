import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Transaction } from './transaction.entity';
import { TransactionDto } from './dto/transaction.dto';
import { AccountService } from './account.service';
import { LedgerService } from './ledger.service';
import { User } from '../user/user.entity';

export type AdminWithdrawalRow = Transaction & {
  userEmail: string | null;
  userName: string | null;
  accountLabel: string | null;
};

@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
  ) {}

  async create(
    accountId: number,
    dto: TransactionDto,
    requester: User,
  ): Promise<Transaction> {
    const account = await this.accounts.findOne(accountId, requester);

    // Rule: only real accounts support withdrawals.
    if (dto.kind === 'withdrawal' && account.type !== 'real') {
      throw new BadRequestException(
        'Withdrawals are only available on real accounts',
      );
    }

    const amount = Number(dto.amount);
    if (dto.kind === 'withdrawal' && amount > Number(account.balance)) {
      throw new BadRequestException('Insufficient balance');
    }

    const currency = dto.currency ?? account.currency;
    const tx = this.repo.create({
      kind: dto.kind,
      amount,
      currency,
      note: dto.note ?? null,
      accountId: account.id,
      userId: account.userId,
    });

    const saved = await this.repo.save(tx);

    // Keep the account balance in sync.
    const delta = dto.kind === 'deposit' ? amount : -amount;
    await this.accounts.applyBalance(
      account.id,
      Number(account.balance) + delta,
      requester,
    );

    try {
      const refreshed = await this.accounts.findById(account.id);
      await this.ledger.post({
        type: dto.kind === 'deposit' ? 'deposit' : 'withdrawal',
        direction: dto.kind === 'deposit' ? 'credit' : 'debit',
        amount,
        accountId: account.id,
        userId: account.userId,
        currency,
        balanceAfter: Number(refreshed.balance),
        refTable: 'transactions',
        refId: saved.id,
        meta: { note: dto.note ?? null, source: 'api' },
      });
    } catch (err) {
      this.logger.warn(`ledger ${dto.kind} failed: ${String(err)}`);
    }

    return saved;
  }

  async listForAccount(
    accountId: number,
    requester: User,
  ): Promise<Transaction[]> {
    // Verifies ownership before returning anything.
    await this.accounts.findOne(accountId, requester);
    return this.repo.find({
      where: { accountId },
      order: { createdAt: 'DESC' },
    });
  }

  /** Admin: all withdrawal requests, newest first (with user + account labels). */
  async listWithdrawalsAdmin(limit = 200): Promise<AdminWithdrawalRow[]> {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const rows = await this.repo.find({
      where: { kind: 'withdrawal' },
      order: { createdAt: 'DESC' },
      take,
    });
    if (rows.length === 0) return [];

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const accountIds = [...new Set(rows.map((r) => r.accountId))];

    const [users, accounts] = await Promise.all([
      this.users.find({ where: { id: In(userIds) } }),
      this.accounts.findByIds(accountIds),
    ]);

    const userById = new Map(users.map((u) => [u.id, u]));
    const accountById = new Map(accounts.map((a) => [a.id, a]));

    return rows.map((r) => {
      const u = userById.get(r.userId);
      const a = accountById.get(r.accountId);
      return Object.assign(r, {
        userEmail: u?.email ?? null,
        userName: u?.name ?? null,
        accountLabel: a?.label ?? null,
      }) as AdminWithdrawalRow;
    });
  }

  /**
   * Records a deposit made by the system itself (e.g. an on-chain USDT-TRC20
   * credit detected by the wallet watcher). Bypasses the per-request owner
   * guard because the caller is trusted infrastructure.
   */
  async systemDeposit(
    accountId: number,
    amount: number,
    note: string,
    opts?: {
      refTable?: string;
      refId?: number;
      externalTxId?: string;
      meta?: Record<string, unknown>;
      /** Ledger currency — default USDT (account.balance). */
      currency?: 'USDT' | 'ETH' | 'BTC' | 'GOLD' | 'EUR' | 'GBP';
    },
  ): Promise<Transaction> {
    const account = await this.accounts.findById(accountId);
    const currency = (opts?.currency ?? account.currency ?? 'USDT').toUpperCase() as
      | 'USDT'
      | 'ETH'
      | 'BTC'
      | 'GOLD'
      | 'EUR'
      | 'GBP';
    const tx = this.repo.create({
      kind: 'deposit',
      amount,
      currency,
      note,
      accountId: account.id,
      userId: account.userId,
    });
    const saved = await this.repo.save(tx);
    if (currency === 'USDT') {
      await this.accounts.addBalance(account.id, amount);
    } else {
      await this.accounts.addAssetBalance(account.id, currency, amount);
    }
    try {
      const refreshed = await this.accounts.findById(account.id);
      await this.ledger.post({
        type: 'deposit',
        direction: 'credit',
        amount,
        accountId: account.id,
        userId: account.userId,
        currency,
        balanceAfter: this.accounts.getAssetBalance(refreshed, currency),
        refTable: opts?.refTable ?? 'transactions',
        refId: opts?.refId ?? saved.id,
        externalTxId: opts?.externalTxId ?? null,
        meta: { note, source: 'system', ...(opts?.meta ?? {}) },
      });
    } catch (err) {
      this.logger.warn(`ledger systemDeposit failed: ${String(err)}`);
    }
    return saved;
  }
}
