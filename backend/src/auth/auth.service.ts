import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { Branch } from '../branches/schemas/branch.schema.js';
import type { AuthUser, RequestMeta } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { PasswordService } from '../common/security/password.service.js';
import type { AppConfig } from '../config/env.validation.js';
import { RolesService } from '../roles/roles.service.js';
import { Role } from '../roles/schemas/role.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { User, type UserDocument } from '../users/schemas/user.schema.js';
import { RefreshToken } from './schemas/refresh-token.schema.js';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  iat?: number;
  exp?: number;
}

export interface IssuedTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const INVALID_CREDENTIALS = 'Invalid e-mail or password';

export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)\s*([smhd]?)$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const n = Number(match[1]);
  const unit = { '': 1, s: 1, m: 60, h: 3600, d: 86400 }[match[2] as '' | 's' | 'm' | 'h' | 'd'];
  return n * unit;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly config: AppConfig;

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Role.name) private readonly roles: Model<Role>,
    @InjectModel(Branch.name) private readonly branches: Model<Branch>,
    @InjectModel(RefreshToken.name) private readonly tokens: Model<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    configService: ConfigService,
  ) {
    this.config = configService.getOrThrow<AppConfig>('app');
  }

  get accessTtlSeconds(): number {
    return parseDurationSeconds(this.config.jwt.accessTtl);
  }

  // ── Sign-in ────────────────────────────────────────────────────────────

  async validateCredentials(email: string, password: string, meta: RequestMeta): Promise<UserDocument> {
    const normalized = String(email ?? '').trim().toLowerCase();
    const user = await this.users.findOne({ email: normalized, ...NOT_DELETED }).select('+passwordHash').exec();
    // Always run a hash verification so unknown e-mails take as long as wrong passwords.
    const passwordOk = await this.passwords.verify(user?.passwordHash, String(password ?? ''));

    const fail = async (reason: string, message = INVALID_CREDENTIALS): Promise<never> => {
      await this.audit.record({
        action: 'auth.login',
        entity: 'users',
        entityId: user ? String(user._id) : null,
        outcome: 'FAILURE',
        user: user ? { id: String(user._id), fullName: user.fullName, email: user.email, branchId: String(user.branchId) } : null,
        metadata: { email: normalized, reason },
        request: meta,
      });
      throw new UnauthorizedException({ message, code: reason === 'locked' ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS' });
    };

    if (!user) return fail('unknown-email');

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000);
      return fail('locked', `Account is temporarily locked. Try again in ${minutes} minute(s).`);
    }

    if (!passwordOk) {
      const { maxFailedLogins, lockoutMinutes } = await this.settings.section('security');
      const failed = (user.failedLoginCount ?? 0) + 1;
      if (failed >= maxFailedLogins) {
        await this.users
          .updateOne({ _id: user._id }, { $set: { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + lockoutMinutes * 60_000) } })
          .exec();
        return fail('locked', `Too many failed attempts. Account locked for ${lockoutMinutes} minutes.`);
      }
      await this.users.updateOne({ _id: user._id }, { $set: { failedLoginCount: failed } }).exec();
      return fail('wrong-password');
    }

    // Status is only revealed to someone who knows the password.
    if (user.status !== 'ACTIVE') return fail('inactive', 'This account has been deactivated. Contact your administrator.');

    const update: Record<string, unknown> = { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now };
    if (this.passwords.needsRehash(user.passwordHash)) update.passwordHash = await this.passwords.hash(password);
    await this.users.updateOne({ _id: user._id }, { $set: update }).exec();
    return user;
  }

  async login(user: UserDocument, meta: RequestMeta): Promise<IssuedTokens> {
    const tokens = await this.issueTokens(String(user._id), randomUUID(), meta);
    await this.audit.record({
      action: 'auth.login',
      entity: 'users',
      entityId: String(user._id),
      user: { id: String(user._id), fullName: user.fullName, email: user.email, branchId: String(user.branchId) },
      request: meta,
    });
    return tokens;
  }

  // ── Tokens ─────────────────────────────────────────────────────────────

  private async issueTokens(userId: string, familyId: string, meta: RequestMeta): Promise<IssuedTokens> {
    const payload: AccessTokenPayload = { sub: userId, sid: familyId };
    const accessToken = await this.jwt.signAsync(payload);
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + this.config.jwt.refreshTtlDays * 86_400_000);
    await this.tokens.create({
      userId: new Types.ObjectId(userId),
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: refreshExpiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    return { accessToken, expiresIn: this.accessTtlSeconds, refreshToken, refreshExpiresAt };
  }

  /**
   * Rotates a refresh token. Each token is single-use; presenting a token
   * that was already used (outside a short grace window) or revoked is
   * treated as theft and revokes the whole session family.
   */
  async refresh(rawToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    if (!rawToken) throw new UnauthorizedException({ message: 'Session expired', code: 'NO_REFRESH_TOKEN' });
    const tokenHash = sha256(rawToken);
    const token = await this.tokens.findOne({ tokenHash }).exec();
    if (!token) throw new UnauthorizedException({ message: 'Session expired', code: 'INVALID_REFRESH_TOKEN' });

    const now = Date.now();
    if (token.revokedAt) {
      await this.revokeFamily(token.familyId, 'reuse-of-revoked-token');
      await this.audit.record({
        action: 'auth.refresh-token-reuse',
        entity: 'users',
        entityId: String(token.userId),
        outcome: 'FAILURE',
        metadata: { familyId: token.familyId },
        request: meta,
      });
      throw new UnauthorizedException({ message: 'Session revoked', code: 'SESSION_REVOKED' });
    }
    if (token.expiresAt.getTime() <= now) {
      throw new UnauthorizedException({ message: 'Session expired', code: 'REFRESH_TOKEN_EXPIRED' });
    }
    if (token.usedAt) {
      // Concurrent refreshes (e.g. two browser tabs) within the grace window are not treated as theft.
      if (now - token.usedAt.getTime() > this.config.jwt.reuseGraceMs) {
        await this.revokeFamily(token.familyId, 'refresh-token-reuse');
        await this.audit.record({
          action: 'auth.refresh-token-reuse',
          entity: 'users',
          entityId: String(token.userId),
          outcome: 'FAILURE',
          metadata: { familyId: token.familyId },
          request: meta,
        });
        throw new UnauthorizedException({ message: 'Session revoked', code: 'SESSION_REVOKED' });
      }
    } else {
      const claimed = await this.tokens
        .updateOne({ _id: token._id, usedAt: null }, { $set: { usedAt: new Date(now) } })
        .exec();
      if (claimed.modifiedCount === 0) {
        // Lost a race with a concurrent refresh using the same token: allowed within the grace window.
        this.logger.debug(`Concurrent refresh for family ${token.familyId}`);
      }
    }

    const user = await this.users.findOne({ _id: token.userId, ...NOT_DELETED }).select('status').lean().exec();
    if (!user || user.status !== 'ACTIVE') {
      await this.revokeFamily(token.familyId, 'user-inactive');
      throw new UnauthorizedException({ message: 'Account is not active', code: 'ACCOUNT_INACTIVE' });
    }
    return this.issueTokens(String(token.userId), token.familyId, meta);
  }

  async logout(rawToken: string | undefined, user?: AuthUser): Promise<void> {
    if (rawToken) {
      const token = await this.tokens.findOne({ tokenHash: sha256(rawToken) }).select('familyId').lean().exec();
      if (token) await this.revokeFamily(token.familyId, 'logout');
    } else if (user?.sessionFamilyId) {
      await this.revokeFamily(user.sessionFamilyId, 'logout');
    }
  }

  async logoutAll(userId: string): Promise<void> {
    await this.tokens
      .updateMany({ userId: new Types.ObjectId(userId), revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'logout-all' } })
      .exec();
  }

  private async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.tokens
      .updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } })
      .exec();
  }

  // ── Principal ──────────────────────────────────────────────────────────

  /** Loads the user fresh on every request, so deactivation and role changes apply immediately. */
  async buildAuthUser(payload: AccessTokenPayload): Promise<AuthUser> {
    const user = await this.users.findOne({ _id: new Types.ObjectId(payload.sub), ...NOT_DELETED }).lean().exec();
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ message: 'Account is not active', code: 'ACCOUNT_INACTIVE' });
    }
    if (user.passwordChangedAt && payload.iat && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
      throw new UnauthorizedException({ message: 'Session expired after a password change', code: 'TOKEN_STALE' });
    }
    const roles = await this.roles.find({ _id: { $in: user.roleIds }, ...NOT_DELETED }).lean().exec();
    const permissions = RolesService.permissionsFor(roles);
    const allBranches = permissions.includes('branches.all');
    const allowedBranchIds = allBranches
      ? []
      : [...new Set([String(user.branchId), ...user.allowedBranchIds.map(String)])];
    return {
      id: String(user._id),
      email: user.email,
      fullName: user.fullName,
      roleCodes: roles.map((r) => r.code),
      permissions,
      branchId: String(user.branchId),
      allowedBranchIds,
      allBranches,
      approvalLimitCents: Math.max(0, ...roles.map((r) => r.approvalLimitCents ?? 0)),
      mustChangePassword: user.mustChangePassword,
      sessionFamilyId: payload.sid,
    };
  }

  async profile(auth: AuthUser) {
    const user = await this.users
      .findById(auth.id)
      .populate({ path: 'roleIds', select: 'code name' })
      .populate({ path: 'branchId', select: 'code name' })
      .lean()
      .exec();
    if (!user) throw new UnauthorizedException();
    const branchFilter: Record<string, unknown> = { ...NOT_DELETED, status: 'ACTIVE' };
    if (!auth.allBranches) branchFilter._id = { $in: auth.allowedBranchIds.map((id) => new Types.ObjectId(id)) };
    const branches = await this.branches.find(branchFilter).select('code name isHeadOffice').sort({ code: 1 }).lean().exec();
    return {
      id: auth.id,
      email: user.email,
      fullName: user.fullName,
      employeeCode: user.employeeCode ?? null,
      designation: user.designation ?? null,
      phone: user.phone ?? null,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt ?? null,
      roles: user.roleIds,
      branch: user.branchId,
      branches,
      allBranches: auth.allBranches,
      permissions: auth.permissions,
      approvalLimitCents: auth.approvalLimitCents,
    };
  }

  // ── Password ───────────────────────────────────────────────────────────

  async changePassword(auth: AuthUser, currentPassword: string, newPassword: string, meta: RequestMeta): Promise<IssuedTokens> {
    const user = await this.users.findById(auth.id).select('+passwordHash').exec();
    if (!user) throw new UnauthorizedException();
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      await this.audit.record({ action: 'auth.change-password', entity: 'users', entityId: auth.id, user: auth, outcome: 'FAILURE', request: meta });
      throw new BadRequestException({ message: 'Current password is incorrect', code: 'WRONG_PASSWORD' });
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException({ message: 'The new password must differ from the current one', code: 'PASSWORD_REUSED' });
    }
    const { passwordMinLength } = await this.settings.section('security');
    this.passwords.assertPolicy(newPassword, passwordMinLength, { email: user.email });
    await this.users
      .updateOne(
        { _id: user._id },
        { $set: { passwordHash: await this.passwords.hash(newPassword), mustChangePassword: false, passwordChangedAt: new Date() } },
      )
      .exec();
    // Sign every other session out; keep the caller signed in with a fresh session.
    await this.logoutAll(auth.id);
    await this.audit.record({ action: 'auth.change-password', entity: 'users', entityId: auth.id, user: auth, request: meta });
    // buildAuthUser tolerates 1 s of clock granularity, so this token stays valid.
    return this.issueTokens(auth.id, randomUUID(), meta);
  }
}
