import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn, UpdateDateColumn } from 'typeorm';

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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}