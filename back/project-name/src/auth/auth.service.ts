import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UserService } from '../user/user.service';
import { RoleService } from '../role/role.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  UpdateProfileDto,
} from './dto/profile.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserService,
    private readonly roles: RoleService,
    private readonly jwt: JwtService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    return user;
  }

  async login(dto: LoginDto) {
    const user = await this.validateUser(dto.email, dto.password);
    const payload = { sub: user.id, email: user.email };
    const { password, ...safeUser } = user as any;
    return {
      access_token: await this.jwt.signAsync(payload),
      user: safeUser,
    };
  }

  async register(dto: RegisterDto) {
    const exists = await this.users.findByEmail(dto.email);
    if (exists) throw new ConflictException('Email already registered');

    let roleId: number | undefined;
    if (dto.roleSlug) {
      const role = await this.roles.findBySlug(dto.roleSlug);
      roleId = role?.id;
    }

    const user = await this.users.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      roleId,
    });

    const payload = { sub: (user as any).id, email: (user as any).email };
    const { password, ...safeUser } = user as any;
    return {
      access_token: await this.jwt.signAsync(payload),
      user: safeUser,
    };
  }

  async updateProfile(userId: number, dto: UpdateProfileDto) {
    if (!dto.name && !dto.email) {
      throw new BadRequestException('Nothing to update');
    }
    if (dto.email) {
      const existing = await this.users.findByEmail(dto.email);
      if (existing && existing.id !== userId) {
        throw new ConflictException('این ایمیل قبلاً ثبت شده است.');
      }
    }
    return this.users.update(userId, {
      ...(dto.name ? { name: dto.name.trim() } : {}),
      ...(dto.email ? { email: dto.email.trim().toLowerCase() } : {}),
    });
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const safe = await this.users.findOne(userId);
    const user = await this.users.findByEmail(safe.email);
    if (!user) throw new UnauthorizedException();

    const ok = await bcrypt.compare(dto.currentPassword, user.password);
    if (!ok) {
      throw new UnauthorizedException('رمز فعلی اشتباه است.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'رمز جدید باید با رمز فعلی فرق داشته باشد.',
      );
    }
    await this.users.update(userId, { password: dto.newPassword });
    return { ok: true };
  }

  async deleteAccount(userId: number, dto: DeleteAccountDto) {
    const safe = await this.users.findOne(userId);
    const user = await this.users.findByEmail(safe.email);
    if (!user) throw new UnauthorizedException();

    const ok = await bcrypt.compare(dto.password, user.password);
    if (!ok) {
      throw new UnauthorizedException('رمز عبور برای حذف حساب اشتباه است.');
    }
    await this.users.remove(userId);
    return { ok: true, message: 'حساب حذف شد.' };
  }
}
