import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CopyFillEvent = 'open' | 'close' | 'skip' | 'error';

/** Per-trade log for a follower copy subscription. */
@Entity('copy_fills')
export class CopyFill {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  subscriptionId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  followerUserId: number;

  @ApiProperty()
  @Column({ type: 'int' })
  leadAccountId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  leadPositionId: number;

  @ApiProperty({ nullable: true })
  @Column({ type: 'int', nullable: true })
  followerPositionId: number | null;

  @ApiProperty({ enum: ['open', 'close', 'skip', 'error'] })
  @Index()
  @Column({ type: 'varchar', length: 20 })
  event: CopyFillEvent;

  @ApiProperty()
  @Column({ type: 'varchar', length: 30 })
  symbol: string;

  @ApiProperty()
  @Column({ type: 'varchar', length: 10 })
  side: string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  leadQuantity: number | string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  followerQuantity: number | string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  scale: number | string;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  realizedPnl: number | string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  settledToWallet: number | string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 400, nullable: true })
  note: string | null;

  @ApiProperty({ nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
