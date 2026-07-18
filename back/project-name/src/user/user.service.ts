import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from './user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly repo: Repository<User>,
  ) {}

  async create(dto: CreateUserDto) {
    const exists = await this.repo.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException('Email already registered');

    const hashed = await bcrypt.hash(dto.password, 10);
    const user = this.repo.create({ ...dto, password: hashed });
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

  private async findEntity(id: number): Promise<User> {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    return user;
  }

  async findByEmail(email: string) {
    return this.repo.findOne({ where: { email } });
  }

  private strip(user: User): Omit<User, 'password'> {
    const { password, ...rest } = user;
    return rest;
  }

  async update(id: number, dto: UpdateUserDto) {
    const user = await this.findEntity(id);
    const payload: Partial<User> = { ...dto };
    if (dto.password) {
      payload.password = await bcrypt.hash(dto.password, 10);
    }
    Object.assign(user, payload);
    const saved = await this.repo.save(user);
    return this.strip(saved);
  }

  async remove(id: number) {
    const user = await this.findEntity(id);
    return this.repo.remove(user);
  }
}
