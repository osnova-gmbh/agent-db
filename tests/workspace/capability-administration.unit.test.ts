import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseGrantCapabilityRequest,
  parseRevokeCapabilityRequest,
} from '../../packages/contracts/src/capability-grants.ts';
import { operationParameters } from '../../scripts/generate-contracts/operation-rules.mjs';

const principalId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const valid = { principalId, capability: 'records.read', scope: {} };
describe('capability administration contract', () => {
  it.each([
    valid,
    {
      installationId: principalId,
      capability: 'records.write',
      scope: { moduleKey: 'fixture.grants-1' },
    },
  ])('accepts one exact typed target and supported scope', (value) => {
    expect(parseGrantCapabilityRequest(value)).toEqual(value);
  });
  it.each([
    null,
    {},
    { ...valid, installationId: principalId },
    { ...valid, principalId: null },
    { ...valid, principalId: 'not-a-uuid' },
    { ...valid, capability: '*' },
    { ...valid, scope: { moduleKey: 'fixture.ok', runId: principalId } },
    { ...valid, tenantId: principalId },
    { ...valid, scope: null },
    { ...valid, scope: { moduleKey: 1 } },
  ])('rejects malformed or ambiguous grants', (value) => {
    expect(() => parseGrantCapabilityRequest(value)).toThrow('validation_failed');
  });
  it.each([
    {},
    null,
    { expectedVersion: 0 },
    { expectedVersion: 1.5 },
    { expectedVersion: 1, scope: {} },
  ])('rejects unsafe revoke versions', (value) => {
    expect(() => parseRevokeCapabilityRequest(value)).toThrow('validation_failed');
  });
  it('publishes exactly bounded pagination and nullable resource fields', () => {
    const parameters = operationParameters({
      method: 'GET',
      path: '/v1/admin/tenants/{tenantId}/capability-grants',
      auth: 'platformAdmin',
      response: 'CapabilityGrantPage',
    });
    expect(parameters.filter((p: { in: string }) => p.in === 'query')).toEqual([
      {
        name: 'limit',
        in: 'query',
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 100 },
      },
      { name: 'after', in: 'query', required: false, schema: { type: 'string', format: 'uuid' } },
    ]);
    const ts = readFileSync(
      new URL('../../packages/sdk/src/generated.ts', import.meta.url),
      'utf8',
    );
    expect(ts).toContain('nextCursor: string | null');
    expect(ts).toContain('revokedAt: string | null');
    const python = readFileSync(
      new URL('../../clients/python/agentdb/generated.py', import.meta.url),
      'utf8',
    );
    expect(python).toContain('nextCursor: str | None');
    expect(python).toContain('revokedAt: str | None');
  });
});
