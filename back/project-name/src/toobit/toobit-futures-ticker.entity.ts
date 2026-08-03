import {
  Column,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Latest 24h ticker snapshot for a Toobit futures contract. */
@Entity('toobit_futures_tickers')
export class ToobitFuturesTicker {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  symbol: string;

  @Column({ type: 'double precision', default: 0 })
  last: number;

  @Column({ type: 'double precision', default: 0 })
  change24hPct: number;

  @Column({ type: 'double precision', default: 0 })
  high24h: number;

  @Column({ type: 'double precision', default: 0 })
  low24h: number;

  @Column({ type: 'double precision', default: 0 })
  volumeQuote: number;

  /** Recent closes for sparkline (newest last), typically 24×1h. */
  @Column({ type: 'simple-json', nullable: true })
  sparkline: number[] | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
