import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity()
export class ProfitHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  signalId: number;

  @Index()
  @Column()
  resolution: string;

  @Column({ type: 'decimal', precision: 18, scale: 2 })
  entryPrice: number;

  @Column({ type: 'decimal', precision: 18, scale: 2 })
  currentPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 4 })
  pnlPercentage: number;

  @Column({ type: 'timestamp with time zone' })
  recordedAt: Date;
}
