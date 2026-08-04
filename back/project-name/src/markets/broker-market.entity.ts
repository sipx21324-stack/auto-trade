import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  ExchangeVenue,
  MarketKind,
  MatchStatus,
  PreferredVenue,
} from './symbol-normalize';

/**
 * Unified broker market row — one canonical symbol, dual-exchange presence.
 */
@Entity('broker_markets')
export class BrokerMarket {
  /** e.g. spot:BTC/USDT or fut:BTC/USDT */
  @PrimaryColumn({ type: 'varchar', length: 80 })
  canonicalKey: string;

  @Index()
  @Column({ type: 'varchar', length: 16 })
  kind: MarketKind;

  @Index()
  @Column({ type: 'varchar', length: 32 })
  baseAsset: string;

  @Index()
  @Column({ type: 'varchar', length: 16 })
  quoteAsset: string;

  @Column({ type: 'varchar', length: 32, default: '' })
  status: string;

  @Index()
  @Column({ type: 'varchar', length: 24, default: 'bingx_only' })
  matchStatus: MatchStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  toobitSymbol: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  toobitStatus: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  bingxSymbol: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  bingxStatus: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  mexcSymbol: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  mexcStatus: string | null;

  /** Admin preference: auto | toobit | bingx | mexc */
  @Column({ type: 'varchar', length: 16, default: 'auto' })
  preferredVenue: PreferredVenue;

  /** Resolved venue used for user positions */
  @Index()
  @Column({ type: 'varchar', length: 16, nullable: true })
  executionVenue: ExchangeVenue | null;

  @Column({ type: 'varchar', length: 24, default: 'crypto' })
  assetClass: string;

  @Column({ type: 'simple-json', nullable: true })
  categories: string[] | null;

  @Column({ type: 'double precision', default: 0 })
  contractMultiplier: number;

  @Column({ type: 'boolean', default: false })
  inverse: boolean;

  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  @Column({ type: 'boolean', default: false })
  iconCustom: boolean;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  website: string | null;

  @Column({ type: 'boolean', default: true })
  visible: boolean;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  aiEnrichedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
