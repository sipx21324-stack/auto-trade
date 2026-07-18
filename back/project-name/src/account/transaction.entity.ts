import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type TransactionKind = 'deposit' | 'withdrawal';

@Entity('transactions')
export class Transaction {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ enum: ['deposit', 'withdrawal'] })
  @Index()
  @Column({ type: 'varchar', length: 20 })
  kind: TransactionKind;

  @ApiProperty({ example: 1500 })
  @Column({ type: 'numeric', precision: 18, scale: 2 })
  amount: number;

  @ApiProperty({ example: 'USDT' })
  @Column({ type: 'varchar', length: 10, default: 'USDT' })
  currency: string;

  @ApiProperty({ example: 'Initial funding' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  note: string | null;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
