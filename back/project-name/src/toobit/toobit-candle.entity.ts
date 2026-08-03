import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * Cached Toobit futures OHLCV (seconds open time).
 * Used for sparklines / history on the public markets page.
 */
@Entity('toobit_candles')
@Unique('uq_toobit_candle_symbol_interval_time', ['symbol', 'interval', 'time'])
export class ToobitCandle {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  /** e.g. 1h | 1d */
  @Index()
  @Column({ type: 'varchar', length: 8 })
  interval: string;

  /** Bar open time in seconds (UTC) */
  @Column({ type: 'bigint' })
  time: number;

  @Column({ type: 'double precision' })
  open: number;

  @Column({ type: 'double precision' })
  high: number;

  @Column({ type: 'double precision' })
  low: number;

  @Column({ type: 'double precision' })
  close: number;

  @Column({ type: 'double precision' })
  volume: number;

  @CreateDateColumn()
  createdAt: Date;
}
