import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  Unique,
} from 'typeorm';

/**
 * OHLCV candle stored per trading pair + interval.
 * `time` is the bar open time in seconds (UTC), matching LBank's kline format.
 */
@Entity('candles')
@Unique('uq_candle_symbol_interval_time', ['symbol', 'interval', 'time'])
export class Candle {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'varchar', length: 32 })
  symbol: string;

  /** LBank interval type, e.g. minute1, hour1, day1 */
  @Index()
  @Column({ type: 'varchar', length: 16 })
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
