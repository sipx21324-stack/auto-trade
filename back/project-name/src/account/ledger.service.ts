import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  LedgerDirection,
  LedgerEntry,
  LedgerStatus,
  LedgerType,
} from './ledger-entry.entity';
import { Account } from './account.entity';

export type LedgerPostInput = {
  type: LedgerType;
  direction: LedgerDirection;
  amount: number;
  accountId: number;
  userId: number;
  currency?: string;
  status?: LedgerStatus;
  refTable?: string | null;
  refId?: number | null;
  externalTxId?: string | null;
  meta?: Record<string, unknown> | null;
  /** If omitted, snapshot from current account.balance after caller mutated it. */
  balanceAfter?: number | null;
};

@Injectable()
export class LedgerService {
  constructor(
    @InjectRepository(LedgerEntry)
    private readonly repo: Repository<LedgerEntry>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  async post(input: LedgerPostInput): Promise<LedgerEntry> {
    const amount = Math.abs(Number(input.amount));
    if (!(amount > 0) && input.type !== 'adjustment') {
      // Allow zero only for void/adjustment edge cases — skip otherwise
      if (!(amount >= 0)) {
        throw new Error('ledger amount invalid');
      }
    }

    let balanceAfter = input.balanceAfter ?? null;
    if (balanceAfter == null) {
      const account = await this.accounts.findOne({
        where: { id: input.accountId },
      });
      if (account) balanceAfter = Number(account.balance);
    }

    const row = this.repo.create({
      type: input.type,
      direction: input.direction,
      amount,
      balanceAfter,
      currency: input.currency ?? 'USDT',
      status: input.status ?? 'posted',
      accountId: input.accountId,
      userId: input.userId,
      refTable: input.refTable ?? null,
      refId: input.refId ?? null,
      externalTxId: input.externalTxId ?? null,
      meta: input.meta ?? null,
    });
    return this.repo.save(row);
  }

  async listByAccount(
    accountId: number,
    opts?: { type?: LedgerType; limit?: number },
  ): Promise<LedgerEntry[]> {
    const qb = this.repo
      .createQueryBuilder('e')
      .where('e.accountId = :accountId', { accountId })
      .orderBy('e.createdAt', 'DESC')
      .take(Math.min(opts?.limit ?? 200, 500));
    if (opts?.type) qb.andWhere('e.type = :type', { type: opts.type });
    return qb.getMany();
  }

  async listByUser(
    userId: number,
    opts?: { limit?: number },
  ): Promise<LedgerEntry[]> {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: Math.min(opts?.limit ?? 200, 500),
    });
  }

  /**
   * Per-user realized PnL from bet_payout / exchange_pnl ledger rows.
   */
  async userPnlSummary(): Promise<
    Array<{
      userId: number;
      payoutCredits: number;
      realizedPnlUsd: number;
      entryCount: number;
    }>
  > {
    const rows = await this.repo
      .createQueryBuilder('e')
      .select('e.userId', 'userId')
      .addSelect('COUNT(*)', 'entryCount')
      .addSelect(
        `COALESCE(SUM(CASE WHEN e.type = 'bet_payout' AND e.direction = 'credit' THEN e.amount ELSE 0 END), 0)`,
        'payoutCredits',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN e.meta->>'realizedPnlUsd' IS NOT NULL THEN CAST(e.meta->>'realizedPnlUsd' AS DECIMAL) ELSE 0 END), 0)`,
        'realizedPnlUsd',
      )
      .where(`e.type IN ('bet_payout', 'exchange_pnl')`)
      .andWhere(`e.status = 'posted'`)
      .groupBy('e.userId')
      .getRawMany();

    return rows.map((r) => ({
      userId: Number(r.userId),
      payoutCredits: Number(r.payoutCredits) || 0,
      realizedPnlUsd: Number(r.realizedPnlUsd) || 0,
      entryCount: Number(r.entryCount) || 0,
    }));
  }
}
