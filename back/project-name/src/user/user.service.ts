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
import { ListUsersQueryDto } from './dto/list-users.query.dto';

export type SafeUser = Omit<User, 'password' | 'totpSecret'>;

export type PaginatedUsers = {
  items: SafeUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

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
    const users = await this.repo.find({ order: { id: 'DESC' } });
    return users.map((u) => this.strip(u));
  }

  async list(query: ListUsersQueryDto): Promise<PaginatedUsers> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const sort = query.sort ?? 'createdAt';
    const order = (query.order ?? 'desc').toUpperCase() as 'ASC' | 'DESC';

    const qb = this.repo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.role', 'role');

    const q = query.q?.trim();
    if (q) {
      if (/^\d+$/.test(q)) {
        qb.andWhere('(u.id = :idExact OR u.email ILIKE :q OR u.name ILIKE :q)', {
          idExact: Number(q),
          q: `%${q}%`,
        });
      } else {
        qb.andWhere('(u.email ILIKE :q OR u.name ILIKE :q)', {
          q: `%${q}%`,
        });
      }
    }

    if (query.roleId != null) {
      qb.andWhere('u.roleId = :roleId', { roleId: query.roleId });
    } else if (query.role && query.role !== 'all') {
      qb.andWhere('role.slug = :roleSlug', { roleSlug: query.role });
    }

    if (query.status === 'active') {
      qb.andWhere('u.isActive = true');
    } else if (query.status === 'inactive') {
      qb.andWhere('u.isActive = false');
    }

    if (query.auth === 'google') {
      qb.andWhere('u.googleId IS NOT NULL');
    } else if (query.auth === 'telegram') {
      qb.andWhere('u.telegramId IS NOT NULL');
    } else if (query.auth === 'password') {
      qb.andWhere('u.password IS NOT NULL');
    } else if (query.auth === 'oauth') {
      qb.andWhere('(u.googleId IS NOT NULL OR u.telegramId IS NOT NULL)');
    }

    if (query.kyc && query.kyc !== 'all') {
      qb.andWhere('u.kycStatus = :kyc', { kyc: query.kyc });
    }

    if (query.createdFrom) {
      const d = new Date(query.createdFrom);
      if (!Number.isNaN(d.getTime())) {
        qb.andWhere('u.createdAt >= :createdFrom', { createdFrom: d });
      }
    }
    if (query.createdTo) {
      const d = new Date(query.createdTo);
      if (!Number.isNaN(d.getTime())) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.createdTo)) {
          d.setHours(23, 59, 59, 999);
        }
        qb.andWhere('u.createdAt <= :createdTo', { createdTo: d });
      }
    }

    if (query.neverLoggedIn) {
      qb.andWhere('u.lastLoginAt IS NULL');
    } else {
      if (query.lastLoginFrom) {
        const d = new Date(query.lastLoginFrom);
        if (!Number.isNaN(d.getTime())) {
          qb.andWhere('u.lastLoginAt >= :lastLoginFrom', { lastLoginFrom: d });
        }
      }
      if (query.lastLoginTo) {
        const d = new Date(query.lastLoginTo);
        if (!Number.isNaN(d.getTime())) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(query.lastLoginTo)) {
            d.setHours(23, 59, 59, 999);
          }
          qb.andWhere('u.lastLoginAt <= :lastLoginTo', { lastLoginTo: d });
        }
      }
    }

    const sortCol =
      sort === 'name'
        ? 'u.name'
        : sort === 'email'
          ? 'u.email'
          : sort === 'id'
            ? 'u.id'
            : sort === 'updatedAt'
              ? 'u.updatedAt'
              : sort === 'lastLoginAt'
                ? 'u.lastLoginAt'
                : 'u.createdAt';

    qb.orderBy(sortCol, order, 'NULLS LAST').addOrderBy('u.id', 'DESC');

    const [users, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: users.map((u) => this.strip(u)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit) || 1),
    };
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

  /** Record successful login without bumping updatedAt via save(). */
  async touchLastLogin(userId: number): Promise<void> {
    await this.repo.update(userId, { lastLoginAt: new Date() });
  }

  async remove(id: number) {
    const user = await this.findEntity(id);
    return this.repo.remove(user);
  }
}
