import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity()
export class Bet {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  userId: string;

  /** The account whose balance is frozen for this bet. Null for anonymous bets. */
  @Column({ type: 'int', nullable: true })
  accountId: number | null;

  @Column({ default: 'AUTO' })
  betDirection: string; // 'AUTO' = bet on next signal direction

  @Column({ type: 'decimal', precision: 18, scale: 2 })
  amount: number;

  /**
   * The total amount frozen from the account: amount * leverage.
   * On resolve, the payout or refund is calculated based on this value.
   */
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  frozenAmount: number | null;

  @Column({ default: 'PENDING' })
  status: string;

  /** Which resolution (candle timeframe) this bet is waiting for: '5' or '30'. */
  @Column({ type: 'varchar', length: 5, default: '30' })
  resolution: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  entryPrice: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  resultPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  pnlPercentage: number;

  /**
   * Realized USD PnL vs frozen notional: frozenAmount * pnlPercentage / 100.
   * Set when the bet is settled (WON/LOST).
   */
  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  realizedPnlUsd: number | null;

  /**
   * How the bet was settled:
   * signal | manual_close | close_all | cancelled
   */
  @Column({ type: 'varchar', length: 32, nullable: true })
  exitReason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  signalId: number | null;

  @Column({ type: 'int', default: 1 })
  leverage: number;

  /** Live venue for real auto (e.g. toobit). Null = paper/demo. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  exchangeVenue: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  exchangeOrderId: string | null;

  /** Toobit USDT-M contracts (e.g. 1). Used for PnL = Δprice × contracts × mult. */
  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  exchangeContracts: number | null;

  /** Contract size in base asset (BTC-SWAP default 0.001). */
  @Column({ type: 'decimal', precision: 18, scale: 8, nullable: true })
  exchangeContractMult: number | null;

  @Column({ nullable: true })
  message: string;

  @CreateDateColumn()
  createdAt: Date;
}