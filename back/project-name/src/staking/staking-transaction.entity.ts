import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type StakingTxType = 'STAKE' | 'UNSTAKE' | 'CLAIM' | 'COMPOUND';

@Entity('staking_transactions')
export class StakingTransaction {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  positionId: number;

  @ApiProperty()
  @Column({ type: 'int', nullable: true })
  accountId: number | null;

  @ApiProperty({ enum: ['STAKE', 'UNSTAKE', 'CLAIM', 'COMPOUND'] })
  @Index()
  @Column({ type: 'varchar', length: 20 })
  type: StakingTxType;

  @ApiProperty()
  @Column({ type: 'varchar', length: 20 })
  asset: string;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8 })
  amount: number | string;

  @ApiProperty({ nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
