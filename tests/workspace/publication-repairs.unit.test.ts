import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { parseCreateDefinitionRequest, parseCohortTransitionRequest } from '@agentdb/contracts';
import type { CohortTransitionResource } from '@agentdb/contracts';
import { transitionAgentCohort } from '../../packages/database/src/commands/cohort-lifecycle.ts';
import { CommandError, queryOne, queryRows } from '../../packages/database/src/sql.ts';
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
  it.each(['retain', 'retire'])(
    'requires existing platform publication authority for %s',
    (action) => {
      expect(
        resolveHttpAuthClass(
          'POST',
          `/v1/admin/installations/30b8b7bf-9f03-445c-bf03-5407463e8da9/${action}`,
        ),
      ).toBe('platformAdmin');
    },
  );
  it('rejects caller identity and malformed lifecycle identifiers', () => {
    expect(() => parseCohortTransitionRequest({ tenantId: 'bad', deploymentId: 'bad' })).toThrow(
      'validation_failed',
    );
    expect(() =>
      parseCohortTransitionRequest({
        tenantId: '30b8b7bf-9f03-445c-bf03-5407463e8da9',
        deploymentId: '30b8b7bf-9f03-445c-bf03-5407463e8da9',
        principalId: 'injected',
      }),
    ).toThrow('validation_failed');
  });
});

describe('cohort lifecycle result boundary', () => {
  const input = {
    tenantId: '11111111-1111-4111-8111-111111111111',
    installationId: '22222222-2222-4222-8222-222222222222',
    deploymentId: '33333333-3333-4333-8333-333333333333',
    transition: 'retain' as const,
    idempotencyKey: 'transition-result',
    requestHash: Buffer.alloc(32, 1),
  };
  const retained: CohortTransitionResource = {
    installationId: input.installationId,
    deploymentId: input.deploymentId,
    status: 'retained',
  };

  it.each([
    ['missing row', []],
    ['missing result', [{}]],
    ['undefined result', [{ result: undefined }]],
    ['null result', [{ result: null }]],
    ['primitive result', [{ result: 'retained' }]],
    ['array result', [{ result: [retained] }]],
    ['empty result', [{ result: {} }]],
    [
      'missing installation',
      [{ result: { deploymentId: input.deploymentId, status: 'retained' } }],
    ],
    ['null installation', [{ result: { ...retained, installationId: null } }]],
    ['malformed installation', [{ result: { ...retained, installationId: 'invalid' } }]],
    [
      'missing deployment',
      [{ result: { installationId: input.installationId, status: 'retained' } }],
    ],
    ['numeric deployment', [{ result: { ...retained, deploymentId: 3 } }]],
    ['malformed deployment', [{ result: { ...retained, deploymentId: 'invalid' } }]],
    [
      'missing status',
      [{ result: { installationId: input.installationId, deploymentId: input.deploymentId } }],
    ],
    ['null status', [{ result: { ...retained, status: null } }]],
    ['unknown status', [{ result: { ...retained, status: 'active' } }]],
  ])('rejects %s instead of succeeding with an invalid resource', async (_label, rows) => {
    const query = vi.fn().mockResolvedValue({ rows });
    await expect(transitionAgentCohort({ query }, input)).rejects.toBeInstanceOf(CommandError);
    await expect(transitionAgentCohort({ query }, input)).rejects.toMatchObject({
      code: 'internal_error',
      detail: undefined,
      retryable: false,
    });
  });

  it.each([
    ['retain', 'retained'],
    ['retire', 'disabled'],
  ] as const)(
    'preserves %s results, additive fields and replay bytes',
    async (transition, status) => {
      const result = { ...retained, status, extension: { revision: 1 }, replayed: false };
      const query = vi.fn().mockResolvedValue({ rows: [{ result }] });
      const client = { query };
      const first = await transitionAgentCohort(client, { ...input, transition });
      const replay = await transitionAgentCohort(client, { ...input, transition });
      expectTypeOf(first).toEqualTypeOf<CohortTransitionResource>();
      expect(first).toBe(result);
      expect(JSON.stringify(replay)).toBe(JSON.stringify(result));
      expect(query).toHaveBeenCalledWith(
        'SELECT core.cmd_transition_agent_cohort($1::uuid,$2::uuid,$3::uuid,$4,$5,$6) AS result',
        [
          input.tenantId,
          input.installationId,
          input.deploymentId,
          transition,
          input.idempotencyKey,
          input.requestHash,
        ],
      );
    },
  );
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
