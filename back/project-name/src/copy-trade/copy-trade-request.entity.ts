import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type CopyTradeRequestStatus = 'pending' | 'approved' | 'rejected';

@Entity('copy_trade_request')
export class CopyTradeRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  /** Legacy / unused — kept nullable for existing rows. */
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  amount: string | null;

  /** Optional public display name on the leaders board. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  displayName: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: CopyTradeRequestStatus;

  /** User's real trading account listed for copy after approve. */
  @Index()
  @Column({ type: 'int', nullable: true })
  accountId: number | null;

  @Column({ type: 'int', nullable: true })
  sourceAccountId: number | null;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  rejectedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
