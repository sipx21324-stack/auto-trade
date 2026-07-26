import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ExchangeOp,
  ExchangeOpStatus,
  ExchangeOpType,
  ExchangeVenue,
} from './exchange-op.entity';

export type ExchangeOpInput = {
  venue?: ExchangeVenue;
  op: ExchangeOpType;
  accountId?: number | null;
  userId?: number | null;
  betId?: number | null;
  amount?: number | null;
  leverage?: number | null;
  side?: string | null;
  notional?: number | null;
  externalId?: string | null;
  status?: ExchangeOpStatus;
  realizedPnl?: number | null;
  meta?: Record<string, unknown> | null;
};

@Injectable()
export class ExchangeOpsService {
  constructor(
    @InjectRepository(ExchangeOp)
    private readonly repo: Repository<ExchangeOp>,
  ) {}

  async record(input: ExchangeOpInput): Promise<ExchangeOp> {
    const row = this.repo.create({
      venue: input.venue ?? 'toobit',
      op: input.op,
      accountId: input.accountId ?? null,
      userId: input.userId ?? null,
      betId: input.betId ?? null,
      amount: input.amount ?? null,
      leverage: input.leverage ?? null,
      side: input.side ?? null,
      notional: input.notional ?? null,
      externalId: input.externalId ?? null,
      status: input.status ?? 'submitted',
      realizedPnl: input.realizedPnl ?? null,
      meta: input.meta ?? null,
    });
    return this.repo.save(row);
  }

  async list(opts?: {
    accountId?: number;
    venue?: ExchangeVenue;
    op?: ExchangeOpType;
    limit?: number;
  }): Promise<ExchangeOp[]> {
    const qb = this.repo
      .createQueryBuilder('o')
      .orderBy('o.createdAt', 'DESC')
      .take(Math.min(opts?.limit ?? 200, 500));
    if (opts?.accountId != null) {
      qb.andWhere('o.accountId = :accountId', { accountId: opts.accountId });
    }
    if (opts?.venue) qb.andWhere('o.venue = :venue', { venue: opts.venue });
    if (opts?.op) qb.andWhere('o.op = :op', { op: opts.op });
    return qb.getMany();
  }
}
