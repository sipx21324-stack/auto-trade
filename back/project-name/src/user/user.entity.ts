import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Role } from '../role/role.entity';

export type KycStatus = 'none' | 'pending' | 'approved' | 'rejected';

@Entity('users')
export class User {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'John Doe' })
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @ApiProperty({ example: 'john@example.com' })
  @Column({ type: 'varchar', length: 150, unique: true })
  email: string;

  /** Nullable for Telegram / Google-only accounts. */
  @Column({ type: 'varchar', nullable: true })
  password: string | null;

  @ApiProperty({ example: 1, nullable: true })
  @Column({ type: 'int', nullable: true })
  roleId: number | null;

  @ManyToOne(() => Role, { eager: true, nullable: true })
  @JoinColumn({ name: 'roleId' })
  role: Role;

  @ApiProperty({ example: '123456789', nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true, unique: true })
  telegramId: string | null;

  @ApiProperty({ example: 'alice', nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  telegramUsername: string | null;

  @ApiProperty({ example: 'google-oauth-sub', nullable: true })
  @Column({ type: 'varchar', length: 128, nullable: true, unique: true })
  googleId: string | null;

  /** Encrypted TOTP secret (AES). Never expose in API responses. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  totpSecret: string | null;

  @ApiProperty({ example: false })
  @Column({ type: 'boolean', default: false })
  totpEnabled: boolean;

  @ApiProperty({ enum: ['none', 'pending', 'approved', 'rejected'] })
  @Column({ type: 'varchar', length: 20, default: 'none' })
  kycStatus: KycStatus;

  /** Relative path / URL of uploaded KYC document. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  kycDocumentPath: string | null;

  @Column({ type: 'text', nullable: true })
  kycNote: string | null;

  @ApiProperty({ example: true })
  @Column({ type: 'boolean', default: true })
  notifyTelegram: boolean;

  @ApiProperty({ example: true })
  @Column({ type: 'boolean', default: true })
  notifyEmail: boolean;

  /** Credits spent on AI analysis (1 credit ≈ 1 ensure/analyze call). */
  @ApiProperty({ example: 20 })
  @Column({ type: 'int', default: 20 })
  aiCredits: number;

  /** When false, login is blocked (admin panel + site). */
  @ApiProperty({ example: true })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** Last successful authentication (password / OAuth / TOTP). */
  @ApiProperty({ nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
