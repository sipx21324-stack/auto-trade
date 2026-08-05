import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AiStrategyKind, AiStrategySpec } from '../ai-strategy.types';

@Entity('ai_strategy_templates')
export class AiStrategyTemplate {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Column({ type: 'varchar', length: 32, default: 'price' })
  kind: AiStrategyKind;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  @Column({ type: 'int', default: 20 })
  leverage: number;

  @Column({ type: 'jsonb' })
  spec: AiStrategySpec;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  /** Popularity / heat score for Hot tab */
  @Column({ type: 'float', default: 50 })
  heat: number;

  @Column({ type: 'float', default: 0 })
  winRate7d: number;

  @Column({ type: 'float', default: 0 })
  roi7d: number;

  @Column({ type: 'boolean', default: true })
  published: boolean;

  @Column({ type: 'varchar', length: 32, default: 'seed' })
  source: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
