import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type BulletSentiment = 'bullish' | 'bearish' | 'neutral';

@Entity('bullet_chat_messages')
export class BulletChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  /** Room key, e.g. BTC-SWAP-USDT */
  @Index()
  @Column({ type: 'varchar', length: 64 })
  symbol: string;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  /** Display handle, e.g. j**** */
  @Column({ type: 'varchar', length: 32 })
  displayName: string;

  @Column({ type: 'varchar', length: 80 })
  body: string;

  @Column({ type: 'varchar', length: 16, default: 'neutral' })
  sentiment: BulletSentiment;

  @CreateDateColumn()
  createdAt: Date;
}
