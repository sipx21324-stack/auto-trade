import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User, KycStatus } from './user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

export type SafeUser = Omit<User, 'password' | 'totpSecret'>;

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly repo: Repository<User>,
  ) {}

  async create(dto: CreateUserDto) {
    const exists = await this.repo.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException('Email already registered');

    const hashed = dto.password
      ? await bcrypt.hash(dto.password, 10)
      : null;
    const user = this.repo.create({
      ...dto,
      password: hashed,
      email: dto.email.trim().toLowerCase(),
    });
    const saved = await this.repo.save(user);
    return this.strip(saved);
  }

  /** Create OAuth / Telegram user without password. */
  async createOAuth(data: {
    name: string;
    email: string;
    roleId?: number | null;
    telegramId?: string | null;
    telegramUsername?: string | null;
    googleId?: string | null;
  }): Promise<SafeUser> {
    const email = data.email.trim().toLowerCase();
    const exists = await this.repo.findOne({ where: { email } });
    if (exists) throw new ConflictException('Email already registered');

    const user = this.repo.create({
      name: data.name,
      email,
      password: null,
      roleId: data.roleId ?? null,
      telegramId: data.telegramId ?? null,
      telegramUsername: data.telegramUsername ?? null,
      googleId: data.googleId ?? null,
    });
    const saved = await this.repo.save(user);
    return this.strip(saved);
  }

  async findAll() {
    const users = await this.repo.find();
    return users.map((u) => this.strip(u));
  }

  async findOne(id: number) {
    const user = await this.findEntity(id);
    return this.strip(user);
  }

  async findEntity(id: number): Promise<User> {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    return user;
  }

  async findByEmail(email: string) {
    return this.repo.findOne({ where: { email: email.trim().toLowerCase() } });
  }

  async findByTelegramId(telegramId: string) {
    return this.repo.findOne({ where: { telegramId } });
  }

  async findByGoogleId(googleId: string) {
    return this.repo.findOne({ where: { googleId } });
  }

  /** Pending KYC for admin review. */
  async findPendingKyc() {
    const users = await this.repo.find({
      where: { kycStatus: 'pending' as KycStatus },
      order: { updatedAt: 'DESC' },
    });
    return users.map((u) => this.strip(u));
  }

  strip(user: User): SafeUser {
    const { password: _p, totpSecret: _t, ...rest } = user;
    return rest;
  }

  async update(id: number, dto: UpdateUserDto & Partial<User>) {
    const user = await this.findEntity(id);
    const payload: Partial<User> = { ...dto };
    if (dto.password) {
      payload.password = await bcrypt.hash(dto.password, 10);
    }
    Object.assign(user, payload);
    const saved = await this.repo.save(user);
    return this.strip(saved);
  }

  async saveEntity(user: User): Promise<User> {
    return this.repo.save(user);
  }

  async remove(id: number) {
    const user = await this.findEntity(id);
    return this.repo.remove(user);
  }
}
