import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type AiPaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED';

@Entity('ai_payment')
export class AiPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  /** Tokens/credits granted on successful verify */
  @Column({ type: 'int' })
  credits: number;

  /** Amount in IRR (Rials) sent to ZarinPal */
  @Column({ type: 'int' })
  amountRial: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  authority: string | null;

  @Column({ type: 'bigint', nullable: true })
  refId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'PENDING' })
  status: AiPaymentStatus;

  @Column({ type: 'varchar', length: 64, default: 'sandbox' })
  gateway: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
