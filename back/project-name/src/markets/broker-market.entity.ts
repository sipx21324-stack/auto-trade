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

  /** Settlement / quote rail: USDT | USDC | USD */
  @Index()
  @Column({ type: 'varchar', length: 8, default: 'USDT' })
  quoteMarket: string;

  /** crypto sub-bucket: layer12 | defi | ai | meme | … */
  @Index()
  @Column({ type: 'varchar', length: 24, nullable: true })
  cryptoSector: string | null;

  /** forex sub-bucket: major | minor | exotic */
  @Index()
  @Column({ type: 'varchar', length: 16, nullable: true })
  forexTier: string | null;

  /** metal sub-bucket: precious | industrial */
  @Column({ type: 'varchar', length: 16, nullable: true })
  metalKind: string | null;

  /** commodity sub-bucket: energy | other */
  @Column({ type: 'varchar', length: 16, nullable: true })
  commodityKind: string | null;

  /** Raw + normalized exchange tags (AI, DeFi, Perpetual, …) */
  @Column({ type: 'simple-json', nullable: true })
  categories: string[] | null;

  /** merged | toobit | heuristic | manual */
  @Column({ type: 'varchar', length: 16, default: 'merged' })
  taxonomySource: string;

  /** When true, sync will not overwrite taxonomy fields */
  @Column({ type: 'boolean', default: false })
  taxonomyLocked: boolean;

  @Column({ type: 'double precision', default: 0 })
  contractMultiplier: number;

  @Column({ type: 'boolean', default: false })
  inverse: boolean;

  /** Trading rules (BingX-style Contract Info) — admin-editable / syncable. */
  @Column({ type: 'double precision', nullable: true })
  priceTickSize: number | null;

  @Column({ type: 'int', nullable: true })
  pricePrecision: number | null;

  @Column({ type: 'double precision', nullable: true })
  minTradeQty: number | null;

  @Column({ type: 'int', nullable: true })
  qtyPrecision: number | null;

  @Column({ type: 'double precision', nullable: true })
  minTradeValue: number | null;

  @Column({ type: 'int', nullable: true })
  maxLeverage: number | null;

  @Column({ type: 'int', nullable: true })
  fundingIntervalHours: number | null;

  @Column({ type: 'varchar', length: 240, nullable: true })
  indexPriceSources: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  @Column({ type: 'boolean', default: false })
  iconCustom: boolean;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** Persian description for RTL UI */
  @Column({ type: 'text', nullable: true })
  descriptionFa: string | null;

  /** English translation / copy */
  @Column({ type: 'text', nullable: true })
  descriptionEn: string | null;

  /** One-line marketing blurb */
  @Column({ type: 'varchar', length: 240, nullable: true })
  shortTagline: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  website: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  whitepaperUrl: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  twitterUrl: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  telegramUrl: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  explorerUrl: string | null;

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
