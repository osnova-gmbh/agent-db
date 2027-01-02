import { HttpCommandError } from './errors.js';

/**
 * A list `limit` query parameter: a canonical positive decimal no greater than `max`.
 * `Number()` alone would also admit `0x10`, `1e2`, ` 7 ` and `5.0`.
 */
export function parseDecimalLimit(raw: string, max: number, field = 'limit'): number {
  if (!/^[1-9][0-9]{0,8}$/.test(raw) || Number(raw) > max) {
    throw new HttpCommandError('validation_failed', field);
  }
  return Number(raw);
}
