import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('lean_runs')
export class LeanRun {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int', nullable: true })
  userId: number | null;

  @Column({ type: 'text' })
  prompt: string;

  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  @Column({ type: 'simple-json' })
  spec: Record<string, unknown>;

  @Column({ type: 'simple-json' })
  metrics: Record<string, unknown>;

  @Column({ type: 'simple-json', nullable: true })
  review: Record<string, unknown> | null;

  @Column({ type: 'simple-json', nullable: true })
  equityCurve: Array<{ t: string; equity: number }> | null;

  @Column({ type: 'simple-json', nullable: true })
  sampleTrades: unknown[] | null;

  @Column({ type: 'varchar', length: 24, default: 'completed' })
  status: string;

  @CreateDateColumn()
  createdAt: Date;
}
