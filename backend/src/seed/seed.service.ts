import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { Branch } from '../branches/schemas/branch.schema.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { PasswordService } from '../common/security/password.service.js';
import { DEFAULT_ROLES, PERMISSION_RELEASES, releaseGrantsFor } from '../permissions/default-roles.js';
import { ALL_PERMISSIONS, permissionEntries } from '../permissions/permission.constants.js';
import { Permission } from '../permissions/schemas/permission.schema.js';
import { Role } from '../roles/schemas/role.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { User } from '../users/schemas/user.schema.js';

export interface SeedAdmin {
  email: string;
  password: string;
  fullName: string;
}

export interface SeedReport {
  permissions: number;
  rolesCreated: string[];
  /** "ROLE:release" pairs whose new permissions were granted on this run. */
  grantsApplied: string[];
  headOfficeCreated: boolean;
  adminCreated: boolean;
  extra: Record<string, unknown>;
}

export type SeedExtension = () => Promise<Record<string, unknown>>;

/**
 * Idempotent reference-data seeding. Only inserts what is missing (upserts by
 * natural key); it never deletes or overwrites business data.
 */
@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);
  private readonly extensions: Array<{ name: string; run: SeedExtension }> = [];

  constructor(
    @InjectModel(Permission.name) private readonly permissions: Model<Permission>,
    @InjectModel(Role.name) private readonly roles: Model<Role>,
    @InjectModel(Branch.name) private readonly branches: Model<Branch>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly settings: SettingsService,
    private readonly passwords: PasswordService,
  ) {}

  /** Domain modules (accounting, approvals…) register their own reference data. */
  register(name: string, run: SeedExtension): void {
    this.extensions.push({ name, run });
  }

  async run(admin?: SeedAdmin): Promise<SeedReport> {
    const report: SeedReport = { permissions: 0, rolesCreated: [], grantsApplied: [], headOfficeCreated: false, adminCreated: false, extra: {} };

    for (const p of permissionEntries()) {
      await this.permissions.updateOne({ key: p.key }, { $set: { module: p.module, description: p.description } }, { upsert: true }).exec();
      report.permissions += 1;
    }

    const releaseIds = PERMISSION_RELEASES.map((r) => r.id);
    for (const role of DEFAULT_ROLES) {
      const existing = await this.roles.findOne({ code: role.code, ...NOT_DELETED }).lean().exec();
      if (!existing) {
        // New roles already carry every release's permissions in their defaults.
        await this.roles.create({ ...role, isSystem: true, seededGrants: releaseIds });
        report.rolesCreated.push(role.code);
      } else if (role.code === 'SUPER_ADMIN') {
        // Super admin always holds the full, current catalogue.
        await this.roles.updateOne({ _id: existing._id }, { $set: { permissions: ALL_PERMISSIONS, isSystem: true }, $addToSet: { seededGrants: { $each: releaseIds } } }).exec();
      } else if (existing.isSystem) {
        for (const release of PERMISSION_RELEASES) {
          if ((existing.seededGrants ?? []).includes(release.id)) continue;
          const description = release.descriptions?.[role.code];
          await this.roles
            .updateOne(
              { _id: existing._id },
              {
                $addToSet: { permissions: { $each: releaseGrantsFor(release, role) }, seededGrants: release.id },
                ...(description && existing.description === description.from ? { $set: { description: description.to } } : {}),
              },
            )
            .exec();
          report.grantsApplied.push(`${role.code}:${release.id}`);
        }
      }
    }

    let headOffice = await this.branches.findOne({ isHeadOffice: true, ...NOT_DELETED }).lean().exec();
    if (!headOffice && (await this.branches.countDocuments(NOT_DELETED).exec()) === 0) {
      const created = await this.branches.create({
        code: 'HO',
        name: 'Head Office',
        isHeadOffice: true,
        address: { line1: 'Head Office', city: 'Colombo', district: 'Colombo', province: 'Western' },
        status: 'ACTIVE',
      });
      headOffice = created.toObject();
      report.headOfficeCreated = true;
    }

    await this.settings.ensureDefaults();

    for (const ext of this.extensions) {
      report.extra[ext.name] = await ext.run();
    }

    if (admin) {
      report.adminCreated = await this.ensureAdmin(admin, headOffice?._id ?? (await this.branches.findOne(NOT_DELETED).lean().exec())?._id);
    }
    this.logger.log(`Seed complete: ${JSON.stringify({ ...report, extra: Object.keys(report.extra) })}`);
    return report;
  }

  private async ensureAdmin(admin: SeedAdmin, branchId: Types.ObjectId | undefined): Promise<boolean> {
    const email = admin.email.trim().toLowerCase();
    if (await this.users.exists({ email, ...NOT_DELETED })) return false;
    if (!branchId) throw new BadRequestException('Cannot create the admin user: no branch exists');
    const role = await this.roles.findOne({ code: 'SUPER_ADMIN', ...NOT_DELETED }).lean().exec();
    if (!role) throw new BadRequestException('SUPER_ADMIN role missing');
    const { passwordMinLength } = await this.settings.section('security');
    this.passwords.assertPolicy(admin.password, passwordMinLength, { email });
    await this.users.create({
      email,
      fullName: admin.fullName,
      passwordHash: await this.passwords.hash(admin.password),
      roleIds: [role._id],
      branchId,
      mustChangePassword: true,
      status: 'ACTIVE',
    });
    return true;
  }
}
