import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type PrepareStatus = 'idle' | 'preparing' | 'ready' | 'failed';

/**
 * Pipeline checkpoints so a crashed/restarted worker can resume
 * without double HD→Toobit transfers on the shared master wallet.
 */
export type PrepareStage =
  | 'queued'
  | 'awaiting_deposit'
  | 'spot_ok'
  | 'fut_submitted'
  | 'done';

@Entity('auto_subscriptions')
export class AutoSubscription {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  userId: string; // "u:<id>"

  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @Column({ type: 'varchar', length: 5, default: '30' })
  resolution: string; // '5' | '30'

  @Column({ type: 'decimal', precision: 18, scale: 2 })
  amount: number;

  /** % of available balance risked per trade (crypto lot sizing). 0 = use fixed amount×leverage. */
  @Column({ type: 'decimal', precision: 8, scale: 4, default: 1 })
  riskPercent: number;

  @Column({ type: 'int', default: 1 })
  leverage: number;

  @Column({ type: 'varchar', length: 20, default: 'ACTIVE' })
  status: string; // ACTIVE | PAUSED

  /** Real-account Toobit prepare pipeline (phase 1). */
  @Column({ type: 'varchar', length: 20, default: 'idle' })
  prepareStatus: PrepareStatus;

  @Column({ type: 'varchar', length: 32, nullable: true })
  prepareStage: PrepareStage | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  prepareDepositTxId: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  prepareSpotBefore: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  prepareFutBefore: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  prepareAmountToFut: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  allocateUsd: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  creditedUsd: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  feeUsd: number | null;

  @Column({ type: 'text', nullable: true })
  prepareError: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  preparedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
