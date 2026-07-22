import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SupportMessage } from './support-message.entity';

export type SupportTicketStatus = 'OPEN' | 'PENDING' | 'CLOSED';

@Entity('support_ticket')
export class SupportTicket {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 200 })
  subject: string;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'OPEN' })
  status: SupportTicketStatus;

  /** Unread count for admin inbox */
  @Column({ type: 'int', default: 0 })
  unreadByAdmin: number;

  /** Unread count for the user widget */
  @Column({ type: 'int', default: 0 })
  unreadByUser: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt: Date | null;

  @OneToMany(() => SupportMessage, (m) => m.ticket)
  messages: SupportMessage[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
