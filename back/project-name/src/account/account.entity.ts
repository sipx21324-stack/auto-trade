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

export type AccountType = 'demo' | 'real';

@Entity('accounts')
export class Account {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'My Demo Account' })
  @Column({ type: 'varchar', length: 150 })
  label: string;

  @ApiProperty({ enum: ['demo', 'real'], example: 'demo' })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'demo' })
  type: AccountType;

  @ApiProperty({ example: 10000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, default: 0 })
  balance: number;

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
