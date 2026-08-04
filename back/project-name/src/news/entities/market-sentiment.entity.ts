import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('market_sentiment')
export class MarketSentiment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  fearGreed: number;

  @Column({ type: 'varchar', length: 32 })
  classification: string;

  @Column({ type: 'float', nullable: true })
  btcDominance: number | null;

  @Column({ type: 'float', nullable: true })
  ethDominance: number | null;

  @Column({ type: 'float', nullable: true })
  totalMarketcap: number | null;

  @Column({ type: 'float', nullable: true })
  totalVolume24h: number | null;

  @Column({ type: 'jsonb', nullable: true })
  trending: Array<{ id: string; name: string; symbol: string; rank?: number }> | null;

  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
