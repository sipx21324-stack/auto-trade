import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../user/user.entity';

/** `challenge` kept only for legacy rows; new funding desks use `prop`. */
export type AccountType =
  | 'demo'
  | 'real'
  | 'prop'
  | 'autotrade'
  | 'challenge'
  | 'copy';

@Entity('accounts')
export class Account {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'My Demo Account' })
  @Column({ type: 'varchar', length: 150 })
  label: string;

  @ApiProperty({
    enum: ['demo', 'real', 'prop', 'autotrade', 'challenge', 'copy'],
    example: 'demo',
  })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'demo' })
  type: AccountType;

  @ApiProperty({ example: 10000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, default: 0 })
  balance: number;

  /** Separate EUR wallet balance (not a conversion of USDT). */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  balanceEur: number;

  /** Separate GBP wallet balance (not a conversion of USDT). */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 6, default: 0 })
  balanceGbp: number;

  /** Native ETH balance for on-chain staking (ledger liability). */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  balanceEth: number;

  /** WBTC / BTC ledger for on-chain staking. */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  balanceBtc: number;

  /** Tokenized gold (PAXG) ledger — displayed as GOLD. */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 8, default: 0 })
  balanceGold: number;

  /**
   * Total amount currently frozen by active PENDING bets.
   * `availableBalance = balance`.
   * When a bet is placed: balance -= frozenAmount, frozenBalance += frozenAmount.
   * When a bet resolves:   frozenBalance -= frozenAmount, then add payout to balance.
   */
  @ApiProperty({ example: 0 })
  @Column({ type: 'numeric', precision: 18, scale: 2, default: 0 })
  frozenBalance: number | string;

  @ApiProperty({ example: 'USDT' })
  @Column({ type: 'varchar', length: 10, default: 'USDT' })
  currency: string;

  @ApiProperty({ required: false, example: false })
  @Column({ type: 'boolean', default: false })
  isActive: boolean;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE', eager: true })
  @JoinColumn({ name: 'userId' })
  user: User | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
