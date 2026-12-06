import { BadRequestException } from '@nestjs/common';
import type { SystemSettings } from './settings.defaults.js';

/** Slab bounds must rise strictly and only the last slab may be open-ended. */
export function assertValidApitSlabs(slabs: SystemSettings['payroll']['apitSlabs']): void {
  slabs.forEach((slab, i) => {
    const last = i === slabs.length - 1;
    if (last && slab.upToCents !== null) throw new BadRequestException('The last APIT slab must be open-ended (no upper bound)');
    if (!last && slab.upToCents === null) throw new BadRequestException(`APIT slab ${i + 1} needs an upper bound`);
    const previous = i > 0 ? slabs[i - 1].upToCents : 0;
    if (!last && (slab.upToCents as number) <= (previous ?? 0)) {
      throw new BadRequestException(`APIT slab ${i + 1} must end above slab ${i}`);
    }
  });
}

export function assertValidHrSettings(hr: SystemSettings['hr']): void {
  if (hr.weeklyOffDays.length >= 7) throw new BadRequestException('At least one day of the week must be a working day');
  const codes = hr.leaveTypes.map((t) => t.code);
  if (new Set(codes).size !== codes.length) throw new BadRequestException('Leave type codes must be unique');
  const dates = hr.holidays.map((h) => h.date);
  if (new Set(dates).size !== dates.length) throw new BadRequestException('Each holiday date may appear only once');
  for (const h of hr.holidays) {
    const d = new Date(`${h.date}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== h.date) throw new BadRequestException(`Invalid holiday date ${h.date}`);
  }
}
