import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from '../user/user.module';
import { RoleModule } from '../role/role.module';
import { TelegramModule } from '../telegram/telegram.module';
import { User } from '../user/user.entity';
import { Role } from '../role/role.entity';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './guards/jwt.strategy';
import { SeedService } from './seed.service';

@Module({
  imports: [
    UserModule,
    RoleModule,
    forwardRef(() => TelegramModule),
    TypeOrmModule.forFeature([User, Role]),
    PassportModule,
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET ?? 'autotrade-secret',
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, SeedService],
  exports: [AuthService],
})
export class AuthModule {}
