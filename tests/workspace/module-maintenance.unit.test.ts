import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  assertTransactionalModuleSql,
  manifestDigest,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.js';
import {
  applyModule,
  type ApprovedModuleArtifact,
} from '../../packages/deployment/src/modules/install.js';
import { verifyRetainedFunctions } from '../../packages/deployment/src/modules/catalog.js';

vi.mock('../../packages/deployment/src/modules/session.js', async (original) => ({
  ...(await original<typeof import('../../packages/deployment/src/modules/session.js')>()),
  moduleSession: vi.fn(async () => {
    throw new Error('validated-before-database');
  }),
}));

afterEach(() => vi.restoreAllMocks());

describe('artifact-pinned module maintenance', () => {
  it.each([
    'DROP TABLE {{tenantSchema}}.old;',
    'ALTER TABLE {{tenantSchema}}.old RENAME TO current;',
  ])('requires maintenance approval for %s', (sql) => {
    expect(() => assertTransactionalModuleSql(sql)).toThrow();
    expect(() => assertTransactionalModuleSql(sql, true)).not.toThrow();
  });
  it.each([
    'COMMIT;',
    'DROP SCHEMA tenant;',
    'CREATE ROLE elevated;',
    'DROP TABLE core.runs;',
    'UPDATE core.runs SET lifecycle=1;',
    'GRANT ALL ON SCHEMA core TO PUBLIC;',
    'SELECT {{unapproved}};',
  ])('retains privileged and transactional checks during maintenance: %s', (sql) => {
    expect(() => assertTransactionalModuleSql(sql, true)).toThrow();
  });
  it('permits only named retained OIDs, never removal or unrelated replacements', async () => {
    const query = vi.fn();
    const client = { query } as unknown as Parameters<typeof verifyRetainedFunctions>[0];
    const result = (rows: { oid: string; definition: string }[]) => ({
      rows,
      command: 'SELECT',
      rowCount: rows.length,
      oid: 0,
      fields: [],
    });
    const prior = new Map([
      ['11', 'old'],
      ['12', 'unrelated'],
    ]);
    query.mockResolvedValue(
      result([
        { oid: '11', definition: 'new' },
        { oid: '12', definition: 'unrelated' },
      ]),
    );
    await expect(verifyRetainedFunctions(client, 'tenant_test', prior)).rejects.toThrow();
    await expect(
      verifyRetainedFunctions(client, 'tenant_test', prior, new Set(['11'])),
    ).resolves.toBeUndefined();
    query.mockResolvedValue(
      result([
        { oid: '11', definition: 'new' },
        { oid: '12', definition: 'changed' },
      ]),
    );
    await expect(
      verifyRetainedFunctions(client, 'tenant_test', prior, new Set(['11'])),
    ).rejects.toThrow();
    query.mockResolvedValue(result([{ oid: '12', definition: 'unrelated' }]));
    await expect(
      verifyRetainedFunctions(client, 'tenant_test', prior, new Set(['11'])),
    ).rejects.toThrow();
  });
  it('checks exact artifact identity and approval scope before database access', async () => {
    const root = await mkdtemp(join(tmpdir(), 'module-maintenance-'));
    try {
      const sql = 'DROP TABLE {{tenantSchema}}.retired;';
      const manifest: ModuleManifest = {
        formatVersion: 1,
        moduleKey: 'test.maintenance',
        version: '1.0.0',
        platform: { minSchema: 168, maxSchema: 999999 },
        upgradeFrom: [],
        retention: 'preserve',
        migrations: [
          {
            id: '000001',
            path: 'sql/maintenance.sql',
            sha256: createHash('sha256').update(sql).digest('hex'),
          },
          {
            id: '000002',
            path: 'sql/additive.sql',
            sha256: createHash('sha256').update('SELECT 1;').digest('hex'),
          },
        ],
        files: [],
        exports: [],
        resources: [],
        policies: [],
        evidence: [],
      };
      await mkdir(join(root, 'sql'));
      await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));
      await writeFile(join(root, 'sql/maintenance.sql'), sql);
      await writeFile(join(root, 'sql/additive.sql'), 'SELECT 1;');
      const artifactSha256 = manifestDigest(manifest);
      const request = {
        tenantId: '3152bdfd-c756-4234-8d15-a5d81d8a3d1a',
        bundlePath: root,
        approvedArtifactSha256: artifactSha256,
      };
      const approval = { moduleKey: manifest.moduleKey, artifactSha256 };
      await expect(applyModule({}, request, [])).rejects.toThrow('permission_denied');
      await expect(
        applyModule({}, request, [{ ...approval, artifactSha256: '0'.repeat(64) }]),
      ).rejects.toThrow('permission_denied');
      // The legacy format-1 installer and its per-migration maintenance approval are gone:
      // the timestamp baseline installs only platform contract 2, so a format-1 artifact is
      // refused before database access, with or without a maintenance approval.
      for (const approved of [
        approval,
        { ...approval, maintenance: { migrationIds: ['000002'], replaceFunctions: [] } },
        {
          ...approval,
          maintenance: { migrationIds: ['000001'], replaceFunctions: ['invoice_eval_get'] },
        },
      ])
        await expect(applyModule({}, request, [approved])).rejects.toMatchObject({
          detail: 'module platform contract 2 required',
        });
      for (const maintenance of [
        null,
        {},
        { migrationIds: ['unknown'], replaceFunctions: [] },
        { migrationIds: ['000001'], replaceFunctions: ['core.fn'] },
        { migrationIds: ['000001'], replaceFunctions: [], extra: true },
      ]) {
        const invalid = { ...approval, maintenance } as unknown as ApprovedModuleArtifact;
        await expect(applyModule({}, request, [invalid])).rejects.toMatchObject({
          detail: 'maintenance approval scope',
        });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
