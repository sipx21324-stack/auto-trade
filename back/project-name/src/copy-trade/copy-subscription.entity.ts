import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type CopySubscriptionStatus = 'active' | 'stopped' | 'liquidated';

/**
 * Follower allocates USDT from a real wallet into a dedicated `copy` desk
 * that mirrors a lead trader's positions proportionally.
 */
@Entity('copy_subscriptions')
export class CopySubscription {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  followerUserId: number;

  /** Real (or source) account the capital was debited from. */
  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  sourceAccountId: number;

  /** Dedicated copy trading desk holding allocated balance. */
  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  copyAccountId: number;

  /** Lead trader's real account id. */
  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  leadAccountId: number;

  @ApiProperty()
  @Column({ type: 'int' })
  leadUserId: number;

  /** USDT allocated at follow time. */
  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 6 })
  allocatedUsd: number | string;

  /** Lead account equity snapshot used for sizing ratio. */
  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 6 })
  leadEquitySnapshot: number | string;

  /** Cumulative realized PnL settled to follower real wallet. */
  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  settledProfitUsd: number | string;

  @ApiProperty({ enum: ['active', 'stopped', 'liquidated'] })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: CopySubscriptionStatus;

  @ApiProperty({ nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  stoppedAt: Date | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
