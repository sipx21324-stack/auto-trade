import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type NewsSentiment = 'bullish' | 'bearish' | 'neutral' | 'unknown';
export type NewsImportance = 'low' | 'medium' | 'high' | 'critical';

@Entity('news_articles')
@Index(['category', 'publishedAt'])
@Index(['sentiment', 'publishedAt'])
export class NewsArticle {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 512 })
  title: string;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 1024 })
  url: string;

  @Column({ type: 'varchar', length: 1024, nullable: true })
  image: string | null;

  @Index()
  @Column({ type: 'varchar', length: 128 })
  source: string;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  sourceCode: string | null;

  @Index()
  @Column({ type: 'timestamptz' })
  publishedAt: Date;

  @Index()
  @Column({ type: 'varchar', length: 32, default: 'crypto' })
  category: string;

  @Column({ type: 'varchar', length: 8, default: 'en' })
  language: string;

  /** Related tickers / assets, e.g. ["BTC","ETH"] */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  symbols: string[];

  @Column({ type: 'varchar', length: 16, default: 'unknown' })
  sentiment: NewsSentiment;

  @Column({ type: 'varchar', length: 16, default: 'medium' })
  importance: NewsImportance;

  /** Dedup key — sha256 of normalized URL */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  hash: string;

  @Column({ type: 'boolean', default: false })
  aiEnriched: boolean;

  @Column({ type: 'float', nullable: true })
  sentimentScore: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
