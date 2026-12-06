import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min, ValidateIf } from 'class-validator';
import { isValidNic } from '../utils/nic.js';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * "May be omitted, but not null". class-validator's @IsOptional() also skips
 * every rule for null, which would let null reach the database.
 */
export const IsOptionalDefined = () => ValidateIf((_obj, value) => value !== undefined);

/** Money amount in integer cents (LKR minor units). */
export const IsCents = (opts: { min?: number; max?: number } = {}) =>
  applyDecorators(IsInt({ message: '$property must be an integer amount in cents' }), Min(opts.min ?? 0), Max(opts.max ?? 1e15));

/** Trims strings; leaves other values untouched. */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Upper-cases + trims strings. */
export const UpperTrim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

/** Calendar date in ISO yyyy-MM-dd form. */
export const IsDateOnly = () =>
  Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be a date in yyyy-MM-dd format' });

/** Sri Lankan mobile number, e.g. 0771234567 or +94771234567. */
export const IsSriLankanMobile = () =>
  Matches(/^(?:\+94|0)7\d{8}$/, { message: '$property must be a Sri Lankan mobile number (07XXXXXXXX)' });

/** Sri Lankan NIC — old (9 digits + V/X) or new (12 digits) format with a valid birth-day segment. */
export function IsNic(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isNic',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a valid Sri Lankan NIC number`, ...options },
      validator: { validate: (value: unknown) => typeof value === 'string' && isValidNic(value) },
    });
}

export { IsOptional };
