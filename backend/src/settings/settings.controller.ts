import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { DISTRICTS, PROVINCE_DISTRICTS } from '../common/sri-lanka.js';
import {
  CompanySettingsDto,
  GlMappingSettingsDto,
  HrSettingsDto,
  PayrollSettingsDto,
  KycSettingsDto,
  LendingSettingsDto,
  SecuritySettingsDto,
} from './dto/settings.dto.js';
import { assertValidApitSlabs, assertValidHrSettings } from './hr-settings.validation.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermissions('settings.read')
  getAll() {
    return this.settings.get();
  }

  /** Company profile, locale and arrears buckets — available to every signed-in user. */
  @Get('public')
  getPublic() {
    return this.settings.publicSettings();
  }

  @Get('reference-data')
  referenceData() {
    return { provinces: PROVINCE_DISTRICTS, districts: DISTRICTS };
  }

  @Put('company')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateCompany(@Body() dto: CompanySettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update('company', { ...dto }, user);
  }

  @Put('lending')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateLending(@Body() dto: LendingSettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update('lending', { ...dto, arrearsBuckets: dto.arrearsBuckets.map((b) => ({ ...b, maxDpd: b.maxDpd ?? null })) }, user);
  }

  @Put('kyc')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateKyc(@Body() dto: KycSettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update('kyc', { requiredDocuments: { ...dto.requiredDocuments } }, user);
  }

  @Put('gl-mapping')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateGlMapping(@Body() dto: GlMappingSettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update('glMapping', { ...dto }, user);
  }

  @Put('security')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateSecurity(@Body() dto: SecuritySettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update('security', { ...dto }, user);
  }

  @Put('hr')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateHr(@Body() dto: HrSettingsDto, @CurrentUser() user: AuthUser) {
    const value = {
      weeklyOffDays: [...dto.weeklyOffDays].sort((a, b) => a - b),
      holidays: dto.holidays.map((h) => ({ date: h.date, name: h.name })).sort((a, b) => a.date.localeCompare(b.date)),
      leaveTypes: dto.leaveTypes.map((t) => ({ code: t.code, label: t.label, daysPerYear: t.daysPerYear, paid: t.paid })),
    };
    assertValidHrSettings(value);
    return this.settings.update('hr', value, user);
  }

  @Put('payroll')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updatePayroll(@Body() dto: PayrollSettingsDto, @CurrentUser() user: AuthUser) {
    const apitSlabs = dto.apitSlabs.map((s) => ({ upToCents: s.upToCents ?? null, ratePct: s.ratePct }));
    assertValidApitSlabs(apitSlabs);
    return this.settings.update('payroll', { ...dto, apitSlabs, gl: { ...dto.gl } }, user);
  }
}
