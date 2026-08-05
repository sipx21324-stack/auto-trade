import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('user_workspaces')
export class UserWorkspace {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id: string;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 32, default: 'custom' })
  preset: string;

  /** Layout tree JSON */
  @Column({ type: 'jsonb' })
  layout: Record<string, unknown>;

  /** Floating panels JSON */
  @Column({ type: 'jsonb', default: [] })
  floats: unknown[];

  @Column({ type: 'bigint', default: 0 })
  clientUpdatedAt: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
