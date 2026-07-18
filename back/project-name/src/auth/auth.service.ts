import {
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
}
