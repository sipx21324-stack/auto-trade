import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type StakingRewardStatus = 'pending' | 'credited' | 'compounded' | 'failed';

@Entity('staking_rewards')
export class StakingReward {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  positionId: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  userId: number;

  @ApiProperty()
  @Column({ type: 'numeric', precision: 18, scale: 8 })
  amount: number | string;

  @ApiProperty()
  @Column({ type: 'varchar', length: 20, default: 'USDT' })
  rewardAsset: string;

  @ApiProperty({ nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  txid: string | null;

  @ApiProperty({ enum: ['pending', 'credited', 'compounded', 'failed'] })
  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: StakingRewardStatus;

  @ApiProperty({ nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
