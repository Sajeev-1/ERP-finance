import { HttpException } from '@nestjs/common';

const redact = (text: string) => text.replace(/mongodb(\+srv)?:\/\/\S+/g, '<redacted-uri>');

/** One readable line for a failed CLI script: the reason, any validation details, never the database URI. */
export function describeScriptError(err: unknown): string {
  if (!(err instanceof Error)) return 'Unexpected error';
  let text = err.message;
  if (err instanceof HttpException) {
    const body = err.getResponse() as { errors?: unknown };
    if (Array.isArray(body?.errors) && body.errors.length) text += ` (${body.errors.map(String).join('; ')})`;
  }
  return redact(text);
}
