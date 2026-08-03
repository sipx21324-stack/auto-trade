import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type LedgerDirection = 'credit' | 'debit';
export type LedgerStatus = 'pending' | 'posted' | 'failed' | 'void';

export type LedgerType =
  | 'deposit'
  | 'withdrawal'
  | 'bet_freeze'
  | 'bet_unfreeze'
  | 'bet_payout'
  | 'transfer_to_exchange'
  | 'exchange_pnl'
  | 'spot_buy'
  | 'spot_sell'
  | 'adjustment'
  | 'staking_freeze'
  | 'staking_unfreeze'
  | 'staking_reward'
  | 'staking_compound'
  | 'copy_allocate'
  | 'copy_pnl'
  | 'copy_return';

@Entity('ledger_entries')
export class LedgerEntry {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'varchar', length: 40 })
  type: LedgerType;

  @ApiProperty({ enum: ['credit', 'debit'] })
  @Column({ type: 'varchar', length: 10 })
  direction: LedgerDirection;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 6 })
  amount: number;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  balanceAfter: number | null;

  @ApiProperty()
  @Column({ type: 'varchar', length: 10, default: 'USDT' })
  currency: string;

  @ApiProperty()
  @Column({ type: 'varchar', length: 20, default: 'posted' })
  status: LedgerStatus;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 40, nullable: true })
  refTable: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'int', nullable: true })
  refId: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  externalTxId: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
