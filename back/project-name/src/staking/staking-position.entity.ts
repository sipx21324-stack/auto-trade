import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { StakingProduct } from './staking-product.entity';

export type StakingPositionStatus =
  | 'active'
  | 'unlocking'
  | 'closed'
  | 'cancelled';

@Entity('staking_positions')
export class StakingPosition {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  productId: number;

  @ManyToOne(() => StakingProduct, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productId' })
  product: StakingProduct | null;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8 })
  amount: number | string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  rewardPending: number | string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  rewardClaimed: number | string;

  /** Cumulative platform fee taken from this position's rewards. */
  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  platformFeeAccrued: number | string;

  @ApiProperty({ enum: ['active', 'unlocking', 'closed', 'cancelled'] })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: StakingPositionStatus;

  /** User-facing APR snapshot at stake time. */
  @ApiProperty()
  @Column({ type: 'numeric', precision: 10, scale: 4 })
  aprSnapshot: number | string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  networkAprSnapshot: number | string;

  @ApiProperty()
  @Column({ type: 'int', default: 1000 })
  feeBpsSnapshot: number;

  @ApiProperty()
  @Column({ type: 'varchar', length: 40, default: 'offchain' })
  adapterKey: string;

  @ApiProperty()
  @Column({ type: 'varchar', length: 20, default: 'offchain' })
  mode: string;

  /** On-chain share units (Lido shares / stake account lamports, …). */
  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 78, nullable: true })
  shareAmount: string | null;

  /** Last synced on-chain value (asset units) — used to compute reward delta. */
  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 8, nullable: true })
  lastOnchainValue: number | string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  onchainTxid: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  unstakeTxid: string | null;

  @ApiProperty()
  @Column({ type: 'boolean', default: false })
  autoCompound: boolean;

  @ApiProperty()
  @Column({ type: 'timestamptz' })
  startAt: Date;

  @ApiProperty({ nullable: true, description: 'null = flexible' })
  @Column({ type: 'timestamptz', nullable: true })
  unlockAt: Date | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  lastRewardAt: Date | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
