import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity()
export class BotBet {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  botName: string; // 'Bot-1', 'Bot-2', 'Bot-3'

  @Column()
  userId: string; // Unique user ID for each bot

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 10 })
  betAmount: number; // Default bet amount per bot

  @Column({ default: true })
  isActive: boolean; // Enable/disable bot

  @Column({ nullable: true })
  lastBetSignalId: number; // Track last signal to avoid duplicate bets

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
