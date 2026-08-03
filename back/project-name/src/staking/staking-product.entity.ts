import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type StakingProductMode = 'offchain' | 'onchain';

@Entity('staking_products')
export class StakingProduct {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'ETH Lido' })
  @Column({ type: 'varchar', length: 120 })
  name: string;

  @ApiProperty({ example: 'ETH' })
  @Index()
  @Column({ type: 'varchar', length: 20 })
  asset: string;

  @ApiProperty({ example: 'ethereum' })
  @Column({ type: 'varchar', length: 40, default: 'offchain' })
  network: string;

  /** offchain = ledger yield; onchain = real validator / liquid staking. */
  @ApiProperty({ enum: ['offchain', 'onchain'] })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'offchain' })
  mode: StakingProductMode;

  /** Adapter key: offchain | eth-lido | sol-validator */
  @ApiProperty({ example: 'eth-lido' })
  @Column({ type: 'varchar', length: 40, default: 'offchain' })
  adapterKey: string;

  /**
   * Network APR % reported by chain / config (e.g. 7).
   * User APR = networkApr * (1 - platformFeeBps/10000).
   */
  @ApiProperty({ example: 7 })
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  networkApr: number | string;

  /**
   * Platform cut of rewards in basis points.
   * Example: network 7%, fee 1429 bps ≈ 14.29% of rewards → user ~6%, exchange ~1pp.
   * Default 1000 = 10% of rewards.
   */
  @ApiProperty({ example: 1429 })
  @Column({ type: 'int', default: 1000 })
  platformFeeBps: number;

  /**
   * Display / offchain accrual APR for the user (percent).
   * For onchain products this is derived from networkApr & fee, but stored for UI.
   */
  @ApiProperty({ example: 6 })
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  apr: number | string;

  @ApiProperty({ example: 0.01 })
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  minAmount: number | string;

  /** 0 = flexible (unstake anytime). */
  @ApiProperty({ example: 0 })
  @Column({ type: 'int', default: 0 })
  lockDays: number;

  @ApiProperty({ example: false })
  @Column({ type: 'boolean', default: false })
  autoCompound: boolean;

  @ApiProperty({ example: true })
  @Index()
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @ApiProperty({ example: 'ETH' })
  @Column({ type: 'varchar', length: 20, default: 'USDT' })
  rewardAsset: string;

  @ApiProperty({ nullable: true, description: 'Validator / pool address' })
  @Column({ type: 'varchar', length: 128, nullable: true })
  validatorAddress: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
