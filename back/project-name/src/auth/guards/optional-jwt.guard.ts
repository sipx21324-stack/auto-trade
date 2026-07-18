import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Like JwtAuthGuard but does NOT reject when no/invalid token is present.
 * It simply leaves `req.user` unset so controllers can fall back to an
 * anonymous (localStorage) identity. This keeps the public betting flow
 * working while still attaching a verified user for logged-in callers.
 */
@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest(err: any, user: any, _info: any, context: any) {
    // No token / invalid token -> anonymous (user undefined), no error
    if (err || !user) return undefined;
    return user;
  }
}
