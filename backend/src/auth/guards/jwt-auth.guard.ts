import { ForbiddenException, Injectable, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { ALLOW_PENDING_PASSWORD_KEY, IS_PUBLIC_KEY } from '../../common/constants.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';

/**
 * Global guard: every route requires a valid access token unless marked
 * @Public(). Users who must change their password can only reach routes
 * marked @AllowPendingPasswordChange().
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    await (super.canActivate(context) as Promise<boolean>);
    const user = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (user?.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_KEY, targets)) {
      throw new ForbiddenException({ message: 'You must change your password before continuing', code: 'PASSWORD_CHANGE_REQUIRED' });
    }
    return true;
  }

  handleRequest<TUser = AuthUser>(err: unknown, user: TUser | false, info: unknown): TUser {
    if (err) throw err;
    if (!user) {
      const expired = (info as { name?: string } | undefined)?.name === 'TokenExpiredError';
      throw new UnauthorizedException({
        message: expired ? 'Access token expired' : 'Authentication required',
        code: expired ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED',
      });
    }
    return user;
  }
}
