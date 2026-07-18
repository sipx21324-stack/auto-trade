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

  @Column({ type: 'int', default: 1 })
  leverage: number;

  @Column({ type: 'varchar', length: 20, default: 'ACTIVE' })
  status: string; // ACTIVE | PAUSED

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}