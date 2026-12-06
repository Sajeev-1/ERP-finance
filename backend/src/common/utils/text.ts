export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive "contains" regex built safely from user input. */
export function containsRegex(value: string): RegExp {
  return new RegExp(escapeRegex(value.trim()), 'i');
}

/** Normalizes Sri Lankan mobile numbers to the local 07XXXXXXXX form. */
export function normalizeMobile(value: string): string {
  const digits = value.replace(/[^\d+]/g, '');
  return digits.startsWith('+94') ? `0${digits.slice(3)}` : digits;
}
