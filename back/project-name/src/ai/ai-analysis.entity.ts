import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
} from 'typeorm';
import type { AiTradingAnalysis } from './dto/ai.dto';

@Entity('ai_analyses')
@Index('idx_ai_symbol_resolution', ['symbol', 'resolution'])
@Index('idx_ai_created', ['createdAt'])
@Index('idx_ai_signal_id', ['symbol', 'resolution', 'signalId'])
@Index('idx_ai_candle_time', ['symbol', 'resolution', 'candleTime'])
export class AiAnalysis {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 32 })
  symbol: string;

  @Column({ type: 'varchar', length: 8 })
  resolution: string;

  /** Linked ACTIVE / confirmed autotrade signal (optional). */
  @Column({ type: 'integer', nullable: true })
  signalId: number | null;

  /** Forming alarm candle open time ISO (optional). */
  @Column({ type: 'varchar', length: 64, nullable: true })
  candleTime: string | null;

  /** BUY / SELL context for this analysis. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  signalType: string | null;

  /** The model used for this analysis */
  @Column({ type: 'varchar', length: 128 })
  model: string;

  /** Raw quant snapshot sent to AI */
  @Column({ type: 'jsonb' })
  quantSnapshot: Record<string, unknown>;

  /** Full prompt sent to OpenRouter */
  @Column({ type: 'text' })
  prompt: string;

  /** Raw AI response text */
  @Column({ type: 'text' })
  rawResponse: string;

  /** Parsed trading analysis */
  @Column({ type: 'jsonb', nullable: true })
  analysis: AiTradingAnalysis | null;

  /** Token usage */
  @Column({ type: 'integer', default: 0 })
  promptTokens: number;

  @Column({ type: 'integer', default: 0 })
  completionTokens: number;

  @Column({ type: 'integer', default: 0 })
  totalTokens: number;

  /** Whether the response was successfully parsed */
  @Column({ type: 'boolean', default: false })
  parsed: boolean;

  /** Error message if the call failed */
  @Column({ type: 'text', nullable: true })
  error: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
