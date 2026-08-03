import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type Side = 'long' | 'short';
export type OrderType = 'market' | 'limit' | 'stop';
export type PositionStatus = 'open' | 'closed';

@Entity('positions')
export class Position {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'BTC/USDT' })
  @Column({ type: 'varchar', length: 30 })
  symbol: string;

  @ApiProperty({ enum: ['long', 'short'] })
  @Column({ type: 'varchar', length: 10 })
  side: Side;

  @ApiProperty({ enum: ['market', 'limit', 'stop'] })
  @Column({ type: 'varchar', length: 10, default: 'market' })
  orderType: OrderType;

  // Trigger price for limit/stop orders; null for market orders.
  @ApiProperty({ required: false, example: 62000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  triggerPrice: number | null;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ type: 'int' })
  accountId: number;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ type: 'int' })
  userId: number;

  // Position size expressed in base asset (e.g. BTC). For a long this is the
  // notional / entryPrice; margin = size * entryPrice / leverage.
  @ApiProperty({ example: 0.05 })
  @Column({ type: 'numeric', precision: 18, scale: 8 })
  quantity: number;

  @ApiProperty({ example: 63000 })
  @Column({ type: 'numeric', precision: 18, scale: 2 })
  entryPrice: number;

  // Fill price; for market orders equals entryPrice, for limit/stop it is the
  // trigger price once the order is executed.
  @ApiProperty({ example: 63000 })
  @Column({ type: 'numeric', precision: 18, scale: 2 })
  fillPrice: number;

  @ApiProperty({ example: 20 })
  @Column({ type: 'int' })
  leverage: number;

  @ApiProperty({ required: false, example: 61000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  stopLoss: number | null;

  @ApiProperty({ required: false, example: 66000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  takeProfit: number | null;

  @ApiProperty({ example: 'open' })
  @Column({ type: 'varchar', length: 10, default: 'open' })
  status: PositionStatus;

  @ApiProperty({ required: false, example: 64000 })
  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  closePrice: number | null;

  @ApiProperty({ required: false, example: 12.5 })
  @Column({ type: 'numeric', precision: 28, scale: 8, nullable: true })
  realizedPnl: number | null;

  /** When set, this position was opened by copy-trade mirroring a lead. */
  @ApiProperty({ required: false, nullable: true })
  @Index()
  @Column({ type: 'int', nullable: true })
  leadPositionId: number | null;

  @ApiProperty({ required: false, nullable: true })
  @Index()
  @Column({ type: 'int', nullable: true })
  copySubscriptionId: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
