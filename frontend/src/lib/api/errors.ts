import axios from 'axios';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly errors?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field-level validation messages, if the server returned them. */
  get details(): string[] {
    if (Array.isArray(this.errors)) return this.errors.map((e) => (typeof e === 'string' ? e : JSON.stringify(e)));
    return [];
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (axios.isAxiosError(err)) {
    if (!err.response) return new ApiError('Cannot reach the server. Check your connection.', 0, 'NETWORK');
    const body = (err.response.data ?? {}) as { message?: string | string[]; code?: string; errors?: unknown; requestId?: string };
    const message = Array.isArray(body.message) ? body.message.join('; ') : (body.message ?? err.message);
    return new ApiError(message, err.response.status, body.code, body.errors, body.requestId);
  }
  return new ApiError(err instanceof Error ? err.message : 'Unexpected error', 0);
}

export function errorMessage(err: unknown): string {
  const e = toApiError(err);
  const details = e.details.length ? ` — ${e.details.slice(0, 3).join('; ')}` : '';
  return `${e.message}${details}`;
}
