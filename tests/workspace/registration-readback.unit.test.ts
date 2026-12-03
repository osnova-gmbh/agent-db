import { describe, it, expect } from 'vitest';
import { parseRegistrationReadbackRequest } from '../../packages/contracts/src/registration-readback.js';
import { readRegistration } from '../../packages/database/src/commands/registration-readback.js';
import type { SqlClient } from '../../packages/database/src/sql.js';
import { HTTP_OPERATIONS } from '../../packages/contracts/src/catalog.js';

const tenantId = '00000000-0000-4000-8000-000000000001';
const principalId = '00000000-0000-4000-8000-000000000002';
describe('registration readback input boundary', () => {
  it('publishes the authenticated registration operation in the generated catalog', () => {
    expect(
      HTTP_OPERATIONS.find((operation) => operation.operationId === 'readRegistration'),
    ).toMatchObject({
      path: '/v1/admin/registration/readback',
      method: 'POST',
      auth: 'platformAdmin',
      request: 'RegistrationReadbackRequest',
      response: 'RegistrationReadback',
    });
  });
  it('accepts empty preflight and selected resource identifiers', () => {
    expect(
      parseRegistrationReadbackRequest({ tenantId, principalId, resources: {} }).resources,
    ).toEqual({});
    expect(
      parseRegistrationReadbackRequest({
        tenantId,
        principalId,
        resources: { installation: tenantId },
      }).resources.installation,
    ).toBe(tenantId);
  });
  it.each([
    { tenantId, principalId, resources: {}, scope: 'platform' },
    { tenantId, principalId, resources: { query: 'SELECT 1' } },
    { tenantId, principalId, resources: { worker: '../other' } },
    { tenantId: 'invalid', principalId, resources: {} },
    { tenantId, principalId, resources: [] },
  ])('rejects malformed or extra authority input', (input) => {
    expect(() => parseRegistrationReadbackRequest(input)).toThrow('validation_failed');
  });
  it('requires platform context before any canonical resource read', async () => {
    const calls: string[] = [];
    const client: SqlClient = {
      async query(sql) {
        calls.push(sql);
        throw new Error('permission_denied');
      },
    };
    await expect(
      readRegistration(client, { tenantId, principalId, resources: {} }),
    ).rejects.toThrow('permission_denied');
    expect(calls).toEqual(["SELECT core.require_scope('platform')"]);
  });
});
