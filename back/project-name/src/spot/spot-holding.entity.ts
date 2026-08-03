import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Account } from '../account/account.entity';

/** Per-account crypto inventory from spot convert (broker-style). */
@Entity('spot_holdings')
@Unique(['accountId', 'asset'])
export class SpotHolding {
  @ApiProperty()
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty()
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account | null;

  @ApiProperty({ example: 'BTC' })
  @Column({ type: 'varchar', length: 20 })
  asset: string;

  @ApiProperty({ example: 0.0015 })
  @Column({ type: 'numeric', precision: 28, scale: 12, default: 0 })
  amount: number | string;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
