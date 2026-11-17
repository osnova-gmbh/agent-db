import { describe, expect, it, vi } from 'vitest';
import {
  applyModule,
  planModule,
  type ApprovedModuleArtifact,
} from '../../packages/deployment/src/modules/install.js';

const fixture = vi.hoisted(() => ({
  bundle: undefined as unknown,
  client: undefined as unknown,
}));

vi.mock('../../packages/module-kit/dist/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../packages/module-kit/src/index.js')>()),
  loadModuleBundle: async () => fixture.bundle,
}));

vi.mock('../../packages/deployment/src/modules/session.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../packages/deployment/src/modules/session.js')>()),
  moduleSession: async <T>(
    _config: unknown,
    work: (client: unknown, deadlineAt: number, restoreStatementTimeoutMs: number) => Promise<T>,
  ): Promise<T> => work(fixture.client, Number.MAX_SAFE_INTEGER, 0),
  tenantInstallLock: async <T>(
    _client: unknown,
    _tenantId: string,
    work: () => Promise<T>,
  ): Promise<T> => work(),
  transaction: async <T>(_client: unknown, work: () => Promise<T>): Promise<T> => work(),
}));

const TENANT = '11111111-1111-4111-8111-111111111111';
const OLD_DIGEST = 'a01916306adf1ae96a4a744a9bf41d9c649fb86fb8609121a35e2051b8430cf5';
const NEW_DIGEST = 'f55148d6872a307d0115743ab4cf674510a7861520619d168742ac1a115574e0';
const HANDOFF_DIGEST = 'f63265370cbc34bfc0f5aa2b773fa25cf79e82afcf3dee43dc72032b70c66d37';
const PLATFORM_DIGEST = 'e6474216bb4d4018ef753b7677a071aa09d3bbd7fe183516e1f7d2b1ebb0040d';
const PREVIOUS = Array.from({ length: 10 }, (_, index) => ({
  id: `previous_${index + 1}`,
  sha256: 'a'.repeat(64),
  path: `migrations/previous_${index + 1}.sql`,
}));
const OLD_PENDING = [
  [
    '000008__invoice_fx_comparison',
    'a076fbd3e1173ccaa33e49cab054813a5764beea3a7bdf4327b813b763e5995e',
  ],
  [
    '000009__invoice_fx_governance',
    '11ee8d19bd6f0e181935424b2a626096af1cf326d1e9e167df6d92aebca38dde',
  ],
  [
    '000010__invoice_dominance_exports',
    'a9e15ce2de3a9fdd0b5c631ebf0f5379a4b1d76b1657decdcd1526aefbba065c',
  ],
] as const;
const NEW_PENDING = [
  [
    '000011__invoice_transaction_reservations',
    'c5cdf803cd12f168e3f641794f21e5145dc85d98934b453684492fdda837f6a1',
  ],
  [
    '000012__invoice_existing_voucher_attachment',
    '1ac08453797cd5801d8892683b7aa25b672bbeb384b3a60a5138c941c4516e55',
  ],
  [
    '000013__invoice_module_settings_validator',
    '5d6ceed15c6e77892814ba287b9a37ddeac41f2f3f9301ed9df6ac474b250e0d',
  ],
] as const;
const HANDOFF_PENDING = [
  [
    '000014__invoice_retained_namespace_handoff',
    '8cfa852d3fb9beddfb0a08fbc9a7f59e355f375319be871dfd69905a4dfbd912',
  ],
] as const;
const exactMaintenance = {
  migrationIds: ['000012__invoice_existing_voucher_attachment'],
  replaceFunctions: ['invoice_assert_material_dominance_private'],
};
const handoffMaintenance = {
  migrationIds: ['000014__invoice_retained_namespace_handoff'],
  replaceFunctions: ['invoice_assert_settings_private'],
};

type Migration = { id: string; sha256: string; path: string };
type Scenario = {
  baseVersion: '1.0.0' | '1.1.0' | '1.3.0' | '1.4.0' | '1.5.4' | '1.5.5';
  targetVersion: '1.1.0' | '1.3.0' | '1.4.0' | '1.4.1' | '1.5.5' | '1.5.6';
  digest: string;
  applied: Migration[];
  pending: Migration[];
  head: number;
  maxSchema: number;
};

function pending(rows: ReadonlyArray<readonly [string, string]>): Migration[] {
  return rows.map(([id, sha256]) => ({ id, sha256, path: `migrations/${id}.sql` }));
}

function scenario(overrides: Partial<Scenario> = {}) {
  const source: Scenario = {
    baseVersion: '1.1.0',
    targetVersion: '1.3.0',
    digest: NEW_DIGEST,
    applied: PREVIOUS,
    pending: pending(NEW_PENDING),
    head: 201,
    maxSchema: 201,
    ...overrides,
  };
  const migrations = [...source.applied, ...source.pending];
  fixture.bundle = {
    artifactSha256: source.digest,
    manifest: {
      moduleKey: 'cogit.invoice',
      version: source.targetVersion,
      retention: 'preserve',
      platform: { minSchema: 177, maxSchema: source.maxSchema },
      upgradeFrom: [source.baseVersion],
      migrations,
      exports: [],
      resources: [],
      policies: [],
      evidence: [],
    },
    files: new Map(migrations.map((migration) => [migration.path, Buffer.from('SELECT 1;')])),
  };
  const rows = (items: Record<string, unknown>[]) => ({ rows: items, rowCount: items.length });
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('SELECT max(sequence)')) return rows([{ head: source.head }]);
    if (sql.includes('FROM core.tenants WHERE')) return rows([{}]);
    if (sql.startsWith('SELECT * FROM core.tenant_modules'))
      return rows([{ version: source.baseVersion, artifact_sha256: 'b'.repeat(64), revision: 2 }]);
    if (sql.startsWith('SELECT version,artifact_sha256 FROM core.tenant_modules'))
      return rows([{ version: source.baseVersion, artifact_sha256: 'b'.repeat(64) }]);
    if (sql.startsWith('SELECT migration_id,sha256 FROM core.module_migrations'))
      return rows(
        source.applied.map((migration) => ({
          migration_id: migration.id,
          sha256: migration.sha256,
        })),
      );
    if (sql.includes('SELECT 1 FROM core.runs r')) return rows([{}]);
    if (sql.startsWith('INSERT INTO core.module_installation_runs'))
      throw new Error('reached installation attempt');
    return rows([]);
  });
  fixture.client = { query };
  const request = {
    tenantId: TENANT,
    bundlePath: 'fixture-invoice-bundle',
    approvedArtifactSha256: source.digest,
  };
  const approval: ApprovedModuleArtifact = {
    moduleKey: 'cogit.invoice',
    artifactSha256: source.digest,
    retainPinnedWork: true,
    ...(source.targetVersion === '1.3.0' ? { maintenance: exactMaintenance } : {}),
    ...(source.targetVersion === '1.4.0' ? { maintenance: handoffMaintenance } : {}),
  };
  return { query, request, approval };
}

function drained(query: ReturnType<typeof scenario>['query']): boolean {
  return query.mock.calls.some(([sql]) => sql.includes('SELECT 1 FROM core.runs r'));
}

describe('exact invoice retained-work installation exception', () => {
  it('permits the exact schema-228 metadata update while preserving pinned work', async () => {
    const { query, request, approval } = scenario({
      baseVersion: '1.5.4',
      targetVersion: '1.5.5',
      digest: '89b946c81863bdf417c759a67c8cdcc2fa5e918d4bfd355433fa535943751eae',
      pending: [],
      head: 228,
      maxSchema: 228,
    });
    await expect(planModule({}, request, [approval])).resolves.toMatchObject({
      baseVersion: '1.5.4',
      moduleVersion: '1.5.5',
      pendingMigrations: [],
      status: 'ready',
    });
    await expect(applyModule({}, request, [approval])).rejects.toThrow(
      'reached installation attempt',
    );
    expect(drained(query)).toBe(false);
  });

  it.each(['digest', 'pending', 'maintenance', 'approval', 'binding'] as const)(
    'keeps the drain guard for an unapproved schema-228 %s',
    async (change) => {
      const { query, request, approval } = scenario({
        baseVersion: '1.5.4',
        targetVersion: '1.5.5',
        digest:
          change === 'digest'
            ? '0'.repeat(64)
            : '89b946c81863bdf417c759a67c8cdcc2fa5e918d4bfd355433fa535943751eae',
        pending: change === 'pending' ? pending([['000018__unreviewed', '0'.repeat(64)]]) : [],
        head: 228,
        maxSchema: 228,
      });
      const scoped = {
        ...approval,
        ...(change === 'approval' ? { retainPinnedWork: undefined } : {}),
        ...(change === 'maintenance'
          ? { maintenance: { migrationIds: [], replaceFunctions: [] } }
          : {}),
      };
      const input =
        change === 'binding' ? { ...request, installationId: TENANT, requirements: [] } : request;
      await expect(planModule({}, input, [scoped])).rejects.toThrow();
      if (change !== 'binding') expect(drained(query)).toBe(true);
    },
  );

  it.each(['exact', 'different-digest', 'pending-migrations'] as const)(
    'requires the exact schema-229 metadata update (%s)',
    async (change) => {
      const { query, request, approval } = scenario({
        baseVersion: '1.5.5',
        targetVersion: '1.5.6',
        digest:
          change === 'different-digest'
            ? '0'.repeat(64)
            : '54dc480ad6cb0edaa4f755c74c5cbd830719dc586823ee4740c09445868c4b94',
        pending:
          change === 'pending-migrations' ? pending([['000018__unexpected', '0'.repeat(64)]]) : [],
        head: 229,
        maxSchema: 229,
      });
      if (change === 'exact') {
        await expect(planModule({}, request, [approval])).resolves.toMatchObject({
          moduleVersion: '1.5.6',
          pendingMigrations: [],
          status: 'ready',
        });
        await expect(applyModule({}, request, [approval])).rejects.toThrow(
          'reached installation attempt',
        );
        expect(drained(query)).toBe(false);
      } else {
        await expect(planModule({}, request, [approval])).rejects.toThrow();
        expect(drained(query)).toBe(true);
      }
    },
  );

  it('permits exact package-only 1.4.1 platform bound update with no migrations', async () => {
    const { query, request, approval } = scenario({
      baseVersion: '1.4.0',
      targetVersion: '1.4.1',
      digest: PLATFORM_DIGEST,
      applied: [...PREVIOUS, ...pending(NEW_PENDING), ...pending(HANDOFF_PENDING)],
      pending: [],
      head: 205,
      maxSchema: 205,
    });
    await expect(planModule({}, request, [approval])).resolves.toMatchObject({
      baseVersion: '1.4.0',
      moduleVersion: '1.4.1',
      pendingMigrations: [],
      status: 'ready',
    });
    await expect(applyModule({}, request, [approval])).rejects.toThrow(
      'reached installation attempt',
    );
    expect(drained(query)).toBe(false);
  });

  it('rejects any changed 1.4.1 artifact under retained work', async () => {
    const { query, request, approval } = scenario({
      baseVersion: '1.4.0',
      targetVersion: '1.4.1',
      digest: '0'.repeat(64),
      applied: [...PREVIOUS, ...pending(NEW_PENDING), ...pending(HANDOFF_PENDING)],
      pending: [],
      head: 205,
      maxSchema: 205,
    });
    await expect(planModule({}, request, [approval])).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    expect(drained(query)).toBe(true);
  });

  it('permits only the exact 1.3.0 to 1.4.0 namespace handoff', async () => {
    const { query, request, approval } = scenario({
      baseVersion: '1.3.0',
      targetVersion: '1.4.0',
      digest: HANDOFF_DIGEST,
      applied: [...PREVIOUS, ...pending(NEW_PENDING)],
      pending: pending(HANDOFF_PENDING),
    });
    await expect(planModule({}, request, [approval])).resolves.toMatchObject({
      baseVersion: '1.3.0',
      moduleVersion: '1.4.0',
      status: 'ready',
    });
    await expect(applyModule({}, request, [approval])).rejects.toThrow(
      'reached installation attempt',
    );
    expect(drained(query)).toBe(false);
  });

  it.each(['digest', 'migration', 'maintenance'] as const)(
    'requires exact 1.4.0 %s under retained work',
    async (change) => {
      const { query, request, approval } = scenario({
        baseVersion: '1.3.0',
        targetVersion: '1.4.0',
        digest: change === 'digest' ? '0'.repeat(64) : HANDOFF_DIGEST,
        applied: [...PREVIOUS, ...pending(NEW_PENDING)],
        pending: pending(
          change === 'migration' ? [[HANDOFF_PENDING[0][0], '0'.repeat(64)]] : HANDOFF_PENDING,
        ),
      });
      const scoped =
        change === 'maintenance'
          ? {
              ...approval,
              maintenance: { ...handoffMaintenance, replaceFunctions: ['other_private'] },
            }
          : approval;
      await expect(planModule({}, request, [scoped])).rejects.toMatchObject({
        detail: 'module dependency drain required',
      });
      await expect(applyModule({}, request, [scoped])).rejects.toMatchObject({
        detail: 'module dependency drain required',
      });
      expect(drained(query)).toBe(true);
    },
  );

  it('plans and reaches the package-only 1.1.0 to 1.3.0 install attempt with exact approval', async () => {
    const { query, request, approval } = scenario();
    await expect(planModule({}, request, [approval])).resolves.toMatchObject({
      baseVersion: '1.1.0',
      moduleVersion: '1.3.0',
      status: 'ready',
    });
    await expect(applyModule({}, request, [approval])).rejects.toThrow(
      'reached installation attempt',
    );
    expect(drained(query)).toBe(false);
  });

  it.each(['digest', 'migration'] as const)(
    'rejects changed %s under retained work',
    async (change) => {
      const { query, request, approval } =
        change === 'digest'
          ? scenario({ digest: '0'.repeat(64) })
          : scenario({ pending: pending([NEW_PENDING[0], [NEW_PENDING[1][0], '0'.repeat(64)]]) });
      await expect(planModule({}, request, [approval])).rejects.toMatchObject({
        detail: 'module dependency drain required',
      });
      await expect(applyModule({}, request, [approval])).rejects.toMatchObject({
        detail: 'module dependency drain required',
      });
      expect(drained(query)).toBe(true);
    },
  );

  it.each([
    undefined,
    {
      migrationIds: [
        '000011__invoice_transaction_reservations',
        '000012__invoice_existing_voucher_attachment',
      ],
      replaceFunctions: ['invoice_assert_material_dominance_private'],
    },
    {
      migrationIds: ['000012__invoice_existing_voucher_attachment'],
      replaceFunctions: ['invoice_assert_material_dominance_private', 'other_private'],
    },
  ])('rejects absent or broadened maintenance scope: %j', async (maintenance) => {
    const { query, request, approval } = scenario();
    const widened = { ...approval, maintenance };
    await expect(planModule({}, request, [widened])).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    await expect(applyModule({}, request, [widened])).rejects.toMatchObject({
      detail: 'module dependency drain required',
    });
    expect(drained(query)).toBe(true);
  });

  it('preserves the prior exact 1.0.0 to 1.1.0 exception without maintenance', async () => {
    const { query, request, approval } = scenario({
      baseVersion: '1.0.0',
      targetVersion: '1.1.0',
      digest: OLD_DIGEST,
      applied: PREVIOUS.slice(0, 7),
      pending: pending(OLD_PENDING),
    });
    await expect(planModule({}, request, [approval])).resolves.toMatchObject({
      baseVersion: '1.0.0',
      moduleVersion: '1.1.0',
    });
    await expect(applyModule({}, request, [approval])).rejects.toThrow(
      'reached installation attempt',
    );
    expect(drained(query)).toBe(false);
  });
});
