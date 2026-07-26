import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type ExchangeVenue = 'toobit' | 'lbank';
export type ExchangeOpType =
  | 'transfer_to_exchange'
  | 'spot_futures'
  | 'futures_open'
  | 'futures_close'
  | 'withdraw_request';
export type ExchangeOpStatus =
  | 'pending'
  | 'submitted'
  | 'filled'
  | 'failed'
  | 'cancelled';

@Entity('exchange_ops')
export class ExchangeOp {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'toobit' })
  venue: ExchangeVenue;

  @ApiProperty()
  @Index()
  @Column({ type: 'varchar', length: 40 })
  op: ExchangeOpType;

  @ApiProperty({ nullable: true })
  @Index()
  @Column({ type: 'int', nullable: true })
  accountId: number | null;

  @ApiProperty({ nullable: true })
  @Index()
  @Column({ type: 'int', nullable: true })
  userId: number | null;

  @ApiProperty({ nullable: true })
  @Index()
  @Column({ type: 'int', nullable: true })
  betId: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  amount: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'int', nullable: true })
  leverage: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 20, nullable: true })
  side: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  notional: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  externalId: string | null;

  @ApiProperty()
  @Column({ type: 'varchar', length: 20, default: 'submitted' })
  status: ExchangeOpStatus;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  realizedPnl: number | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
