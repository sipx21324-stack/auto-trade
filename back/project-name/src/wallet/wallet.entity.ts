import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A deterministically-derived TRON deposit address.
 *
 * Private keys are NEVER stored. They are re-derived on demand from the
 * Master Seed (`WALLET_MASTER_SEED`) using `index` and the fixed
 * derivation path `m/44'/195'/0'/0/<index>` (BIP44 coin type 195 = TRON).
 * This matches the standard exchange/payment-gateway HD wallet model where a
 * single seed backs every user address.
 */
@Entity('deposit_addresses')
export class DepositAddress {
  @PrimaryGeneratedColumn()
  id: number;

  /** BIP44 address index (the last component of the derivation path). */
  @Index({ unique: true })
  @Column({ type: 'int' })
  index: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 42 })
  address: string;

  /** Owning account (real accounts only receive a deposit address). */
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  /** Set true once the watcher has scanned this address at least once. */
  @Column({ type: 'boolean', default: false })
  scanned: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

export type DepositStatus = 'pending' | 'credited' | 'ignored';

/**
 * A single confirmed USDT-TRC20 transfer observed on a deposit address.
 * Used for idempotent crediting (we never credit the same tx twice).
 */
@Entity('wallet_deposits')
export class WalletDeposit {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  txId: string;

  @Index()
  @Column({ type: 'varchar', length: 42 })
  address: string;

  @Column({ type: 'int' })
  accountId: number;

  @Column({ type: 'int' })
  userId: number;

  /** Amount in USDT (human units, 6-decimals on chain). */
  @Column({ type: 'numeric', precision: 18, scale: 6 })
  amount: number;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: DepositStatus;

  /** Auto-incrementing block number from TronGrid, used as watermark. */
  @Column({ type: 'bigint', default: 0 })
  blockNumber: number;

  @CreateDateColumn()
  createdAt: Date;
}

/**
 * Singleton row holding the next free HD index and the block watermark so the
 * watcher can resume without re-scanning the whole chain.
 */
@Entity('wallet_state')
export class WalletState {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', default: 0 })
  nextIndex: number;

  /** Highest block number already processed by the watcher. */
  @Column({ type: 'bigint', default: 0 })
  lastBlock: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
