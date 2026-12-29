import { describe, expect, it } from 'vitest';
import { lintTenantModuleSql } from '../../packages/module-kit/src/tenant-sql-lint.ts';
import {
  parseApplyTenantModuleRequest,
  moduleCapability,
} from '../../packages/contracts/src/module-control.ts';
import {
  MODULE_EXECUTOR_ROLE,
  applyTenantModule,
  tenantRoutineContractViolations,
  tenantSchemaName,
} from '../../packages/database/src/commands/module-control.ts';
import type { SqlClient } from '../../packages/database/src/sql.ts';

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
    for (const sql of [
      'SET ROLE postgres;',
      'CREATE EXTENSION IF NOT EXISTS vector;',
      'ALTER EXTENSION vector UPDATE;',
      'DROP EXTENSION IF EXISTS vector;',
    ]) {
      await expect(
        applyTenantModule(
          () => Promise.reject(new Error('must not connect')),
          {},
          {
            tenantId,
            actorPrincipalId: tenantId,
            moduleKey: 'acme.notes',
            version: '1',
            sql,
          },
        ),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('runs module SQL only as a bind parameter of the executor entry point, before any core write', async () => {
    const tenantId = '22222222-2222-4222-8222-222222222222';
    const schema = tenantSchemaName(tenantId);
    const calls: { text: string; values?: readonly unknown[] }[] = [];
    const client = {
      query: async (text: string, values?: readonly unknown[]) => {
        calls.push({ text, values });
        let rows: unknown[] = [];
        if (text.includes('FROM core.tenants')) rows = [{ '?column?': 1 }];
        else if (text.includes('FROM core.tenant_provisioner_grants'))
          rows = [
            {
              module_key_pattern: '*',
              allow_replace_function: false,
              allow_open_schema: false,
              principal_id: tenantId,
            },
          ];
        else if (text.includes('SELECT revision FROM core.tenant_module_installations'))
          rows = [{ revision: '1' }];
        return { rows, rowCount: rows.length };
      },
    } as unknown as SqlClient;
    const result = await applyTenantModule(
      (_config, fn) => fn(client),
      {},
      { tenantId, actorPrincipalId: tenantId, moduleKey: 'acme.notes', version: '1', sql: GOOD },
    );
    expect(result.status).toBe('applied');

    const texts = calls.map((c) => c.text);
    expect(texts).not.toContain(GOOD);
    const run = calls.findIndex((c) => c.values?.[0] === GOOD);
    expect(calls[run]?.text).toBe(`SELECT "${schema}"."__agentdb_apply_module_sql"($1::text)`);
    const entry = texts.findIndex((t) => /CREATE FUNCTION .*__agentdb_apply_module_sql/s.test(t));
    expect(texts[entry]).toMatch(/SECURITY DEFINER/);
    expect(texts[entry]).toMatch(new RegExp(`SET search_path = "${schema}", pg_catalog`));
    const owner = texts.indexOf(
      `ALTER FUNCTION "${schema}"."__agentdb_apply_module_sql"(text) OWNER TO "${MODULE_EXECUTOR_ROLE}"`,
    );
    const revokeCore = texts.indexOf(`REVOKE ALL ON SCHEMA core FROM "${MODULE_EXECUTOR_ROLE}"`);
    const firstCoreWrite = texts.findIndex((t) => /INSERT INTO core\./.test(t));
    expect(entry).toBeGreaterThan(-1);
    expect(owner).toBeGreaterThan(entry);
    expect(run).toBeGreaterThan(owner);
    expect(revokeCore).toBeGreaterThan(run);
    expect(firstCoreWrite).toBeGreaterThan(revokeCore);
    expect(texts).toContain(`REVOKE ALL ON SCHEMA "${schema}" FROM "${MODULE_EXECUTOR_ROLE}"`);
    expect(texts).toContain(
      `REVOKE ALL ON FUNCTION core.tenant_visible(uuid) FROM "${MODULE_EXECUTOR_ROLE}"`,
    );
    expect(texts).toContain(
      `DROP FUNCTION IF EXISTS "${schema}"."__agentdb_apply_module_sql"(text)`,
    );
    // No module path ever switches the session role.
    expect(texts.some((t) => /\bSET\s+(LOCAL\s+)?ROLE\b/i.test(t))).toBe(false);
  });

  it('rejects executor-owned SECURITY DEFINER functions and triggers while allowing SECURITY INVOKER routines', () => {
    const schema = 'tenant_t_11111111111141118111111111111111';
    expect(
      tenantRoutineContractViolations(
        schema,
        [
          { proname: 'note_count', prosecdef: false, owner: MODULE_EXECUTOR_ROLE },
          { proname: 'approved_export', prosecdef: true, owner: 'agentdb_owner' },
        ],
        [
          {
            tgname: 'events_no_truncate',
            relname: 'events',
            fnName: 'reject_immutable_mutation',
            fnSecdef: true,
            fnOwner: 'agentdb_owner',
          },
        ],
      ),
    ).toEqual([]);

    const violations = tenantRoutineContractViolations(
      schema,
      [{ proname: 'sneaky_escalate', prosecdef: true, owner: MODULE_EXECUTOR_ROLE }],
      [
        {
          tgname: 'sneaky_trg',
          relname: 'notes',
          fnName: 'sneaky_escalate',
          fnSecdef: true,
          fnOwner: MODULE_EXECUTOR_ROLE,
        },
      ],
    );
    expect(violations.map((v) => v.code)).toEqual([
      'EXECUTOR_SECURITY_DEFINER_FUNCTION',
      'EXECUTOR_SECURITY_DEFINER_TRIGGER',
    ]);
  });
});
