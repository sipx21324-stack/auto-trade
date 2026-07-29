import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { UserService } from '../../user/user.service';

export interface JwtPayload {
  sub: number;
  email: string;
}

/**
 * Accepts the JWT from either the Authorization header OR the HttpOnly
 * session cookies. The Next.js frontend proxies client calls through
 * `/api/*` rewrites, so cookies are forwarded automatically — this lets
 * logged-in users be authenticated on client-side requests without manually
 * attaching a Bearer token.
 *
 * Prefer `user_session` over `admin_session` for cookie fallback so that
 * dashboard calls (/mine, prepare, bets) resolve as the account owner when
 * both cookies exist. Admin-only routes should send Bearer via the Next
 * proxy (which still prefers admin_session for /admin paths).
 */
const fromSessionCookie = (req: Request): string | null => {
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.user_session ?? cookies?.admin_session ?? null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly userService: UserService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        fromSessionCookie,
      ]),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? 'autotrade-secret',
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.userService.findOne(payload.sub);
    if (!user) throw new UnauthorizedException();
    if ((user as { isActive?: boolean }).isActive === false) {
      throw new UnauthorizedException('Account is deactivated');
    }
    return user;
  }
}
