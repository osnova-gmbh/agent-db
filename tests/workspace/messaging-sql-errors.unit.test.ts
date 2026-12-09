import { describe, expect, it } from 'vitest';
import { postgresRequestFailure } from '../../packages/database/src/sql.ts';

describe('Postgres request failure mapping', () => {
  it('maps malformed input text (22P02, e.g. a non-UUID id) to validation_failed', () => {
    const failure = postgresRequestFailure({
      code: '22P02',
      message: 'invalid input syntax for type uuid: "x"',
    });
    expect(failure).toMatchObject({ code: 'validation_failed' });
    expect(JSON.stringify(failure)).not.toContain('invalid input syntax');
  });
});
