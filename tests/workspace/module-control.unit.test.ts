import { describe, expect, it } from 'vitest';
import { lintTenantModuleSql } from '../../packages/module-kit/src/tenant-sql-lint.ts';
import {
  parseApplyTenantModuleRequest,
  moduleCapability,
} from '../../packages/contracts/src/module-control.ts';
import {
  applyTenantModule,
  tenantSchemaName,
} from '../../packages/database/src/commands/module-control.ts';

const GOOD = `CREATE TABLE notes (tenant_id uuid NOT NULL, id uuid NOT NULL, PRIMARY KEY (tenant_id, id));
ALTER TABLE notes ENABLE ROW LEVEL SECURITY; ALTER TABLE notes FORCE ROW LEVEL SECURITY;
CREATE POLICY n_iso ON notes USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));`;

describe('module control plane (unit)', () => {
  it('lints missing RLS and non-tenant-first PKs with constructive hints', () => {
    expect(lintTenantModuleSql(GOOD)).toEqual([]);
    const bad = lintTenantModuleSql('CREATE TABLE t (id uuid, tenant_id uuid, PRIMARY KEY (id));');
    expect(bad.map((f) => f.code).sort()).toEqual([
      'MISSING_GUC_RLS_POLICY',
      'PRIMARY_KEY_NOT_TENANT_FIRST',
      'RLS_NOT_FORCED',
    ]);
  });

  it('parses requests strictly', () => {
    expect(
      parseApplyTenantModuleRequest({ moduleKey: 'acme.notes', version: '1', sql: GOOD }),
    ).toMatchObject({
      moduleKey: 'acme.notes',
    });
    expect(() =>
      parseApplyTenantModuleRequest({ moduleKey: 'X', version: '1', sql: GOOD }),
    ).toThrow();
    expect(() =>
      parseApplyTenantModuleRequest({ moduleKey: 'a.b', version: '1', sql: GOOD, extra: 1 }),
    ).toThrow();
    expect(moduleCapability('acme.notes')).toBe('acme.notes.*');
  });

  it('rejects privilege-changing SQL before touching the database', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    expect(tenantSchemaName(tenantId)).toBe('tenant_t_11111111111141118111111111111111');
    await expect(
      applyTenantModule(
        () => Promise.reject(new Error('must not connect')),
        {},
        {
          tenantId,
          actorPrincipalId: tenantId,
          moduleKey: 'acme.notes',
          version: '1',
          sql: 'SET ROLE postgres;',
        },
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});
