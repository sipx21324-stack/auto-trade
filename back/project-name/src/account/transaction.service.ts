import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transaction } from './transaction.entity';
import { TransactionDto } from './dto/transaction.dto';
import { AccountService } from './account.service';
import { LedgerService } from './ledger.service';
import { User } from '../user/user.entity';

@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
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
    },
  ): Promise<Transaction> {
    const account = await this.accounts.findById(accountId);
    const tx = this.repo.create({
      kind: 'deposit',
      amount,
      currency: account.currency ?? 'USDT',
      note,
      accountId: account.id,
      userId: account.userId,
    });
    const saved = await this.repo.save(tx);
    await this.accounts.addBalance(account.id, amount);
    try {
      const refreshed = await this.accounts.findById(account.id);
      await this.ledger.post({
        type: 'deposit',
        direction: 'credit',
        amount,
        accountId: account.id,
        userId: account.userId,
        currency: account.currency ?? 'USDT',
        balanceAfter: Number(refreshed.balance),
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
