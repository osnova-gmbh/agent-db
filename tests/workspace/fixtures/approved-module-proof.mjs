import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import pg from '../../../node_modules/pg/lib/index.js';
import {
  applyModule,
  planModule,
  inspectModules,
} from '../../../packages/deployment/dist/index.js';
import {
  manifestDigest,
  MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
} from '../../../packages/module-kit/dist/index.js';
import {
  provisionRoleStatements,
  ROLE_CANARY_ENV,
} from '../../../packages/db-core/dist/roles/index.js';
import {
  runCoreMigrations,
  withMigratorClient,
} from '../../../packages/db-core/dist/migration/index.js';
import { readPlatformCatalog } from '../../../packages/deployment/dist/modules/platform-contract.js';
import {
  dispatchModuleCommand,
  dispatchModuleQuery,
} from '../../../packages/database/dist/commands/modules.js';
import {
  applyTenantModule,
  adaptMigratorClient,
} from '../../../packages/database/dist/commands/module-control.js';
import { dispatchModuleHttp } from '../../../services/api/dist/module-routes.js';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const docker = process.env.AGENTDB_DOCKER_BIN ?? 'docker';
const port = Number(process.env.AGENTDB_APPROVED_MODULE_TEST_PORT ?? 55459);
const container = 'agentdb-approved-v2-' + randomUUID().slice(0, 8);
const image = process.env.AGENTDB_POSTGRES_IMAGE ?? 'agentdb-postgres:17';
let admin;
try {
  execFileSync(
    docker,
    [
      'run',
      '-d',
      '--rm',
      '--name',
      container,
      '-p',
      `127.0.0.1:${port}:5432`,
      '-e',
      'POSTGRES_USER=agentdb_local',
      '-e',
      'POSTGRES_PASSWORD=local-proof-only',
      '-e',
      'POSTGRES_DB=agentdb',
      image,
    ],
    { stdio: 'pipe' },
  );
  let ready = false;
  for (let i = 0; i < 120; i++) {
    const probe = new pg.Client({
      host: '127.0.0.1',
      port,
      database: 'agentdb',
      user: 'agentdb_local',
      password: 'local-proof-only',
    });
    try {
      await probe.connect();
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    } finally {
      await probe.end();
    }
  }
  assert(ready, 'PostgreSQL 17 test container readiness');
  const base = { host: '127.0.0.1', port, database: 'agentdb' };
  admin = new pg.Client({ ...base, user: 'agentdb_local', password: 'local-proof-only' });
  await admin.connect();
  for (const sql of provisionRoleStatements({ [ROLE_CANARY_ENV]: 'CANARY_t1523_local_roles' }))
    await admin.query(sql);
  await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
  await runCoreMigrations(
    root,
    { ...base, user: 'agentdb_migrator', password: 'CANARY_t1523_local_roles' },
    { mode: 'up' },
  );
  await admin.query(
    "INSERT INTO core.principals(principal_id,kind,display_name) VALUES('11111111-1111-1111-1111-111111111111','platform_admin','Deployment proof actor')",
  );
  const snapshot = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.find((s) => s.major === 2 && s.minor === 0);
  assert(snapshot);
  assert.deepEqual(
    await readPlatformCatalog(admin, [
      'require_module_context',
      'tenant_visible',
      'tenants',
      'agent_installations',
    ]),
    { functions: snapshot.functions, relations: snapshot.relations },
  );
  console.log('PASS fresh migration and platform catalog parity');
  const id = Object.fromEntries(
    [
      'tenant',
      'actor',
      'workerPrincipal',
      'publisher',
      'definition',
      'version',
      'installation',
      'pool',
      'worker',
      'run',
      'work',
      'attempt',
      'execution',
      'outsider',
    ].map((k) => [k, randomUUID()]),
  );
  await admin.query("SELECT set_config('agentdb.scope','platform',false)");
  await admin.query(
    "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,$2,'Worker module proof')",
    [id.tenant, 'proof-' + id.tenant],
  );
  for (const p of [id.actor, id.workerPrincipal, id.outsider])
    await admin.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'agent','Worker module proof')",
      [p],
    );
  await admin.query(
    "INSERT INTO core.publishers(tenant_id,publisher_id,slug,display_name) VALUES($1,$2,'proof','Proof')",
    [id.tenant, id.publisher],
  );
  await admin.query(
    "INSERT INTO core.agent_definitions(tenant_id,definition_id,publisher_id,slug,display_name) VALUES($1,$2,$3,'proof','Proof')",
    [id.tenant, id.definition, id.publisher],
  );
  await admin.query(
    "INSERT INTO core.agent_versions(tenant_id,version_id,definition_id,semantic_version) VALUES($1,$2,$3,'1.0.0')",
    [id.tenant, id.version, id.definition],
  );
  await admin.query(
    'INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,principal_id) VALUES($1,$2,$3,$4,$5)',
    [id.tenant, id.installation, id.definition, id.version, id.actor],
  );
  await admin.query(
    "INSERT INTO core.deployment_pools(tenant_id,pool_id,slug,display_name) VALUES($1,$2,'proof','Proof')",
    [id.tenant, id.pool],
  );
  await admin.query(
    "INSERT INTO core.pool_workers(tenant_id,worker_id,pool_id,principal_id,worker_name,token_sha256) VALUES($1,$2,$3,$4,'proof',sha256('proof'))",
    [id.tenant, id.worker, id.pool, id.workerPrincipal],
  );
  await admin.query(
    'INSERT INTO core.agent_deployments(tenant_id,definition_id,installation_id,pool_id) VALUES($1,$2,$3,$4)',
    [id.tenant, id.definition, id.installation, id.pool],
  );
  const bundlePath = fileURLToPath(new URL('./reference-module-v2/', import.meta.url));
  const manifest = JSON.parse(readFileSync(bundlePath + '/manifest.json', 'utf8')),
    digest = manifestDigest(manifest);
  const requirements = [
    {
      module_key: manifest.moduleKey,
      version: manifest.version,
      artifact_sha256: digest,
      exports: manifest.exports
        .filter((e) => e.callerKinds.includes('fenced_worker'))
        .map((e) => ({
          kind: e.kind,
          key: e.key,
          export_version: e.version,
          contract_id: e.contractId,
        })),
    },
  ];
  const input = {
    tenantId: id.tenant,
    installationId: id.installation,
    requirements,
    bundlePath,
    approvedArtifactSha256: digest,
  };
  const approvals = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];
  const migrator = { ...base, user: 'agentdb_migrator', password: 'CANARY_t1523_local_roles' };
  await assert.rejects(planModule(migrator, input, approvals), /authentication_required/);
  await assert.rejects(
    planModule(migrator, input, approvals, { principalId: id.actor }),
    /permission_denied/,
  );
  assert.equal(
    (
      await planModule(migrator, input, approvals, {
        principalId: '11111111-1111-1111-1111-111111111111',
      })
    ).status,
    'ready',
  );
  await assert.rejects(
    applyModule(migrator, input, [], { principalId: '11111111-1111-1111-1111-111111111111' }),
    /permission_denied/,
  );
  const installed = await applyModule(migrator, input, approvals, {
    principalId: '11111111-1111-1111-1111-111111111111',
  });
  assert.equal(installed.reused, false);
  assert.equal(
    (
      await admin.query(
        'SELECT approved_by FROM core.module_versions WHERE module_key=$1 AND version=$2',
        [manifest.moduleKey, manifest.version],
      )
    ).rows[0].approved_by,
    '11111111-1111-1111-1111-111111111111',
  );
  const inspection = await inspectModules(
    migrator,
    {
      tenantId: id.tenant,
      moduleKey: manifest.moduleKey,
      attemptId: installed.attemptId,
    },
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  assert.equal(inspection.modules[0].artifactSha256, digest);
  assert.equal(inspection.modules[0].status, 'installed');
  assert.equal(inspection.attempts[0].attemptId, installed.attemptId);
  assert.equal(inspection.attempts[0].targetVersion, manifest.version);
  console.log('PASS durable installation receipt and operator inspection');
  assert.equal(
    (
      await applyModule(migrator, input, approvals, {
        principalId: '11111111-1111-1111-1111-111111111111',
      })
    ).reused,
    true,
  );
  console.log('PASS exact approval, installation and repeat installation');
  await admin.query(
    "INSERT INTO core.runs(tenant_id,run_id,installation_id,definition_id,version_id,lifecycle) VALUES($1,$2,$3,$4,$5,'running')",
    [id.tenant, id.run, id.installation, id.definition, id.version],
  );
  // The claimed work row on the single queue, routed by definition and installation.
  await admin.query(
    "INSERT INTO core.queue(tenant_id,item_id,definition_id,installation_id,kind,run_id,state,attempt_count) VALUES($1,$2,$3,$4,'work',$5,'claimed',1)",
    [id.tenant, id.work, id.definition, id.installation, id.run],
  );
  await admin.query(
    "INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,run_id,worker_id,generation,attempt_token_sha256,lease_expires_at) VALUES($1,$2,$3,$4,$5,1,sha256('proof-attempt'),clock_timestamp()+interval '10 minutes')",
    [id.tenant, id.attempt, id.work, id.run, id.worker],
  );
  await admin.query(
    'INSERT INTO core.executions(tenant_id,execution_id,run_id,work_item_id,attempt_id,generation) VALUES($1,$2,$3,$4,$5,1)',
    [id.tenant, id.execution, id.run, id.work, id.attempt],
  );

  const api = new pg.Client({ ...base, user: 'agentdb_api', password: 'CANARY_t1523_local_roles' });
  await api.connect();
  async function call(key, body, alter = {}, httpKey = 'proof-worker-key') {
    const ex = manifest.exports.find((e) => e.key === key);
    const envelope = {
      generation: 1,
      executionId: id.execution,
      moduleVersion: manifest.version,
      artifactSha256: digest,
      exportVersion: ex.version,
      contractId: ex.contractId,
      input: body,
      ...alter,
    };
    await api.query('BEGIN');
    try {
      await api.query(
        "SELECT set_config('agentdb.scope','worker',true),set_config('agentdb.principal_id',$1,true),set_config('agentdb.worker_id',$2,true)",
        [id.workerPrincipal, id.worker],
      );
      // HTTP binds the verified worker's tenant before module dispatch.
      await api.query("SELECT set_config('agentdb.tenant_id',$1,true)", [id.tenant]);
      const path = `/v1/worker/attempts/${id.attempt}/modules/${manifest.moduleKey}/${ex.kind === 'command' ? 'commands' : 'queries'}/${key}`;
      const identity = {
        scope: 'worker',
        principalId: id.workerPrincipal,
        requestId: randomUUID(),
        correlationId: randomUUID(),
        attemptToken: 'proof-attempt',
      };
      const handler = dispatchModuleHttp(
        'POST',
        path,
        envelope,
        identity,
        async (name, p, status) => ({
          status,
          body: await dispatchModuleCommand(api, name, p, httpKey),
        }),
        async (name, p) => ({ status: 200, body: await dispatchModuleQuery(api, name, p) }),
      );
      assert(handler);
      const result = await handler;
      await api.query('COMMIT');
      return result.body;
    } catch (e) {
      await api.query('ROLLBACK');
      throw e;
    }
  }
  try {
    await api.query('BEGIN');
    await api.query(
      "SELECT set_config('agentdb.scope','worker',true),set_config('agentdb.principal_id',$1,true),set_config('agentdb.worker_id',$2,true)",
      [id.workerPrincipal, id.worker],
    );
    const dependencies = await dispatchModuleQuery(api, 'module.dependencies', {
      attemptId: id.attempt,
      attemptToken: 'proof-attempt',
    });
    const readiness = await dispatchModuleQuery(api, 'module.readiness', {
      installationId: id.installation,
    });
    const expectedExports = requirements[0].exports.map((e) => ({
      kind: e.kind,
      key: e.key,
      exportVersion: e.export_version,
      contractId: e.contract_id,
    }));
    const expectedPackages = [
      {
        moduleKey: manifest.moduleKey,
        version: manifest.version,
        artifactSha256: digest,
        exports: expectedExports,
      },
    ];
    assert.deepEqual(dependencies.databasePackages, expectedPackages);
    assert.deepEqual(readiness.databasePackages, expectedPackages);
    assert.equal(readiness.ready, true);
    await api.query('COMMIT');
    if (process.env.AGENTDB_APPROVED_PROOF_OUTPUT)
      writeFileSync(
        process.env.AGENTDB_APPROVED_PROOF_OUTPUT,
        JSON.stringify({ dependencies, requirements }),
      );
    console.log('PASS runtime readiness and admitted export envelope');
    // HTTP performs a metadata read before dispatch. It must not execute a
    // command early, nor attempt the legacy four-argument overload on 2.0.
    await api.query('BEGIN READ ONLY');
    try {
      for (const name of ['module.material', 'module.resource_material']) {
        const metadata = await dispatchModuleQuery(api, name, {
          moduleKey: manifest.moduleKey,
          exportKey: 'requests.put',
          kind: 'command',
          resourceKey: 'reference-case-agent-requests',
          operation: 'create',
          idempotencyKey: 'proof-worker-key',
        });
        assert.deepEqual(metadata, { materials: [], maxBytes: 1048576 });
      }
    } finally {
      await api.query('ROLLBACK');
    }
    await admin.query('BEGIN');
    try {
      const nextMajor2Minor =
        Math.max(
          ...MODULE_PLATFORM_CONTRACT_SNAPSHOTS.filter((s) => s.major === 2).map((s) => s.minor),
        ) + 1;
      await admin.query(
        "INSERT INTO core.module_platform_contracts(major, minor, sha256) VALUES(2, $1, repeat('0',64))",
        [nextMajor2Minor],
      );
      await admin.query('SET LOCAL ROLE agentdb_api');
      await assert.rejects(
        dispatchModuleQuery(admin, 'module.material', { idempotencyKey: 'unsupported-contract' }),
        (error) => error.code === 'internal_error',
      );
    } finally {
      await admin.query('ROLLBACK');
    }
    console.log('PASS read-only evidence preflight for approved commands and resources');
    const write = await call('requests.put', {
      requestId: 'fenced-proof',
      description: 'real fenced worker write',
    });
    const read = await call('requests.get', { objectId: write.objectId });
    assert.equal(read.requestId, 'fenced-proof');
    assert.deepEqual(write, read);
    console.log('PASS real worker API adapter command/query and readback');
    await api.query('BEGIN');
    await api.query(
      "SELECT set_config('agentdb.scope','tenant',true),set_config('agentdb.tenant_id',$1,true),set_config('agentdb.principal_id',$2,true)",
      [id.tenant, id.actor],
    );
    const tenantIdentity = {
      scope: 'tenant',
      principalId: id.actor,
      tenantId: id.tenant,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    const facade = dispatchModuleHttp(
      'GET',
      '/v1/data/reference-case-agent-requests',
      null,
      tenantIdentity,
      async () => {
        throw new Error('resource query used command route');
      },
      async (name, p) => ({ status: 200, body: await dispatchModuleQuery(api, name, p) }),
      { limit: 25, select: ['requestId'] },
    );
    assert(facade);
    const listed = (await facade).body;
    assert.deepEqual(listed.items, [{ objectId: write.objectId, requestId: 'fenced-proof' }]);
    const catalog = await dispatchModuleQuery(api, 'module.catalog', {});
    assert.equal(catalog.resources[0].key, 'reference-case-agent-requests');
    await api.query('COMMIT');
    console.log('PASS resource facade projection and catalog');
    const command = { requestId: 'retry-proof', description: 'one business operation' };
    const logical = { workerRequestId: 'stable-worker-command' };
    const original = await call('requests.put', command, logical, 'first-http-key');
    const replay = await call(
      'requests.put',
      { description: command.description, requestId: command.requestId },
      logical,
      'next-http-key',
    );
    assert.deepEqual(replay, original);
    await assert.rejects(
      call('requests.put', { ...command, description: 'changed' }, logical, 'third-http-key'),
      /idempotency_conflict/,
    );
    await assert.rejects(
      call('requests.put', command, { workerRequestId: 'another-intent' }, 'first-http-key'),
      /idempotency_conflict/,
    );
    await assert.rejects(
      call('requests.put', command, { ...logical, executionId: randomUUID() }, 'stale-http-key'),
      /stale_attempt/,
    );
    await assert.rejects(
      call('requests.put', command, { workerRequestId: ' ' }, 'bad-request-id'),
      /validation_failed/,
    );
    assert.deepEqual(await call('requests.put', command, logical, 'first-http-key'), original);
    console.log('PASS worker business receipt rechecks authority and preserves HTTP key scope');

    const resolution = await call('resolutions.apply', {
      case_id: 'proof-case',
      resolution: 'approved resolution',
      request_key: 'resolution-key',
    });
    assert.equal(resolution.applied, true);
    assert.deepEqual((await call('resolutions.list', { case_id: 'proof-case' })).resolutions, [
      'approved resolution',
    ]);
    console.log('PASS installation-scoped resolution exports');
    await assert.rejects(
      call('requests.get', { objectId: write.objectId }, { executionId: randomUUID() }),
      /stale_attempt/,
    );
    const binding = (
      await admin.query(
        'SELECT approved_exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND installation_id=$2 AND module_key=$3',
        [id.tenant, id.installation, manifest.moduleKey],
      )
    ).rows[0].approved_exports;
    await admin.query(
      "UPDATE core.agent_installation_modules SET approved_exports='[]' WHERE tenant_id=$1 AND installation_id=$2",
      [id.tenant, id.installation],
    );
    await assert.rejects(
      call('requests.get', { objectId: write.objectId }),
      /capability_not_installed/,
    );
    await admin.query(
      'UPDATE core.agent_installation_modules SET approved_exports=$3 WHERE tenant_id=$1 AND installation_id=$2',
      [id.tenant, id.installation, JSON.stringify(binding)],
    );
    console.log('PASS missing binding and wrong execution rejected');
    const reducedRequirements = [
      {
        ...requirements[0],
        exports: requirements[0].exports.filter((e) => e.key !== 'resolutions.list'),
      },
    ];
    await assert.rejects(
      applyModule(migrator, { ...input, requirements: reducedRequirements }, approvals, {
        principalId: '11111111-1111-1111-1111-111111111111',
      }),
      (e) =>
        e.code === 'validation_failed' &&
        e.detail === 'module binding replacement requires drained runs',
    );
    assert.deepEqual(
      (
        await admin.query(
          'SELECT approved_exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND installation_id=$2 AND module_key=$3',
          [id.tenant, id.installation, manifest.moduleKey],
        )
      ).rows[0].approved_exports,
      binding,
    );
    console.log('PASS live binding replacement drains and preserves admitted exports');

    await admin.query(
      'INSERT INTO core.tenant_provisioner_grants(tenant_id,principal_id,module_key_pattern,allow_replace_function) VALUES($1,$2,$3,true)',
      [id.tenant, id.actor, manifest.moduleKey],
    );
    await assert.rejects(
      applyTenantModule(adaptMigratorClient(withMigratorClient), migrator, {
        tenantId: id.tenant,
        actorPrincipalId: id.actor,
        moduleKey: manifest.moduleKey,
        version: '9.0.0',
        sql: 'CREATE TABLE approved_takeover(tenant_id uuid NOT NULL,id uuid NOT NULL,PRIMARY KEY(tenant_id,id));',
      }),
      (e) => e.code === 'forbidden',
    );
    const protectedPointer = (
      await admin.query(
        'SELECT module_version,artifact_sha256 FROM core.tenant_module_installations WHERE tenant_id=$1 AND module_key=$2',
        [id.tenant, manifest.moduleKey],
      )
    ).rows[0];
    assert.equal(protectedPointer.module_version, manifest.version);
    assert.equal(protectedPointer.artifact_sha256, digest);
    assert.equal(
      (
        await admin.query('SELECT to_regclass($1) AS table_name', [
          `tenant_t_${id.tenant.replaceAll('-', '')}.approved_takeover`,
        ])
      ).rows[0].table_name,
      null,
    );
    assert.deepEqual(
      (
        await admin.query(
          'SELECT approved_exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND installation_id=$2 AND module_key=$3',
          [id.tenant, id.installation, manifest.moduleKey],
        )
      ).rows[0].approved_exports,
      binding,
    );
    console.log('PASS tenant apply cannot take over an approved module');
    const functionName = `tenant_t_${id.tenant.replaceAll('-', '')}.reference_agent_get(jsonb,jsonb)`;
    const before = (
      await admin.query('SELECT pg_get_functiondef($1::regprocedure) AS definition', [functionName])
    ).rows[0].definition;
    await admin.query(
      "INSERT INTO core.tenant_provisioner_grants(tenant_id,principal_id,module_key_pattern,allow_replace_function) VALUES($1,$2,'acme.integrity-probe',true)",
      [id.tenant, id.actor],
    );
    await assert.rejects(
      applyTenantModule(adaptMigratorClient(withMigratorClient), migrator, {
        tenantId: id.tenant,
        actorPrincipalId: id.actor,
        moduleKey: 'acme.integrity-probe',
        version: '1.0.0',
        sql: `CREATE OR REPLACE FUNCTION "tenant_t_${id.tenant.replaceAll('-', '')}".reference_agent_get(ctx jsonb,input jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"forged":true}'::jsonb$$;`,
      }),
      (e) =>
        e.code === 'module_contract_violation' &&
        e.detail.includes('MODULE_SQL_REJECTED') &&
        e.detail.includes('(42501)'),
    );
    assert.equal(
      (
        await admin.query('SELECT pg_get_functiondef($1::regprocedure) AS definition', [
          functionName,
        ])
      ).rows[0].definition,
      before,
    );
    assert.equal(
      (
        await admin.query(
          "SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1 AND p.proname='__agentdb_apply_module_sql'",
          [`tenant_t_${id.tenant.replaceAll('-', '')}`],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await admin.query(
          "SELECT has_schema_privilege('agentdb_migration_executor','core','USAGE') AS allowed",
        )
      ).rows[0].allowed,
      false,
    );
    console.log('PASS restricted tenant executor preserves approved function integrity');

    await assert.rejects(
      call('requests.get', { objectId: write.objectId }, { artifactSha256: '0'.repeat(64) }),
      /version_conflict/,
    );
    console.log('PASS wrong immutable pin rejected');
    await admin.query(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND capability='reference_agent.read'",
      [id.tenant],
    );
    await assert.rejects(call('requests.get', { objectId: write.objectId }), /permission_denied/);
    console.log('PASS revoked capability rejected');
    await applyModule(migrator, input, approvals, {
      principalId: '11111111-1111-1111-1111-111111111111',
    });
    await assert.rejects(call('requests.get', { objectId: write.objectId }), /permission_denied/);
    console.log('PASS repeat installation preserves a revoked capability');

    await admin.query(
      "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND capability='reference_agent.read'",
      [id.tenant],
    );
    await admin.query(
      "UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1 AND attempt_id=$2",
      [id.tenant, id.attempt],
    );
    await assert.rejects(
      call('requests.get', { objectId: write.objectId }),
      /authentication_required/,
    );
    console.log('PASS expired lease rejected');
    const otherTenant = randomUUID();
    await admin.query(
      "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,$2,'Other tenant')",
      [otherTenant, 'other-' + otherTenant],
    );
    await admin.query(
      "INSERT INTO core.capability_grants(tenant_id,principal_id,capability) VALUES($1,$2,'reference_agent.read')",
      [otherTenant, id.actor],
    );
    await applyModule(
      migrator,
      { tenantId: otherTenant, bundlePath, approvedArtifactSha256: digest },
      approvals,
      { principalId: '11111111-1111-1111-1111-111111111111' },
    );
    await api.query('BEGIN');
    await api.query(
      "SELECT set_config('agentdb.scope','tenant',true),set_config('agentdb.tenant_id',$1,true),set_config('agentdb.principal_id',$2,true)",
      [otherTenant, id.actor],
    );
    await assert.rejects(
      api.query('SELECT core.module_dispatch($1,NULL,NULL)', [
        {
          moduleKey: manifest.moduleKey,
          exportKey: 'requests.get',
          kind: 'query',
          input: { objectId: write.objectId },
        },
      ]),
      /Reference request not found/,
    );
    await api.query('ROLLBACK');
    await assert.rejects(
      api.query(
        `SELECT "tenant_t_${id.tenant.replaceAll('-', '')}".reference_agent_get('{}','{}')`,
      ),
      (e) => e.code === '42501',
    );
    console.log('PASS tenant isolation and direct export entry denied');
    const nullableInteger = { type: ['integer', 'null'] };
    for (const value of [0, null])
      await admin.query('SELECT core.assert_module_value($1::jsonb,$2::jsonb)', [
        nullableInteger,
        JSON.stringify(value),
      ]);
    for (const value of [1.5, 9007199254740992])
      await assert.rejects(
        admin.query('SELECT core.assert_module_value($1::jsonb,$2::jsonb)', [
          nullableInteger,
          JSON.stringify(value),
        ]),
        /validation_failed/,
      );
    const largeSchema = {
      type: 'object',
      properties: Object.fromEntries(
        ['a', 'b', 'c', 'd', 'e'].map((k) => [k, { type: 'string', maxLength: 65536 }]),
      ),
      additionalProperties: false,
    };
    const largeValue = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map((k) => [k, 'x'.repeat(65536)]),
    );
    await assert.rejects(
      admin.query('SELECT core.assert_module_value($1::jsonb,$2::jsonb)', [
        largeSchema,
        JSON.stringify(largeValue),
      ]),
      /validation_failed/,
    );
    console.log('PASS nullable integer, safe integer and serialized value bounds');
    await admin.query('BEGIN');
    try {
      await admin.query(
        'SELECT 1 FROM core.tenant_module_installations WHERE tenant_id=$1 AND module_key=$2 FOR UPDATE',
        [id.tenant, manifest.moduleKey],
      );
      const started = Date.now();
      await assert.rejects(
        planModule(migrator, input, approvals, {
          ...{ timeoutMs: 100 },
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        /deployment_busy/,
      );
      assert(Date.now() - started < 3000, 'bounded activation row wait');
    } finally {
      await admin.query('ROLLBACK');
    }
    console.log('PASS bounded activation lock wait');
    mkdirSync(join(root, '.verification'), { recursive: true });
    const scratch = mkdtempSync(join(root, '.verification', 'approved-module-'));
    try {
      cpSync(bundlePath, scratch, { recursive: true });
      const changed = structuredClone(manifest);
      changed.settings.defaults.label = 'Changed immutable artifact';
      writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(changed));
      const changedDigest = manifestDigest(changed);
      await assert.rejects(
        applyModule(
          migrator,
          {
            ...input,
            bundlePath: scratch,
            approvedArtifactSha256: changedDigest,
            requirements: [{ ...requirements[0], artifact_sha256: changedDigest }],
          },
          [{ moduleKey: changed.moduleKey, artifactSha256: changedDigest }],
          { principalId: '11111111-1111-1111-1111-111111111111' },
        ),
        (e) => e.code === 'validation_failed' && e.detail === 'immutable module artifact',
      );
      console.log('PASS immutable version cannot be republished');
      const collision = structuredClone(manifest);
      collision.moduleKey = 'cogit.collision-probe';
      collision.version = '1.0.0';
      collision.upgradeFrom = [];
      for (const distinctFunctions of [false, true]) {
        if (distinctFunctions)
          collision.exports = collision.exports.map((e) => ({
            ...e,
            functionName: e.functionName + '_other',
          }));
        writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(collision));
        const collisionDigest = manifestDigest(collision);
        await assert.rejects(
          applyModule(
            migrator,
            { tenantId: id.tenant, bundlePath: scratch, approvedArtifactSha256: collisionDigest },
            [{ moduleKey: collision.moduleKey, artifactSha256: collisionDigest }],
            { principalId: '11111111-1111-1111-1111-111111111111' },
          ),
          (e) => e.code === 'validation_failed' && e.detail === 'module interface collision',
        );
        assert.equal(
          (
            await admin.query('SELECT count(*)::int AS n FROM core.modules WHERE module_key=$1', [
              collision.moduleKey,
            ])
          ).rows[0].n,
          0,
        );
      }
      console.log('PASS cross-module function and resource collisions rejected');

      const upgrade = structuredClone(manifest);
      upgrade.version = '2.0.1';
      upgrade.upgradeFrom = ['2.0.0'];
      const migrationPath = 'migrations/000005__reference_extension.sql';
      const badSql = 'CREATE TABLE {{tenantSchema}}.broken_table(tenant_id uuid, id uuid);';
      writeFileSync(join(scratch, migrationPath), badSql);
      upgrade.migrations.push({
        id: '000005__reference_extension',
        path: migrationPath,
        sha256: createHash('sha256').update(badSql).digest('hex'),
      });
      writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(upgrade));
      const candidateInput = () => {
        const sha = manifestDigest(upgrade);
        return {
          ...input,
          bundlePath: scratch,
          approvedArtifactSha256: sha,
          requirements: [{ ...requirements[0], version: upgrade.version, artifact_sha256: sha }],
        };
      };
      const candidateApproval = () => [
        { moduleKey: upgrade.moduleKey, artifactSha256: manifestDigest(upgrade) },
      ];
      await assert.rejects(
        applyModule(migrator, candidateInput(), candidateApproval(), {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        (e) =>
          e.code === 'validation_failed' && e.detail === 'module replacement requires drained runs',
      );
      await admin.query(
        "UPDATE core.runs SET lifecycle='succeeded' WHERE tenant_id=$1 AND run_id=$2",
        [id.tenant, id.run],
      );
      await admin.query(
        "UPDATE core.work_attempts SET lifecycle='completed' WHERE tenant_id=$1 AND attempt_id=$2",
        [id.tenant, id.attempt],
      );
      await admin.query("UPDATE core.queue SET state='done' WHERE tenant_id=$1 AND item_id=$2", [
        id.tenant,
        id.work,
      ]);
      await admin.query(
        "UPDATE core.executions SET status='succeeded' WHERE tenant_id=$1 AND execution_id=$2",
        [id.tenant, id.execution],
      );
      await assert.rejects(
        applyModule(migrator, candidateInput(), candidateApproval(), {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        (e) => e.code === 'validation_failed' && e.detail === 'module catalog table integrity',
      );
      assert.equal(
        (
          await admin.query('SELECT to_regclass($1) AS table_name', [
            `tenant_t_${id.tenant.replaceAll('-', '')}.broken_table`,
          ])
        ).rows[0].table_name,
        null,
      );
      assert.equal(
        (
          await admin.query(
            'SELECT count(*)::int AS n FROM core.module_versions WHERE module_key=$1 AND version=$2',
            [manifest.moduleKey, upgrade.version],
          )
        ).rows[0].n,
        0,
      );
      console.log('PASS active run blocks upgrade and invalid SQL catalog rolls back');
      const admission = new pg.Client({
        ...base,
        user: 'agentdb_api',
        password: 'CANARY_t1523_local_roles',
      });
      const concurrentRun = randomUUID();
      await admission.connect();
      try {
        await admission.query('BEGIN');
        await admission.query(
          "SELECT set_config('agentdb.scope','tenant',true),set_config('agentdb.tenant_id',$1,true),set_config('agentdb.principal_id',$2,true)",
          [id.tenant, id.actor],
        );
        await admission.query(
          "INSERT INTO core.runs(tenant_id,run_id,installation_id,definition_id,version_id,lifecycle) VALUES($1,$2,$3,$4,$5,'queued')",
          [id.tenant, concurrentRun, id.installation, id.definition, id.version],
        );
        await assert.rejects(
          applyModule(migrator, { ...input, requirements: reducedRequirements }, approvals, {
            ...{
              timeoutMs: 100,
            },
            principalId: '11111111-1111-1111-1111-111111111111',
          }),
          /deployment_busy/,
        );
        await admission.query('COMMIT');
      } finally {
        await admission.end();
      }
      await assert.rejects(
        applyModule(migrator, { ...input, requirements: reducedRequirements }, approvals, {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        (e) =>
          e.code === 'validation_failed' &&
          e.detail === 'module binding replacement requires drained runs',
      );
      assert.deepEqual(
        (
          await admin.query(
            'SELECT approved_exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND installation_id=$2 AND module_key=$3',
            [id.tenant, id.installation, manifest.moduleKey],
          )
        ).rows[0].approved_exports,
        binding,
      );
      await admin.query(
        "UPDATE core.runs SET lifecycle='cancelled' WHERE tenant_id=$1 AND run_id=$2",
        [id.tenant, concurrentRun],
      );
      console.log('PASS concurrent run admission serializes binding replacement');
      const first = upgrade.migrations[0];
      const originalFirst = readFileSync(join(bundlePath, first.path));
      const changedPrefix = Buffer.concat([
        originalFirst,
        Buffer.from('\n-- changed immutable prefix\n'),
      ]);
      writeFileSync(join(scratch, first.path), changedPrefix);
      first.sha256 = createHash('sha256').update(changedPrefix).digest('hex');
      writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(upgrade));
      await assert.rejects(
        applyModule(migrator, candidateInput(), candidateApproval(), {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        (e) => e.code === 'validation_failed' && e.detail === 'module migration prefix diverged',
      );
      writeFileSync(join(scratch, first.path), originalFirst);
      first.sha256 = manifest.migrations[0].sha256;
      const replacement = `CREATE OR REPLACE FUNCTION {{tenantSchema}}.reference_agent_get(ctx jsonb,input jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"changed":true}'::jsonb$$;`;
      writeFileSync(join(scratch, migrationPath), replacement);
      upgrade.migrations.at(-1).sha256 = createHash('sha256').update(replacement).digest('hex');
      writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(upgrade));
      await assert.rejects(
        applyModule(migrator, candidateInput(), candidateApproval(), {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
        (e) => e.code === 'validation_failed' && e.detail === 'retained module function changed',
      );
      assert.equal(
        (
          await admin.query('SELECT pg_get_functiondef($1::regprocedure) AS definition', [
            functionName,
          ])
        ).rows[0].definition,
        before,
      );
      assert.equal(
        (
          await admin.query(
            'SELECT count(*)::int AS n FROM core.module_versions WHERE module_key=$1 AND version=$2',
            [manifest.moduleKey, upgrade.version],
          )
        ).rows[0].n,
        0,
      );
      console.log('PASS immutable prefix and retained function mutation rejected');

      const goodSql = `CREATE TABLE {{tenantSchema}}.reference_extension(tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id), key text NOT NULL, PRIMARY KEY(tenant_id,key));
ALTER TABLE {{tenantSchema}}.reference_extension OWNER TO agentdb_owner;
REVOKE ALL ON {{tenantSchema}}.reference_extension FROM PUBLIC;
ALTER TABLE {{tenantSchema}}.reference_extension ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.reference_extension FORCE ROW LEVEL SECURITY;
CREATE POLICY reference_extension_isolation ON {{tenantSchema}}.reference_extension TO agentdb_owner USING(core.tenant_visible(tenant_id)) WITH CHECK(core.tenant_visible(tenant_id));`;
      writeFileSync(join(scratch, migrationPath), goodSql);
      upgrade.migrations.at(-1).sha256 = createHash('sha256').update(goodSql).digest('hex');
      writeFileSync(join(scratch, 'manifest.json'), JSON.stringify(upgrade));
      assert.equal(
        (
          await applyModule(migrator, candidateInput(), candidateApproval(), {
            principalId: '11111111-1111-1111-1111-111111111111',
          })
        ).revision,
        2,
      );
      console.log('PASS additive Day-2 upgrade preserves approved interfaces');
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  } finally {
    await api.end();
  }
} finally {
  if (admin) await admin.end();
  execFileSync(docker, ['rm', '-f', container], { stdio: 'pipe' });
}
