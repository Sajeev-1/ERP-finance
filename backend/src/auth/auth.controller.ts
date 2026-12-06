import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { REFRESH_COOKIE } from '../common/constants.js';
import { AllowPendingPasswordChange } from '../common/decorators/allow-pending-password.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import type { AppConfig } from '../config/env.validation.js';
import type { UserDocument } from '../users/schemas/user.schema.js';
import { AuthService, type IssuedTokens } from './auth.service.js';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto.js';
import { CsrfHeaderGuard } from './guards/csrf-header.guard.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { requestMeta } from './request-meta.js';
import { CredentialThrottle } from '../common/security/throttling.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  private readonly config: AppConfig;

  constructor(
    private readonly auth: AuthService,
    configService: ConfigService,
  ) {
    this.config = configService.getOrThrow<AppConfig>('app');
  }

  private cookieOptions(expires?: Date): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'strict',
      path: `/${this.config.apiPrefix}/auth`,
      expires,
    };
  }

  private async respond(res: Response, tokens: IssuedTokens, auth: AuthUser | null) {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, this.cookieOptions(tokens.refreshExpiresAt));
    const principal =
      auth ?? (await this.auth.buildAuthUser(this.decode(tokens.accessToken)));
    return {
      accessToken: tokens.accessToken,
      tokenType: 'Bearer',
      expiresIn: tokens.expiresIn,
      user: await this.auth.profile(principal),
    };
  }

  private decode(token: string) {
    const [, payload] = token.split('.');
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string; sid: string; iat: number };
  }

  @Post('login')
  @Public()
  @HttpCode(200)
  // Per IP: generous enough for a branch office behind one public IP. Per IP + account: strict.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @CredentialThrottle(10)
  @UseGuards(LocalAuthGuard)
  @ApiBody({ type: LoginDto })
  async login(@Req() req: Request & { user: UserDocument }, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.login(req.user, requestMeta(req));
    return this.respond(res, tokens, null);
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  // Every page load and new tab refreshes the session, so only the global per-IP limit applies.
  @UseGuards(CsrfHeaderGuard)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = (req.cookies as Record<string, string | undefined> | undefined)?.[REFRESH_COOKIE];
    try {
      const tokens = await this.auth.refresh(raw, requestMeta(req));
      return await this.respond(res, tokens, null);
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw err;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(200)
  @UseGuards(CsrfHeaderGuard)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = (req.cookies as Record<string, string | undefined> | undefined)?.[REFRESH_COOKIE];
    await this.auth.logout(raw);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { success: true };
  }

  @Post('logout-all')
  @ApiBearerAuth()
  @HttpCode(200)
  @AllowPendingPasswordChange()
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logoutAll(user.id);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @AllowPendingPasswordChange()
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user);
  }

  @Post('change-password')
  @ApiBearerAuth()
  @HttpCode(200)
  @SkipAudit()
  @AllowPendingPasswordChange()
  @CredentialThrottle(10)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.changePassword(user, dto.currentPassword, dto.newPassword, requestMeta(req));
    return this.respond(res, tokens, { ...user, mustChangePassword: false });
  }
}
