import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import type { RequestIdentity } from '../../packages/contracts/src/index.ts';
import { createReplayBundles, type ReplayBundle } from './module-replay-fixture.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { runReplayBarrier, type ReplayBarrierProof } from './module-replay-barrier.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const key = `d03-create-${suffix}`;
const originalInput = { label: 'original' };
let stack: QueryWaitStack;
let pool: pg.Pool;
let bundles: [ReplayBundle, ReplayBundle];
let original: { status: number; body: Record<string, unknown> };
let receipt: Record<string, unknown>;
let pinGuard: string;
let route: string;
const barrierProofs: { scenario: string; proof: ReplayBarrierProof }[] = [];

function envelope(bundle: ReplayBundle, input = originalInput): Record<string, unknown> {
  const entry = bundle.manifest.exports.find((exported) => exported.key === 'records.create')!;
  return {
    moduleKey: bundle.manifest.moduleKey,
    moduleVersion: bundle.manifest.version,
    artifactSha256: bundle.digest,
    exportKey: entry.key,
    exportVersion: entry.version,
    contractId: entry.contractId,
    kind: 'command',
    input,
  };
}

async function material(
  input: Record<string, unknown>,
  requestKey: string | null = key,
): Promise<unknown> {
  const identity: RequestIdentity = {
    scope: 'tenant',
    tenantId: stack.ids['tenantA']!,
    principalId: stack.ids['ada']!,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  };
  return createApiRequestUnitOfWork(pool).run(identity, (scope) =>
    scope.queries.execute({
      name: 'module.material',
      input: { ...input, ...(requestKey === null ? {} : { idempotencyKey: requestKey }) },
    }),
  );
}

function invoke(mode: 'command' | 'material', input: Record<string, unknown>): Promise<unknown> {
  return mode === 'material'
    ? material(input)
    : stack.tenantCommand(stack.ids['ada']!, stack.ids['tenantA']!, 'module.command', {
        ...input,
        idempotencyKey: key,
      });
}

function implicit(input = originalInput): Record<string, unknown> {
  return {
    moduleKey: bundles[0].manifest.moduleKey,
    exportKey: 'records.create',
    kind: 'command',
    input,
  };
}

function lockText(): string {
  return (
    String(stack.ids['tenantA']) +
    String(stack.ids['ada']) +
    bundles[0].manifest.moduleKey +
    'records.create' +
    key
  );
}

async function rows(): Promise<Record<string, unknown>[]> {
  return (
    await stack.ownerQuery(
      'SELECT * FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$2 ORDER BY created_at',
      [stack.ids['tenantA'], bundles[0].manifest.moduleKey],
    )
  ).rows as Record<string, unknown>[];
}

async function expectOriginalPreserved(): Promise<void> {
  expect(await rows()).toEqual([receipt]);
  const effects = await stack.get(route, stack.ada(`${key}-read-effects`));
  expect(effects).toEqual({
    status: 200,
    body: { items: [original.body], hasMore: false, nextAfter: null },
  });
}

describe('tenant command exact-contract replay over package HTTP and PostgreSQL', () => {
  beforeAll(async () => {
    const port = await freeResourcePort();
    let adminPort = await freeResourcePort();
    while (adminPort === port) adminPort = await freeResourcePort();
    stack = await startQueryWaitStack({ project: `d03-replay-${suffix}`, port, adminPort });
    pool = new pg.Pool(stack.apiConnection);
    bundles = await createReplayBundles(suffix);
    route = `/v1/data/${bundles[0].manifest.resources[0]!.key}`;
    const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
    await initializeApplication(config, {
      applicationKey: `test.d03-${suffix}`,
      mode: 'attach',
      tenantId: stack.ids['tenantA']!,
      operatorPrincipalId: stack.ids['ada']!,
    });
    await applyModule(
      config,
      {
        tenantId: stack.ids['tenantA']!,
        bundlePath: bundles[0].directory,
        approvedArtifactSha256: bundles[0].digest,
      },
      [{ moduleKey: bundles[0].manifest.moduleKey, artifactSha256: bundles[0].digest }],
    );
    const functionSource = String(
      (
        await stack.ownerQuery(
          "SELECT pg_get_functiondef('core.module_dispatch(jsonb,text,bytea,boolean)'::regprocedure) AS body",
        )
      ).rows[0]['body'],
    );
    pinGuard = functionSource
      .split('\n')
      .find((line) => line.includes('IF replay.module_version IS DISTINCT'))!;
    expect(pinGuard).toContain("core.fail_closed('version_conflict','module replay contract')");
    original = await stack.post(route, originalInput, stack.ada(key));
    expect(original.status, JSON.stringify(original.body)).toBe(201);
    receipt = (await rows())[0]!;
  }, 180000);
  afterAll(async () => {
    try {
      const evidenceDirectory = process.env['AGENTDB_D03_EVIDENCE_DIR'];
      if (evidenceDirectory && stack && bundles) {
        const metadata = await stack.ownerQuery(
          "SELECT proowner::regrole::text AS owner,prosecdef,proconfig,proacl::text FROM pg_proc WHERE oid='core.module_dispatch(jsonb,text,bytea,boolean)'::regprocedure",
        );
        await writeFile(
          join(evidenceDirectory, `fixture-${suffix}.json`),
          JSON.stringify(
            {
              project: `d03-replay-${suffix}`,
              sourceHead: '65a1948e0bbe613a527b7287dcc2e41e049fa091',
              candidateSource: 'Uncommitted D03; exact raw source freeze is recorded separately.',
              databasePort: stack.apiConnection.port,
              apiOrigin: stack.apiBaseUrl(),
              immutableBundles: bundles.map((bundle) => ({
                manifest: bundle.manifest,
                artifactSha256: bundle.digest,
              })),
              functionMetadata: metadata.rows,
              originalReceipt: receipt,
              finalReceipts: await rows(),
              barrierProofs,
              effects: await stack.get(route, stack.ada(`${key}-proof`)),
              isolatedPinProbe:
                'Supplemental transient local records evaluate the installed SQL guard; no immutable receipt/package rows are changed.',
            },
            null,
            2,
          ) + '\n',
        );
      }
    } finally {
      await pool?.end();
      await stack?.stop();
      for (const bundle of bundles ?? [])
        await rm(bundle.directory, { recursive: true, force: true });
    }
  }, 120000);

  it('returns the original business result and empty material envelope for exact replay', async () => {
    expect(await stack.post(route, originalInput, stack.ada(key))).toEqual(original);
    expect(await material(envelope(bundles[0]))).toEqual({ materials: [], maxBytes: 1048576 });
    expect(
      await stack.tenantCommand(stack.ids['ada']!, stack.ids['tenantA']!, 'module.command', {
        ...envelope(bundles[0]),
        idempotencyKey: key,
      }),
    ).toEqual(original.body);
    await expectOriginalPreserved();
  });

  it('rejects a changed body before current input validation or material loading', async () => {
    const changed = { label: 'changed', unexpected: true };
    const result = await stack.post(route, changed, stack.ada(key));
    expect(result.status).toBe(409);
    expect(result.body['code']).toBe('idempotency_conflict');
    await expect(material(envelope(bundles[0], changed))).rejects.toMatchObject({
      code: 'idempotency_conflict',
    });
    await expectOriginalPreserved();
  });

  it.each([
    ['module_version', '9.0.0'],
    ['artifact_sha256', '0'.repeat(64)],
    ['export_version', '9.0.0'],
    ['contract_id', 'records.create.v9'],
  ])(
    'rejects isolated %s mismatch through the installed SQL guard without receipt mutation',
    async (column, altered) => {
      // Only transient local records change; the exact installed guard runs in PostgreSQL.
      expect(String(receipt['invocation_id'])).toMatch(/^[0-9a-f-]{36}$/);
      const control = `DO $$ DECLARE replay core.module_command_invocations; m core.module_versions; e core.module_exports; digest text; BEGIN
        SELECT * INTO STRICT replay FROM core.module_command_invocations WHERE invocation_id='${String(receipt['invocation_id'])}'::uuid;
        m.version:=replay.module_version; digest:=replay.artifact_sha256; e.export_version:=replay.export_version; e.contract_id:=replay.contract_id;
        `;
      await stack.ownerQuery(`${control}${pinGuard} END $$;`);
      await expect(
        stack.ownerQuery(`${control}replay.${column}:='${altered}'; ${pinGuard} END $$;`),
      ).rejects.toThrow('version_conflict');
      await expectOriginalPreserved();
    },
  );

  it('denies revoked capability and foreign tenant before receipt detection', async () => {
    const capability = `abi.access-${suffix}`;
    await stack.ownerQuery(
      'UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability=$3',
      [stack.ids['tenantA'], stack.ids['ada'], capability],
    );
    try {
      const denied = await stack.post(route, { label: 'changed' }, stack.ada(key));
      expect(denied.status).toBe(404);
      expect(denied.body['code']).toBe('not_found');
      await expect(material(envelope(bundles[0]))).rejects.toMatchObject({ code: 'not_found' });
    } finally {
      await stack.ownerQuery(
        'UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability=$3',
        [stack.ids['tenantA'], stack.ids['ada'], capability],
      );
    }
    const foreign = await stack.post(route, originalInput, stack.bev(key));
    expect(foreign.status).toBe(404);
    expect(foreign.body['code']).toBe('not_found');
    await expectOriginalPreserved();
  });

  it('requires a key and current explicit pins for material preflight without changing state', async () => {
    const noKeyHeaders = stack.ada(key);
    delete noKeyHeaders['idempotency-key'];
    const noKeyCommand = await stack.post(route, originalInput, noKeyHeaders);
    expect(noKeyCommand.status).toBe(400);
    expect(noKeyCommand.body['code']).toBe('validation_failed');
    expect(await material(envelope(bundles[0]), `${key}-fresh-preflight`)).toEqual({
      materials: [],
      maxBytes: 1048576,
    });
    await expect(material(envelope(bundles[0]), null)).rejects.toMatchObject({
      code: 'validation_failed',
    });
    for (const [field, value] of [
      ['moduleVersion', '9.0.0'],
      ['artifactSha256', '0'.repeat(64)],
      ['exportVersion', '9.0.0'],
      ['contractId', 'records.create.v9'],
    ]) {
      for (const mode of ['command', 'material'] as const)
        await expect(
          invoke(mode, { ...envelope(bundles[0]), [field!]: value }),
        ).rejects.toMatchObject({ code: 'version_conflict' });
    }
    await expect(
      material({
        ...envelope(bundles[0]),
        attemptId: randomUUID(),
        executionId: randomUUID(),
        generation: 1,
        attemptToken: 'invalid',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
    await expectOriginalPreserved();
  });

  it.each(['capability', 'tenant', 'principal', 'membership'] as const)(
    'revalidates %s after command and material lock waits',
    async (authority) => {
      const changes = {
        capability: {
          table: 'capability_grants',
          column: 'revoked_at',
          revoked: 'clock_timestamp()',
          restored: 'NULL',
          where: 'tenant_id=$1 AND principal_id=$2 AND capability=$3',
          args: [stack.ids['tenantA'], stack.ids['ada'], `abi.access-${suffix}`],
          code: 'not_found',
        },
        tenant: {
          table: 'tenants',
          column: 'lifecycle',
          revoked: "'suspended'",
          restored: "'active'",
          where: 'tenant_id=$1',
          args: [stack.ids['tenantA']],
          code: 'permission_denied',
        },
        principal: {
          table: 'principals',
          column: 'status',
          revoked: "'revoked'",
          restored: "'active'",
          where: 'principal_id=$1',
          args: [stack.ids['ada']],
          code: 'authentication_required',
        },
        membership: {
          table: 'memberships',
          column: 'revoked_at',
          revoked: 'clock_timestamp()',
          restored: 'NULL',
          where: 'tenant_id=$1 AND principal_id=$2',
          args: [stack.ids['tenantA'], stack.ids['ada']],
          code: 'permission_denied',
        },
      }[authority];
      try {
        const proof = await runReplayBarrier({
          stack,
          lockText: lockText(),
          calls: ['command', 'material'].map(
            (mode) => () => invoke(mode as 'command' | 'material', envelope(bundles[0])),
          ),
          change: async () => {
            await stack.ownerQuery(
              `UPDATE core.${changes.table} SET ${changes.column}=${changes.revoked} WHERE ${changes.where}`,
              changes.args,
            );
          },
        });
        barrierProofs.push({ scenario: authority, proof });
        expect(proof.outcomes).toEqual([{ errorCode: changes.code }, { errorCode: changes.code }]);
      } finally {
        await stack.ownerQuery(
          `UPDATE core.${changes.table} SET ${changes.column}=${changes.restored} WHERE ${changes.where}`,
          changes.args,
        );
      }
      await expectOriginalPreserved();
    },
  );

  it('conflicts after an immutable v2 upgrade before rejecting the historical body under v2', async () => {
    const second = bundles[1];
    const pendingInputs = [implicit(), envelope(bundles[0]), implicit({ label: 'changed' })];
    const proof = await runReplayBarrier({
      stack,
      lockText: lockText(),
      calls: pendingInputs.flatMap((input) =>
        (['command', 'material'] as const).map((mode) => () => invoke(mode, input)),
      ),
      change: async () => {
        await applyModule(
          { ...stack.apiConnection, user: 'agentdb_migrator' },
          {
            tenantId: stack.ids['tenantA']!,
            bundlePath: second.directory,
            approvedArtifactSha256: second.digest,
            expectedRevision: 1,
          },
          [{ moduleKey: second.manifest.moduleKey, artifactSha256: second.digest }],
        );
      },
    });
    barrierProofs.push({ scenario: 'immutable-v2-upgrade', proof });
    expect(proof.outcomes).toEqual([
      { errorCode: 'version_conflict' },
      { errorCode: 'version_conflict' },
      { errorCode: 'version_conflict' },
      { errorCode: 'version_conflict' },
      { errorCode: 'idempotency_conflict' },
      { errorCode: 'idempotency_conflict' },
    ]);
    const response = await stack.post(route, originalInput, stack.ada(key));
    expect(response.status).toBe(409);
    expect(response.body['code']).toBe('version_conflict');
    await expect(material(envelope(second))).rejects.toMatchObject({ code: 'version_conflict' });
    await expect(
      stack.tenantCommand(stack.ids['ada']!, stack.ids['tenantA']!, 'module.command', {
        ...envelope(second),
        idempotencyKey: key,
      }),
    ).rejects.toMatchObject({ code: 'version_conflict' });
    const freshInvalid = await stack.post(route, originalInput, stack.ada(`${key}-fresh-invalid`));
    expect(freshInvalid.status).toBe(400);
    expect(freshInvalid.body['code']).toBe('validation_failed');
    const changed = await stack.post(route, { label: 'changed' }, stack.ada(key));
    expect(changed.body['code']).toBe('idempotency_conflict');
    await expectOriginalPreserved();
    const created = await stack.post(
      route,
      { label: 'current', revisionToken: 'v2' },
      stack.ada(`${key}-current`),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body['state']).toBe('done');
    expect(
      await stack.post(
        route,
        { label: 'current', revisionToken: 'v2' },
        stack.ada(`${key}-current`),
      ),
    ).toEqual(created);
    expect(await rows()).toHaveLength(2);
    expect((await rows())[0]).toEqual(receipt);
    const effects = await stack.get(route, stack.ada(`${key}-current-effects`));
    expect(effects.status).toBe(200);
    expect(effects.body).toEqual({
      items: [created.body, original.body],
      hasMore: false,
      nextAfter: null,
    });
  });
});
