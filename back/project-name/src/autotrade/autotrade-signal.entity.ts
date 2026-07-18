import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity()
export class AutotradeSignal {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  symbol: string;

  @Column()
  signalType: string; // 'BUY' or 'SELL'

  @Column({ type: 'timestamp with time zone' })
  timestamp: Date;

  @Column({ type: 'jsonb', nullable: true })
  candleData: object;

  @Column({ default: 'ACTIVE' })
  status: string; // 'ACTIVE', 'EXITED', 'STOPPED'

  @Column({ nullable: true })
  message: string;

  @Index()
  @Column({ default: '30' })
  resolution: string;

  // --- Entry ---
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  entryPrice: number;

  // --- Exit ---
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  exitPrice: number;

  @Column({ type: 'timestamp with time zone', nullable: true })
  exitedAt: Date;

  // --- Trade management ---
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  stopLoss: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  takeProfit: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, nullable: true })
  riskRewardRatio: number; // e.g. 2.00 means reward is 2x the risk

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  pnlPercentage: number; // final P&L % at exit
}
