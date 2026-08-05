import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Shared coin metadata (logos, copy, links) keyed by base asset. */
@Entity('coin_info')
export class CoinInfo {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  baseAsset: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  /** One-line blurb for cards / nav */
  @Column({ type: 'varchar', length: 240, nullable: true })
  shortTagline: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** Persian description */
  @Column({ type: 'text', nullable: true })
  descriptionFa: string | null;

  /** English translation */
  @Column({ type: 'text', nullable: true })
  descriptionEn: string | null;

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

  @Column({ type: 'varchar', length: 80, nullable: true })
  coingeckoId: string | null;

  /** BingX-style Coin Info fundamentals (CoinGecko). */
  @Column({ type: 'int', nullable: true })
  marketCapRank: number | null;

  @Column({ type: 'double precision', nullable: true })
  circulatingMarketCap: number | null;

  @Column({ type: 'double precision', nullable: true })
  fullyDilutedMarketCap: number | null;

  @Column({ type: 'double precision', nullable: true })
  marketDominance: number | null;

  @Column({ type: 'double precision', nullable: true })
  circulatingSupply: number | null;

  @Column({ type: 'double precision', nullable: true })
  maxSupply: number | null;

  @Column({ type: 'double precision', nullable: true })
  totalSupply: number | null;

  @Column({ type: 'double precision', nullable: true })
  ath: number | null;

  @Column({ type: 'double precision', nullable: true })
  atl: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  genesisDate: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  fundamentalsSyncedAt: Date | null;

  /** coingecko | ai | manual | cdn */
  @Column({ type: 'varchar', length: 16, default: 'cdn' })
  source: string;

  @Column({ type: 'boolean', default: false })
  manualLock: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
