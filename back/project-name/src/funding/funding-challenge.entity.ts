import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { FundingPlanId } from './funding-plans';

export type FundingChallengeStatus =
  | 'pending'
  | 'challenge'
  | 'passed'
  | 'funded'
  | 'failed'
  | 'reset';

@Entity('funding_challenge')
export class FundingChallenge {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Index()
  @Column({ type: 'varchar', length: 20 })
  planId: FundingPlanId;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: FundingChallengeStatus;

  /** Linked challenge / funded trading account */
  @Index()
  @Column({ type: 'int', nullable: true })
  accountId: number | null;

  /** Real account that paid the entry fee */
  @Column({ type: 'int', nullable: true })
  feeAccountId: number | null;

  @Column({ type: 'boolean', default: false })
  feePaid: boolean;

  /** Plan snapshots at create time */
  @Column({ type: 'numeric', precision: 18, scale: 2 })
  capital: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  entryFee: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  profitTargetUsdt: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  dailyDdUsdt: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  maxDdUsdt: string;

  @Column({ type: 'int', default: 5 })
  minTradingDays: number;

  /** Live metrics (synced from positions) */
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  equity: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0' })
  pnlUsdt: string;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: '0' })
  pnlPct: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0' })
  dailyDdUsedUsdt: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0' })
  maxDdUsedUsdt: string;

  /** Equity at start of current UTC day (for daily DD) */
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  dayStartEquity: string | null;

  /** YYYY-MM-DD UTC of dayStartEquity */
  @Column({ type: 'varchar', length: 10, nullable: true })
  dayStartDate: string | null;

  @Column({ type: 'int', default: 0 })
  tradingDays: number;

  @Column({ type: 'int', default: 0 })
  successfulPayouts: number;

  @Column({ type: 'int', default: 80 })
  profitSplitTraderPct: number;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  passedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  fundedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  failedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
