import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Shared coin metadata (logos, copy) keyed by base asset. */
@Entity('coin_info')
export class CoinInfo {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  baseAsset: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  iconUrl: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  website: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  coingeckoId: string | null;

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
