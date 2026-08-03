import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Admin overrides for Toobit spot base assets (name, logo, copy).
 * Keyed by baseAsset (e.g. BTC), independent of quote pair.
 */
@Entity('toobit_spot_assets')
export class ToobitSpotAsset {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  baseAsset: string;

  /** Display name override (e.g. Bitcoin). Null → exchange baseAssetName. */
  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName: string | null;

  /** Custom logo URL (CDN or /uploads/…). Null → auto CDN guess. */
  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  website: string | null;

  /** Hide from public spot catalog when false. */
  @Column({ type: 'boolean', default: true })
  visible: boolean;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
