import { describe, expect, it } from 'vitest';
import { parseCreateDefinitionRequest } from '@agentdb/contracts';
import { queryOne, queryRows } from '../../packages/database/src/sql.ts';
import { resolveHttpAuthClass } from '../../services/api/src/auth-catalog.ts';

describe('publication repair boundaries', () => {
  it.each(['30b8b7bf-9f03-445c-bf03-5407463e8da9', 'agent-key', 'ab'])(
    'accepts stable key %s',
    (stableKey) => {
      expect(
        parseCreateDefinitionRequest({ publisherId: 'pub', stableKey, displayName: 'Agent' })
          .stableKey,
      ).toBe(stableKey);
    },
  );
  it.each(['123-foo', '0abc', 'a', '1'.repeat(36), 'aaaa_aaa'])(
    'rejects malformed key %s',
    (stableKey) => {
      expect(() =>
        parseCreateDefinitionRequest({ publisherId: 'pub', stableKey, displayName: 'Agent' }),
      ).toThrow('validation_failed');
    },
  );
  it.each(['retain', 'retire'])('no longer routes the removed v1 cohort %s operation', (action) => {
    expect(
      resolveHttpAuthClass(
        'POST',
        `/v1/admin/installations/30b8b7bf-9f03-445c-bf03-5407463e8da9/${action}`,
      ),
    ).toBeUndefined();
  });
});

describe('narrow PostgreSQL failure classification', () => {
  it.each([
    [
      { code: '57014', message: 'canceling statement due to statement timeout' },
      'database_timeout',
      true,
    ],
    [{ message: 'Query read timeout' }, 'database_response_timeout', false],
    [{ code: 'P0001', message: 'conflict' }, 'version_conflict', false],
    [
      { code: '23505', constraint: 'agent_installations_definition_uidx' },
      'invalid_transition',
      false,
    ],
    [{ code: '23505', constraint: 'agent_deployments_active_uidx' }, 'invalid_transition', false],
    [
      { code: '57014', message: 'canceling statement due to user request' },
      'internal_error',
      false,
    ],
    [
      { code: '23505', constraint: 'unrelated', message: 'unrelated uniqueness violation' },
      'internal_error',
      false,
    ],
    [null, 'internal_error', false],
    ['primitive', 'internal_error', false],
  ])('classifies case %# without blanket retry', async (error, code, retryable) => {
    const client = {
      query: async (): Promise<never> => {
        throw error;
      },
    };
    await expect(queryOne(client, 'SELECT fixture()')).rejects.toMatchObject({ code, retryable });
    await expect(queryRows(client, 'SELECT fixture()')).rejects.toMatchObject({ code, retryable });
  });
});
