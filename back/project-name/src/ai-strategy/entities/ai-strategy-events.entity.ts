import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('ai_strategy_event_sources')
export class AiStrategyEventSource {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 80 })
  handle: string;

  @Column({ type: 'varchar', length: 160 })
  label: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  keywords: string[];

  @Column({ type: 'varchar', length: 128 })
  webhookSecret: string;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('ai_strategy_events')
@Index(['source', 'createdAt'])
export class AiStrategyEvent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64 })
  source: string;

  @Column({ type: 'int', nullable: true })
  sourceId: number | null;

  @Column({ type: 'text' })
  text: string;

  @Column({ type: 'varchar', length: 32, default: 'vip' })
  kind: 'vip' | 'news' | 'manual';

  @Column({ type: 'jsonb', default: () => "'[]'" })
  matchedKeywords: string[];

  @Column({ type: 'float', nullable: true })
  refPrice: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  symbol: string | null;

  @Column({ type: 'timestamptz', default: () => 'NOW()' })
  eventAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('ai_strategy_trigger_logs')
@Index(['instanceId', 'createdAt'])
export class AiStrategyTriggerLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  instanceId: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 32 })
  action: string;

  @Column({ type: 'varchar', length: 16, nullable: true })
  side: 'long' | 'short' | null;

  @Column({ type: 'int', nullable: true })
  positionId: number | null;

  @Column({ type: 'int', nullable: true })
  eventId: number | null;

  @Column({ type: 'text', nullable: true })
  detail: string | null;

  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
