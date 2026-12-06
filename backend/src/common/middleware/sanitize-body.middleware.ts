import type { NextFunction, Request, Response } from 'express';

/**
 * Defense-in-depth against MongoDB operator injection: removes any object key
 * that starts with "$" or contains "." from JSON request bodies. (Query
 * strings use Express 5's "simple" parser, which never produces objects.)
 */
function strip(value: unknown, depth = 0): unknown {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => strip(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    out[key] = strip(v, depth + 1);
  }
  return out;
}

export function sanitizeBody(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = strip(req.body);
  }
  next();
}
