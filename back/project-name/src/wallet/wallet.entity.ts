import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { DepositNetwork } from './networks';

/**
 * A deterministically-derived deposit address for one network.
 *
 * Private keys are NEVER stored. They are re-derived from
 * `WALLET_MASTER_SEED`:
 *  - TRC20:  m/44'/195'/0'/0/<index>
 *  - BEP20 / ERC20 / Polygon / Arbitrum / Base: m/44'/60'/0'/0/<index>
 */
@Entity('deposit_addresses')
@Index(['network', 'index'], { unique: true })
@Index(['network', 'address'], { unique: true })
@Index(['network', 'accountId'], { unique: true })
export class DepositAddress {
  @PrimaryGeneratedColumn()
  id: number;

  /** BIP44 address index (last path component) — unique per network. */
  @Column({ type: 'int' })
  index: number;

  @Column({ type: 'varchar', length: 16, default: 'trc20' })
  network: DepositNetwork;

  @Column({ type: 'varchar', length: 64 })
  address: string;

  /** Owning account (real accounts only). */
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  /** Set true once the watcher has seen activity. */
  @Column({ type: 'boolean', default: false })
  scanned: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

export type DepositStatus = 'pending' | 'credited' | 'ignored';

/**
 * A confirmed on-chain transfer to a deposit address.
 * Idempotent via (network, txId, asset).
 */
@Entity('wallet_deposits')
@Index(['network', 'txId', 'asset'], { unique: true })
export class WalletDeposit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 16, default: 'trc20' })
  network: DepositNetwork;

  /** Ledger asset credited (USDT | ETH | BTC | GOLD | SOL). */
  @Column({ type: 'varchar', length: 16, default: 'USDT' })
  asset: string;

  @Column({ type: 'varchar', length: 80 })
  txId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  address: string;

  @Column({ type: 'int' })
  accountId: number;

  @Column({ type: 'int' })
  userId: number;

  /** Amount in human units of `asset`. */
  @Column({ type: 'numeric', precision: 28, scale: 8 })
  amount: number;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: DepositStatus;

  /** Chain watermark (block timestamp or block number). */
  @Column({ type: 'bigint', default: 0 })
  blockNumber: number;

  @CreateDateColumn()
  createdAt: Date;
}

/**
 * One row per network: next free HD index + watcher watermark.
 */
@Entity('wallet_state')
@Index(['network'], { unique: true })
export class WalletState {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 16, default: 'trc20' })
  network: DepositNetwork;

  @Column({ type: 'int', default: 0 })
  nextIndex: number;

  @Column({ type: 'bigint', default: 0 })
  lastBlock: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
