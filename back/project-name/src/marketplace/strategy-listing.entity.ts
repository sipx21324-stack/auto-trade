import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('strategy_listings')
export class StrategyListing {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 160 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  @Column({ type: 'simple-json' })
  spec: Record<string, unknown>;

  @Column({ type: 'simple-json', nullable: true })
  metrics: Record<string, unknown> | null;

  @Column({ type: 'simple-json', nullable: true })
  review: Record<string, unknown> | null;

  @Column({ type: 'int', nullable: true })
  leanRunId: number | null;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'public' })
  visibility: 'public' | 'private' | 'unlisted';

  @Column({ type: 'int', default: 0 })
  clones: number;

  @Column({ type: 'int', default: 0 })
  likes: number;

  @Column({ type: 'varchar', length: 32, default: 'lean' })
  engine: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
