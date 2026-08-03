import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type WalletTomanPaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED';

@Entity('wallet_toman_payment')
export class WalletTomanPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Index()
  @Column({ type: 'int' })
  accountId: number;

  /** Display amount in تومان */
  @Column({ type: 'int' })
  amountToman: number;

  /** Amount sent to ZarinPal (ریال = تومان × ۱۰) */
  @Column({ type: 'int' })
  amountRial: number;

  /** USDT credited to trading account on successful verify */
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  creditUsdt: number;

  /** Selected buy asset: USDT | EUR | GBP */
  @Column({ type: 'varchar', length: 8, default: 'USDT' })
  creditAsset: string;

  /** Amount of creditAsset shown to user (before USDT ledger conversion) */
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  creditAmount: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  packageId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  authority: string | null;

  @Column({ type: 'bigint', nullable: true })
  refId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'PENDING' })
  status: WalletTomanPaymentStatus;

  @Column({ type: 'varchar', length: 64, default: 'zarinpal' })
  gateway: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
