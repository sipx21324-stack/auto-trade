import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Cached Toobit USDT-M perpetual contract from exchangeInfo.
 * Synced periodically so the public /market page does not hammer Toobit.
 */
@Entity('toobit_futures_markets')
export class ToobitFuturesMarket {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  symbol: string;

  @Index()
  @Column({ type: 'varchar', length: 32, default: '' })
  status: string;

  @Index()
  @Column({ type: 'varchar', length: 32, default: '' })
  underlying: string;

  @Column({ type: 'varchar', length: 16, default: '' })
  quoteAsset: string;

  @Column({ type: 'varchar', length: 16, default: '' })
  marginToken: string;

  @Column({ type: 'boolean', default: false })
  inverse: boolean;

  @Column({ type: 'varchar', length: 64, default: '' })
  indexName: string;

  @Column({ type: 'double precision', default: 0 })
  contractMultiplier: number;

  @Column({ type: 'simple-json', nullable: true })
  categories: string[] | null;

  @Column({ type: 'boolean', default: false })
  isRwa: boolean;

  @Column({ type: 'varchar', length: 32, nullable: true })
  rwaType: string | null;

  /** crypto | forex | metal | stock | index | commodity | other */
  @Index()
  @Column({ type: 'varchar', length: 24, default: 'crypto' })
  assetClass: string;

  /** Settlement / quote rail: USDT | USDC | USD */
  @Index()
  @Column({ type: 'varchar', length: 8, default: 'USDT' })
  quoteMarket: string;

  @Index()
  @Column({ type: 'varchar', length: 24, nullable: true })
  cryptoSector: string | null;

  @Index()
  @Column({ type: 'varchar', length: 16, nullable: true })
  forexTier: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  metalKind: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  commodityKind: string | null;

  /** merged | toobit | heuristic | manual */
  @Column({ type: 'varchar', length: 16, default: 'merged' })
  taxonomySource: string;

  /** When true, sync will not overwrite taxonomy fields */
  @Column({ type: 'boolean', default: false })
  taxonomyLocked: boolean;

  /** CDN / static / uploaded icon URL (may 404 — UI falls back to initials). */
  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  /** When true, cron sync will not overwrite iconUrl. */
  @Column({ type: 'boolean', default: false })
  iconCustom: boolean;

  /** Admin display name override (e.g. Gold instead of XAU). */
  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  website: string | null;

  /** Hide from public market overview when false. */
  @Column({ type: 'boolean', default: true })
  visible: boolean;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  closingStartTime: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  closingEndTime: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
