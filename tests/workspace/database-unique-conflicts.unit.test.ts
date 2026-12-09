import { describe, it, expect } from 'vitest';
import {
  CommandError,
  postgresRequestFailure,
  throwIfPostgres,
} from '../../packages/database/src/sql.js';
import { statusFor } from '../../services/api/src/errors.js';

const uniqueViolation = (constraint: string) => ({
  code: '23505',
  constraint,
  message: `duplicate key value violates unique constraint "${constraint}"`,
});

describe('database unique-violation classification', () => {
  it('maps a duplicate live tenant slug to a 409 caller conflict', () => {
    const classified = postgresRequestFailure(uniqueViolation('tenants_slug_live_uidx'));
    expect(classified).toBeInstanceOf(CommandError);
    expect(classified?.code).toBe('version_conflict');
    expect(classified?.detail).toBe('tenant slug already exists');
    expect(classified?.retryable).toBe(false);
    expect(statusFor('version_conflict')).toBe(409);
  });
  it('raises the conflict instead of internal_error at the command boundary', () => {
    expect(() => throwIfPostgres(uniqueViolation('tenants_slug_live_uidx'))).toThrow(
      expect.objectContaining({ code: 'version_conflict' }),
    );
  });
  it('keeps unrelated unique violations as internal errors', () => {
    expect(postgresRequestFailure(uniqueViolation('some_other_uidx'))).toBeUndefined();
    expect(() => throwIfPostgres(uniqueViolation('some_other_uidx'))).toThrow(
      expect.objectContaining({ code: 'internal_error' }),
    );
  });
  it('requires the exact SQLSTATE and constraint', () => {
    expect(
      postgresRequestFailure({ code: '23503', constraint: 'tenants_slug_live_uidx' }),
    ).toBeUndefined();
  });
});
