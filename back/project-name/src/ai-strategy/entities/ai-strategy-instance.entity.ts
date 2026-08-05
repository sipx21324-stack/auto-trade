import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  AiStrategyInstanceStatus,
  AiStrategySpec,
  PendingPriceWatch,
} from '../ai-strategy.types';

@Entity('ai_strategy_instances')
export class AiStrategyInstance {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status: AiStrategyInstanceStatus;

  @Column({ type: 'jsonb' })
  spec: AiStrategySpec;

  @Column({ type: 'float', default: 20 })
  marginUsdt: number;

  @Column({ type: 'float', default: 10 })
  tpRoiPct: number;

  @Column({ type: 'float', default: 10 })
  slRoiPct: number;

  @Column({ type: 'varchar', length: 32, default: 'UTC+0' })
  timezone: string;

  @Column({ type: 'boolean', default: false })
  addOnRepeat: boolean;

  @Column({ type: 'int', nullable: true })
  templateId: number | null;

  @Column({ type: 'int', nullable: true })
  positionId: number | null;

  @Column({ type: 'text', nullable: true })
  explanation: string | null;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  /** Active price-watch window after an event hit */
  @Column({ type: 'jsonb', nullable: true })
  pendingWatch: PendingPriceWatch | null;

  /** Last event id already consumed (when addOnRepeat=false) */
  @Column({ type: 'int', nullable: true })
  lastEventId: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  armedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastTriggeredAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
