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
 * Prefer `admin_session` over `user_session` when both exist so an admin
 * browsing the site (or with a stale user cookie) is not authenticated as
 * a non-admin and rejected with 403 on admin-only routes.
 */
const fromSessionCookie = (req: Request): string | null => {
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.admin_session ?? cookies?.user_session ?? null;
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
