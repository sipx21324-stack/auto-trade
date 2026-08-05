import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  forwardRef,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { UserService } from '../user/user.service';
import { RoleService } from '../role/role.service';
import { TelegramService } from '../telegram/telegram.service';
import { RedisService } from '../redis/redis.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  UpdateProfileDto,
} from './dto/profile.dto';
import {
  GoogleAuthDto,
  LoginTotpDto,
  NotifyPrefsDto,
  TelegramAuthDto,
  TotpDisableDto,
  TotpEnableDto,
} from './dto/oauth.dto';
import {
  decryptSecret,
  encryptSecret,
  newTotpSecret,
  totpUri,
  verifyTotp,
} from './totp.util';

const TG_LINK_TTL_SEC = 10 * 60;
const TG_LINK_PREFIX = 'tg:link:';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserService,
    private readonly roles: RoleService,
    private readonly jwt: JwtService,
    @Inject(forwardRef(() => TelegramService))
    private readonly telegram: TelegramService,
    private readonly redis: RedisService,
  ) {}

  private async tokenFor(user: { id: number; email: string }) {
    await this.users.touchLastLogin(user.id).catch(() => undefined);
    const payload = { sub: user.id, email: user.email };
    return this.jwt.signAsync(payload);
  }

  private async pendingTotpToken(userId: number) {
    return this.jwt.signAsync(
      { sub: userId, purpose: 'totp_pending' },
      { expiresIn: '10m' },
    );
  }

  private async maybeRequireTotp(user: {
    id: number;
    email: string;
    totpEnabled?: boolean;
    password?: string | null;
    [k: string]: any;
  }, totpCode?: string) {
    if (!user.totpEnabled) {
      const { password: _p, totpSecret: _t, ...safeUser } = user as any;
      return {
        access_token: await this.tokenFor(user),
        user: safeUser,
      };
    }
    if (!totpCode) {
      return {
        requiresTotp: true as const,
        pendingToken: await this.pendingTotpToken(user.id),
      };
    }
    const full = await this.users.findEntity(user.id);
    if (!full.totpSecret || !verifyTotp(decryptSecret(full.totpSecret), totpCode)) {
      throw new UnauthorizedException('Invalid authenticator code');
    }
    const { password: _p, totpSecret: _t, ...safeUser } = full as any;
    return {
      access_token: await this.tokenFor(full),
      user: this.users.strip(full),
    };
  }

  async validateUser(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    if (user.isActive === false) {
      throw new UnauthorizedException('Account is deactivated');
    }
    return user;
  }

  async login(dto: LoginDto & { totpCode?: string }) {
    const user = await this.validateUser(dto.email, dto.password);
    return this.maybeRequireTotp(user, dto.totpCode);
  }

  async completeTotpLogin(dto: LoginTotpDto) {
    let payload: { sub: number; purpose?: string };
    try {
      payload = await this.jwt.verifyAsync(dto.pendingToken);
    } catch {
      throw new UnauthorizedException('TOTP session expired');
    }
    if (payload.purpose !== 'totp_pending') {
      throw new UnauthorizedException('Invalid TOTP session');
    }
    const user = await this.users.findEntity(payload.sub);
    if (!user.totpEnabled || !user.totpSecret) {
      throw new BadRequestException('Authenticator not enabled');
    }
    if (!verifyTotp(decryptSecret(user.totpSecret), dto.code)) {
      throw new UnauthorizedException('Invalid authenticator code');
    }
    return {
      access_token: await this.tokenFor(user),
      user: this.users.strip(user),
    };
  }

  async register(dto: RegisterDto) {
    const exists = await this.users.findByEmail(dto.email);
    if (exists) throw new ConflictException('Email already registered');

    let roleId: number | undefined;
    const userRole = await this.roles.findBySlug('user');
    roleId = userRole?.id;

    const user = await this.users.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      roleId,
    });

    return {
      access_token: await this.tokenFor(user as any),
      user,
    };
  }

  async loginWithTelegram(dto: TelegramAuthDto) {
    let tgUser: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
    };

    if (dto.initData) {
      const v = this.telegram.validateInitData(dto.initData);
      if (!v.ok || !v.user) {
        throw new UnauthorizedException('Invalid Telegram initData');
      }
      tgUser = v.user;
    } else if (dto.id && dto.hash && dto.auth_date) {
      const ok = this.telegram.validateLoginWidget({
        id: dto.id,
        first_name: dto.first_name,
        last_name: dto.last_name,
        username: dto.username,
        photo_url: dto.photo_url,
        auth_date: dto.auth_date,
        hash: dto.hash,
      });
      if (!ok) throw new UnauthorizedException('Invalid Telegram login');
      tgUser = {
        id: dto.id,
        first_name: dto.first_name,
        last_name: dto.last_name,
        username: dto.username,
      };
    } else {
      throw new BadRequestException('Telegram credentials required');
    }

    const telegramId = String(tgUser.id);
    let user = await this.users.findByTelegramId(telegramId);

    if (!user) {
      const email = `tg_${telegramId}@telegram.local`;
      const name =
        [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') ||
        tgUser.username ||
        `Telegram ${telegramId}`;
      const role = await this.roles.findBySlug('user');
      const created = await this.users.createOAuth({
        name,
        email,
        roleId: role?.id,
        telegramId,
        telegramUsername: tgUser.username ?? null,
      });
      user = await this.users.findEntity(created.id);
    }

    if (user.isActive === false) {
      throw new UnauthorizedException('Account is deactivated');
    }

    return this.maybeRequireTotp(user, dto.totpCode);
  }

  /**
   * Deep-link for attaching Telegram to the currently logged-in email account.
   * User opens https://t.me/BOT?start=link_TOKEN → bot consumes token.
   */
  async createTelegramLinkDeepLink(userId: number) {
    const me = await this.users.findOne(userId);
    if (me.telegramId) {
      return {
        alreadyLinked: true as const,
        telegramId: me.telegramId,
        telegramUsername: me.telegramUsername,
        deepLink: null as string | null,
        expiresIn: 0,
      };
    }

    const token = randomBytes(24).toString('hex');
    await this.redis.set(
      `${TG_LINK_PREFIX}${token}`,
      String(userId),
      TG_LINK_TTL_SEC,
    );

    const bot = this.telegram.botUsername;
    const deepLink = `https://t.me/${bot}?start=link_${token}`;
    return {
      alreadyLinked: false as const,
      telegramId: null,
      telegramUsername: null,
      deepLink,
      expiresIn: TG_LINK_TTL_SEC,
    };
  }

  /**
   * Called from the Telegram bot when user opens /start link_<token>.
   * Moves Telegram off orphan `tg_*@telegram.local` stubs onto the email account.
   */
  async completeTelegramLinkFromBot(
    token: string,
    telegramId: string,
    username: string | null,
  ): Promise<{ ok: true; email: string } | { ok: false; reason: string }> {
    const raw = await this.redis.get(`${TG_LINK_PREFIX}${token}`);
    if (!raw) {
      return { ok: false, reason: 'Link expired or invalid. Generate a new link from the site.' };
    }
    await this.redis.del(`${TG_LINK_PREFIX}${token}`);

    const userId = Number(raw);
    if (!Number.isFinite(userId)) {
      return { ok: false, reason: 'Invalid link payload' };
    }

    try {
      await this.attachTelegramToUser(userId, telegramId, username);
      const user = await this.users.findOne(userId);
      return { ok: true, email: user.email };
    } catch (err) {
      return {
        ok: false,
        reason: (err as Error).message || 'Could not link Telegram',
      };
    }
  }

  /** Attach telegramId to userId; reclaim from disposable Telegram-only stubs. */
  async attachTelegramToUser(
    userId: number,
    telegramId: string,
    username: string | null,
  ) {
    const target = await this.users.findEntity(userId);
    const existing = await this.users.findByTelegramId(telegramId);

    if (existing && existing.id !== userId) {
      const isStub =
        existing.email.endsWith('@telegram.local') &&
        !existing.password &&
        !existing.googleId;
      if (!isStub) {
        throw new ConflictException(
          'This Telegram is already linked to another account',
        );
      }
      existing.telegramId = null;
      existing.telegramUsername = null;
      await this.users.saveEntity(existing);
    }

    target.telegramId = telegramId;
    target.telegramUsername = username;
    await this.users.saveEntity(target);
    return this.users.strip(target);
  }

  async linkTelegram(userId: number, dto: TelegramAuthDto) {
    let telegramId: string;
    let username: string | null = null;

    if (dto.initData) {
      const v = this.telegram.validateInitData(dto.initData);
      if (!v.ok || !v.user) {
        throw new UnauthorizedException('Invalid Telegram initData');
      }
      telegramId = String(v.user.id);
      username = v.user.username ?? null;
    } else if (dto.id && dto.hash && dto.auth_date) {
      const ok = this.telegram.validateLoginWidget({
        id: dto.id,
        first_name: dto.first_name,
        last_name: dto.last_name,
        username: dto.username,
        photo_url: dto.photo_url,
        auth_date: dto.auth_date,
        hash: dto.hash,
      });
      if (!ok) throw new UnauthorizedException('Invalid Telegram login');
      telegramId = String(dto.id);
      username = dto.username ?? null;
    } else {
      throw new BadRequestException('Telegram credentials required');
    }

    return this.attachTelegramToUser(userId, telegramId, username);
  }

  private googleConfigured() {
    return Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    );
  }

  googleAuthUrl(redirectUri: string, state?: string): string {
    if (!this.googleConfigured()) {
      throw new BadRequestException('Google OAuth is not configured');
    }
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
    });
    if (state) params.set('state', state);
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async loginWithGoogle(dto: GoogleAuthDto) {
    if (!this.googleConfigured()) {
      throw new BadRequestException('Google OAuth is not configured');
    }
    const redirectUri =
      dto.redirectUri ??
      process.env.GOOGLE_REDIRECT_URI ??
      `${process.env.PUBLIC_APP_URL ?? 'http://localhost:3000'}/api/auth/google/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: dto.code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new UnauthorizedException('Google token exchange failed');
    }
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) {
      throw new UnauthorizedException('Google token missing');
    }

    const profileRes = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    );
    if (!profileRes.ok) {
      throw new UnauthorizedException('Google profile fetch failed');
    }
    const profile = (await profileRes.json()) as {
      id: string;
      email?: string;
      name?: string;
      verified_email?: boolean;
    };
    if (!profile.id || !profile.email) {
      throw new UnauthorizedException('Google account has no email');
    }

    let user = await this.users.findByGoogleId(profile.id);
    if (!user) {
      const byEmail = await this.users.findByEmail(profile.email);
      if (byEmail) {
        await this.users.update(byEmail.id, { googleId: profile.id } as any);
        user = await this.users.findEntity(byEmail.id);
      } else {
        const role = await this.roles.findBySlug('user');
        const created = await this.users.createOAuth({
          name: profile.name || profile.email.split('@')[0],
          email: profile.email,
          roleId: role?.id,
          googleId: profile.id,
        });
        user = await this.users.findEntity(created.id);
      }
    }

    if (user.isActive === false) {
      throw new UnauthorizedException('Account is deactivated');
    }

    return this.maybeRequireTotp(user, dto.totpCode);
  }

  async linkGoogle(userId: number, dto: GoogleAuthDto) {
    if (!this.googleConfigured()) {
      throw new BadRequestException('Google OAuth is not configured');
    }
    const redirectUri =
      dto.redirectUri ??
      process.env.GOOGLE_REDIRECT_URI ??
      `${process.env.PUBLIC_APP_URL ?? 'http://localhost:3000'}/api/auth/google/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: dto.code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new UnauthorizedException('Google token exchange failed');
    }
    const tokens = (await tokenRes.json()) as { access_token?: string };
    const profileRes = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    );
    if (!profileRes.ok) {
      throw new UnauthorizedException('Google profile fetch failed');
    }
    const profile = (await profileRes.json()) as {
      id: string;
      email?: string;
    };
    if (!profile.id) throw new UnauthorizedException('Google profile missing');

    const existing = await this.users.findByGoogleId(profile.id);
    if (existing && existing.id !== userId) {
      throw new ConflictException('This Google account is already linked');
    }

    const mine = await this.users.findEntity(userId);
    const patch: any = { googleId: profile.id };
    if (mine.email.endsWith('@telegram.local') && profile.email) {
      const emailTaken = await this.users.findByEmail(profile.email);
      if (!emailTaken) patch.email = profile.email.toLowerCase();
    }
    await this.users.update(userId, patch);
    return this.users.findOne(userId);
  }

  async setupTotp(userId: number) {
    const user = await this.users.findEntity(userId);
    const secret = newTotpSecret();
    user.totpSecret = encryptSecret(secret);
    user.totpEnabled = false;
    await this.users.saveEntity(user);
    return {
      secret,
      otpauthUrl: totpUri(secret, user.email),
    };
  }

  async enableTotp(userId: number, dto: TotpEnableDto) {
    const user = await this.users.findEntity(userId);
    if (!user.totpSecret) {
      throw new BadRequestException('Call /auth/totp/setup first');
    }
    if (!verifyTotp(decryptSecret(user.totpSecret), dto.code)) {
      throw new UnauthorizedException('Invalid authenticator code');
    }
    user.totpEnabled = true;
    await this.users.saveEntity(user);
    return { ok: true, totpEnabled: true };
  }

  /**
   * Verify TOTP for an already-authenticated user (trade confirms, sensitive AI actions).
   * If 2FA is disabled, returns { ok: true, required: false }.
   */
  async verifyTotpForUser(userId: number, code?: string) {
    const user = await this.users.findEntity(userId);
    if (!user.totpEnabled || !user.totpSecret) {
      return { ok: true, required: false, totpEnabled: false };
    }
    if (!code || !verifyTotp(decryptSecret(user.totpSecret), code)) {
      throw new UnauthorizedException('Invalid authenticator code');
    }
    return { ok: true, required: true, totpEnabled: true };
  }

  /** Soft check used by MCP/AI trader before asking the UI for a code. */
  async totpStatus(userId: number) {
    const user = await this.users.findEntity(userId);
    return { totpEnabled: Boolean(user.totpEnabled) };
  }

  async disableTotp(userId: number, dto: TotpDisableDto) {
    const user = await this.users.findEntity(userId);
    if (user.password && dto.password) {
      const ok = await bcrypt.compare(dto.password, user.password);
      if (!ok) throw new UnauthorizedException('Invalid password');
    } else if (user.totpSecret) {
      if (!dto.code || !verifyTotp(decryptSecret(user.totpSecret), dto.code)) {
        throw new UnauthorizedException('Invalid authenticator code');
      }
    }
    user.totpEnabled = false;
    user.totpSecret = null;
    await this.users.saveEntity(user);
    return { ok: true, totpEnabled: false };
  }

  async updateNotifyPrefs(userId: number, dto: NotifyPrefsDto) {
    const patch: any = {};
    if (dto.notifyTelegram != null) patch.notifyTelegram = dto.notifyTelegram;
    if (dto.notifyEmail != null) patch.notifyEmail = dto.notifyEmail;
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Nothing to update');
    }
    return this.users.update(userId, patch);
  }

  async submitKyc(userId: number, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Document file required');
    const dir = join(process.cwd(), 'uploads', 'kyc', String(userId));
    await mkdir(dir, { recursive: true });
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = `${Date.now()}_${safeName}`;
    const fullPath = join(dir, filename);
    await writeFile(fullPath, file.buffer);
    const rel = `uploads/kyc/${userId}/${filename}`;
    return this.users.update(userId, {
      kycStatus: 'pending',
      kycDocumentPath: rel,
      kycNote: null,
    } as any);
  }

  async reviewKyc(
    targetUserId: number,
    status: 'approved' | 'rejected',
    note?: string,
  ) {
    if (!['approved', 'rejected'].includes(status)) {
      throw new BadRequestException('Invalid status');
    }
    return this.users.update(targetUserId, {
      kycStatus: status,
      kycNote: note ?? null,
    } as any);
  }

  async listPendingKyc() {
    return this.users.findPendingKyc();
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
    const user = await this.users.findEntity(userId);
    if (!user.password) {
      throw new BadRequestException(
        'This account has no password. Set one after linking email.',
      );
    }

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
    const user = await this.users.findEntity(userId);
    if (user.password) {
      const ok = await bcrypt.compare(dto.password, user.password);
      if (!ok) {
        throw new UnauthorizedException('رمز عبور برای حذف حساب اشتباه است.');
      }
    } else if (user.totpEnabled && user.totpSecret) {
      // allow delete with password field used as totp for oauth accounts
      if (!verifyTotp(decryptSecret(user.totpSecret), dto.password)) {
        throw new UnauthorizedException('Authenticator code required to delete.');
      }
    } else {
      throw new ForbiddenException('Cannot delete account without verification');
    }
    await this.users.remove(userId);
    return { ok: true, message: 'حساب حذف شد.' };
  }
}
