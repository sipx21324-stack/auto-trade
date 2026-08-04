import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('economic_events')
@Index(['eventTime', 'importance'])
export class EconomicEvent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 8 })
  country: string;

  @Column({ type: 'varchar', length: 256 })
  event: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  actual: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  forecast: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  previous: string | null;

  /** 1=low … 3=high */
  @Column({ type: 'int', default: 1 })
  importance: number;

  @Index()
  @Column({ type: 'timestamptz' })
  eventTime: Date;

  @Column({ type: 'varchar', length: 64, nullable: true })
  currency: string | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  externalId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
