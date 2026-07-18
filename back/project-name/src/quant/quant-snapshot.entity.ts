import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn } from 'typeorm';
import type {
  QuantSnapshot,
  AIAnalysisResult,
} from './dto/quant-analysis.dto';

@Entity('quant_snapshots')
@Index('idx_quant_symbol_resolution_time', ['symbol', 'resolution', 'timestamp'])
export class QuantSnapshotEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 32 })
  symbol: string;

  @Column({ type: 'varchar', length: 8 })
  resolution: string;

  @Column({ type: 'timestamp with time zone' })
  timestamp: Date;

  /** Full quant snapshot (all indicators, candles, structure) */
  @Column({ type: 'jsonb' })
  snapshot: QuantSnapshot;

  /** AI analysis result */
  @Column({ type: 'jsonb', nullable: true })
  aiResult: AIAnalysisResult | null;

  /** Departure score (denormalized for fast queries) */
  @Column({ type: 'double precision', nullable: true })
  departureScore: number | null;

  /** Trend strength (denormalized) */
  @Column({ type: 'double precision', nullable: true })
  trendStrength: number | null;

  /** Confidence (denormalized) */
  @Column({ type: 'double precision', nullable: true })
  confidence: number | null;

  @CreateDateColumn()
  createdAt: Date;
}