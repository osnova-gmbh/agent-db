import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { expect, it } from 'vitest';
import { disposableComposeProjectName } from '../../packages/deployment/src/index.ts';
import { planWorkerRotation } from '../../packages/deployment/src/installations/index.ts';
import { ensureEnv, envFile, readEnvFile, runCompose } from '../../scripts/hndb.mjs';
import { seedPublication } from '../workspace/query-wait.seed.ts';
import {
  httpJson,
  httpPutContent,
  platformHeaders,
  tenantHeaders,
} from '../workspace/publication-stack.helpers.ts';

type ProbeCohort = {
  python: string;
  cohortReceipt: string;
  manifestPath: string;
  agentEntrypoint: string;
  installationId: string;
  poolId: string;
  workerCredential: string;
};

function pythonProbe(
  root: string,
  cohort: ProbeCohort,
  config: object,
  abandon = false,
): Promise<Record<string, unknown>> {
  return new Promise((resolveProbe, reject) => {
    const child = spawn(cohort.python, ['-I', 'scripts/prove_agentdb_worker.py'], {
      cwd: root,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Runtime worker timed out'));
    }, 60_000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`Runtime worker exited ${code}: ${stderr}`));
      else {
        try {
          resolveProbe(JSON.parse(stdout));
        } catch {
          reject(new Error('Invalid Runtime probe output'));
        }
      }
    });
    child.stdin.end(
      JSON.stringify({
        config,
        abandon,
        cohortReceipt: cohort.cohortReceipt,
        manifestPath: cohort.manifestPath,
        agentEntrypoint: cohort.agentEntrypoint,
      }),
    );
  });
}

type LeaseState = {
  work_item_id: string;
  generation: number;
  lifecycle: string;
  error_code: string | null;
  lease_due: boolean;
  item_state: string;
  item_generation: number;
  attempt_count: number;
};

async function leaseState(db: pg.Client, attemptId: string): Promise<LeaseState> {
  const row = await db.query<LeaseState>(
    `SELECT a.work_item_id,a.generation,a.lifecycle,a.error_code,
       a.lease_expires_at<=clock_timestamp() AS lease_due,
       q.state AS item_state,q.generation AS item_generation,q.attempt_count
       FROM core.work_attempts a
       JOIN core.queue q ON q.tenant_id=a.tenant_id AND q.item_id=a.work_item_id
      WHERE a.attempt_id=$1::uuid`,
    [attemptId],
  );
  expect(row.rows).toHaveLength(1);
  return row.rows[0]!;
}

// v2 has no queue broker: the claimed core.queue item carries the attempt's
// application lease, and only the coordinator's production maintenance sweep
// (core.sweep_expired_leases) fences an expired lease and redelivers the item
// as the next generation.
async function awaitLeaseExpiryRedelivery(db: pg.Client, attemptId: string): Promise<string> {
  const abandoned = await leaseState(db, attemptId);
  expect(abandoned).toMatchObject({
    lifecycle: 'active',
    lease_due: false,
    item_state: 'claimed',
    item_generation: abandoned.generation,
    attempt_count: 1,
  });
  // Nothing may revoke a still-live application lease. Wait for the real lease
  // deadline; let the production redelivery sweep perform fencing.
  const deadline = Date.now() + 65_000;
  for (;;) {
    const lease = await leaseState(db, attemptId);
    if (lease.lease_due) break;
    expect(lease).toMatchObject({ lifecycle: 'active', item_state: 'claimed' });
    if (Date.now() >= deadline) throw new Error('Abandoned worker lease did not expire');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const fenced = Date.now() + 30_000;
  for (;;) {
    const lease = await leaseState(db, attemptId);
    if (lease.lifecycle !== 'active') {
      expect(lease).toMatchObject({
        lifecycle: 'expired',
        error_code: 'lease_expired',
        item_state: 'ready',
        item_generation: abandoned.generation + 1,
        attempt_count: 1,
      });
      return lease.work_item_id;
    }
    if (Date.now() >= fenced) throw new Error('Expired worker lease was not redelivered');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function publishProbeCohort(
  root: string,
  project: string,
  ids: Record<string, string>,
  db: pg.Client,
  post: (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) => Promise<{
    status: number;
    body: Record<string, unknown>;
  }>,
): Promise<ProbeCohort> {
  const requiredWheel = (name: string): string => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} must name the exact packaged wheel`);
    return resolve(value);
  };
  const builderPython = join(
    root,
    '.venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
  const outputDirectory = join(root, '.quality', 'reports', 'agentdb-packaged', project, 'cohort');
  const specPath = `${outputDirectory}.spec.json`;
  await mkdir(dirname(specPath), { recursive: true });
  await writeFile(
    specPath,
    JSON.stringify({
      outputDirectory,
      sourceDirectory: fileURLToPath(new URL('./fixtures/runtime_probe_agent/', import.meta.url)),
      entrypoint: 'runtime_probe_agent:RuntimeProbeAgent',
      packageRequirement: {},
      manifest: {
        name: 'AgentDb packaged Runtime probe',
        version: '1.0.0',
        description: 'Installed canonical worker recovery proof',
        runtime: { worker: { concurrency: 1 }, model: { profile: 'disabled' } },
      },
      runtimeWheel: requiredWheel('COGIT_RUNTIME_WHEEL'),
      sdkWheel: requiredWheel('COGIT_SDK_WHEEL'),
      clientWheel: requiredWheel('COGIT_CLIENT_WHEEL'),
    }),
  );
  const builder = join(root, 'tests', 'cohort_fixture.py');
  const { stdout } = await promisify(execFile)(builderPython, [builder, '--spec', specPath], {
    windowsHide: true,
    timeout: 180_000,
    maxBuffer: 1024 * 1024,
  });
  const prepared = JSON.parse(stdout.trim()) as {
    root: string;
    python: string;
    manifestPath: string;
    agentEntrypoint: string;
    executableSha256: string;
    manifestSha256: string;
  };
  const suffix = `runtime-probe-${randomBytes(6).toString('hex')}`;
  const admin = async (path: string, body: object, key: string) => {
    const result = await post(path, body, platformHeaders(`${suffix}:${key}`));
    expect(result.status, `${path}: ${JSON.stringify(result.body)}`).toBe(201);
    return result.body;
  };
  // The shared seed created this tenant-A publisher before activating tenant B.
  // Publish the packaged definition beneath that existing, unambiguous ancestry.
  const publisher = await db.query(
    'SELECT publisher_id FROM core.publishers WHERE tenant_id=$1 AND publisher_id=$2',
    [ids['tenantA'], ids['publisher']],
  );
  expect(publisher.rows).toHaveLength(1);
  const definition = await admin(
    '/v1/admin/agent-definitions',
    {
      publisherId: publisher.rows[0].publisher_id,
      stableKey: suffix,
      displayName: suffix,
    },
    'definition',
  );
  const version = await admin(
    `/v1/admin/agent-definitions/${definition['definitionId']}/versions`,
    {
      versionLabel: '1.0.0',
      executableSha256: prepared.executableSha256,
      manifestSha256: prepared.manifestSha256,
    },
    'version',
  );
  const pool = await admin(
    '/v1/admin/pools',
    {
      definitionId: definition['definitionId'],
      versionId: version['versionId'],
      name: suffix,
    },
    'pool',
  );
  // Remove only this disposable test worker's seeded legacy route before admission.
  await db.query("UPDATE core.pool_workers SET status='revoked' WHERE principal_id=$1", [
    ids['worker1'],
  ]);
  const worker = await admin(
    `/v1/admin/pools/${pool['poolId']}/workers`,
    {
      principalId: ids['worker1'],
    },
    'worker',
  );
  const installation = await admin(
    '/v1/admin/installations',
    {
      tenantId: ids['tenantA'],
      definitionId: definition['definitionId'],
      versionId: version['versionId'],
      agentPrincipalId: ids['agent'],
    },
    'installation',
  );
  const deployment = await admin(
    '/v1/admin/deployments',
    {
      tenantId: ids['tenantA'],
      installationId: installation['installationId'],
      poolId: pool['poolId'],
    },
    'deployment',
  );
  // Publication enrolls an unusable placeholder; the supported successor command
  // installs a per-pool credential and resolves tenant authority from the installation.
  const rotation = planWorkerRotation(['cogit-worker']);
  const enrolled = await db.query(
    `SELECT tenant_id,pool_id,principal_id,status,revoked_at,
       token_sha256=decode($2,'hex') AS credential_installed
       FROM core.pool_workers WHERE worker_id=$1`,
    [worker['workerId'], rotation.rotation[0]!.tokenSha256],
  );
  expect(enrolled.rows).toEqual([
    {
      tenant_id: ids['tenantA'],
      pool_id: pool['poolId'],
      principal_id: ids['worker1'],
      status: 'active',
      revoked_at: null,
      credential_installed: false,
    },
  ]);
  const fingerprint = `sha256:${prepared.manifestSha256}`;
  const successor = await admin(
    `/v1/admin/installations/${installation['installationId']}/successor`,
    {
      semanticVersion: '1.0.1',
      artifactDigest: prepared.executableSha256,
      manifestSha256: prepared.manifestSha256,
      policySetDigest: fingerprint,
      hookSpecDigest: fingerprint,
      promptDigest: fingerprint,
      modelId: 'disabled',
      workerTokens: rotation.rotation,
    },
    'successor',
  );
  expect(successor).toMatchObject({
    predecessorInstallationId: installation['installationId'],
    definitionId: definition['definitionId'],
    rotatedWorkers: ['cogit-worker'],
    predecessorLifecycle: 'retired',
  });
  expect(
    (
      await db.query('SELECT lifecycle FROM core.agent_deployments WHERE deployment_id=$1', [
        deployment['deploymentId'],
      ])
    ).rows,
  ).toEqual([{ lifecycle: 'retired' }]);
  const cohortReceipt = join(prepared.root, 'cohort.json');
  await writeFile(
    cohortReceipt,
    JSON.stringify({
      contractVersion: 'cogit.worker-cohort.v1',
      tenantId: ids['tenantA'],
      route: {
        installationId: successor['installationId'],
        definitionId: definition['definitionId'],
        versionId: successor['versionId'],
        deploymentId: successor['deploymentId'],
        poolId: pool['poolId'],
        agentPrincipalId: ids['agent'],
        executableSha256: prepared.executableSha256,
        manifestSha256: prepared.manifestSha256,
      },
      manifest: 'cogit.yaml',
      executable: 'executable.json',
    }),
  );
  return {
    python: prepared.python,
    cohortReceipt,
    manifestPath: prepared.manifestPath,
    agentEntrypoint: prepared.agentEntrypoint,
    installationId: String(successor['installationId']),
    poolId: String(pool['poolId']),
    workerCredential: rotation.tokens['cogit-worker']!,
  };
}

it('executes through a real Runtime process and preserves recovery across container recreation', async () => {
  const runtime = process.env['COGIT_RUNTIME_CHECKOUT'];
  if (!runtime)
    throw new Error(
      'Set COGIT_RUNTIME_CHECKOUT to the candidate Runtime checkout with uv sync completed',
    );
  const root = resolve(runtime);
  const createdEnv = !existsSync(envFile);
  ensureEnv(false);
  const project = disposableComposeProjectName('cogit-runtime', randomBytes(4).toString('hex'));
  const env: Record<string, string | undefined> = {
    ...process.env,
    ...readEnvFile(envFile),
    COMPOSE_PROJECT_NAME: project,
    AGENTDB_COMPOSE_OWNER: project,
    AGENTDB_CLEANUP_PERMITTED: 'true',
    AGENTDB_PG_VOLUME: `${project}_pg`,
    AGENTDB_ARTIFACT_VOLUME: `${project}_artifacts`,
    AGENTDB_PG_NETWORK: `${project}_net`,
    POSTGRES_HOST_PORT: '55519',
    AGENTDB_API_HOST_PORT: '18169',
    AGENTDB_API_PROBE_HOST_PORT: '18170',
    AGENTDB_COORDINATOR_PROBE_HOST_PORT: '18171',
  };
  const base = 'http://127.0.0.1:18169';
  const post = async (path: string, body: unknown, headers: Record<string, string>) => {
    const result = await httpJson(base, 'POST', path, body, headers);
    expect(result.status, `${path}: ${JSON.stringify(result.body)}`).toBeLessThan(300);
    return result;
  };
  const ada = (key: string) => tenantHeaders('', 'ada', '', key);
  const databaseConfig = {
    host: '127.0.0.1',
    port: 55519,
    user: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
    database: env.POSTGRES_DB,
  };
  let db: pg.Client | undefined;
  try {
    await runCompose(['up', '-d', '--build', '--wait'], false, env);
    const ids: Record<string, string> = {};
    await seedPublication(post, ids);
    env.AGENTDB_WORKER_PRINCIPAL_ID = ids.worker1;
    await runCompose(['up', '-d', '--no-deps', '--force-recreate', '--wait', 'api'], false, env);
    db = new pg.Client(databaseConfig);
    await db.connect();
    const cohort = await publishProbeCohort(root, project, ids, db, post);
    const tenants = await db.query("SELECT tenant_id FROM core.tenants WHERE lifecycle='active'");
    expect(tenants.rows.map((row) => row.tenant_id).sort()).toEqual(
      [ids.tenantA, ids.tenantB].sort(),
    );
    const ambiguous = await httpJson(
      base,
      'POST',
      '/v1/admin/publishers',
      { slug: 'ambiguous-probe', displayName: 'Ambiguous probe' },
      platformHeaders(randomUUID()),
    );
    expect(ambiguous.status).toBe(400);
    expect(ambiguous.body).toMatchObject({ code: 'validation_failed' });
    const readinessPath = `/v1/worker/module-readiness?installationId=${cohort.installationId}`;
    const legacy = await httpJson(
      base,
      'GET',
      readinessPath,
      {},
      {
        authorization: `Bearer ${env.AGENTDB_WORKER_CREDENTIAL}`,
      },
    );
    // v2's core.get_module_readiness fails closed for the unbound legacy
    // credential: it cannot see the installation at all.
    expect(legacy.status).toBe(404);
    expect(legacy.body).toMatchObject({ code: 'not_found' });
    const resolved = await db.query('SELECT core.resolve_worker_credential($1::bytea) AS worker', [
      createHash('sha256').update(cohort.workerCredential).digest(),
    ]);
    expect(resolved.rows[0].worker).toMatchObject({
      tenantId: ids.tenantA,
      poolId: cohort.poolId,
      workerPrincipalId: ids.worker1,
    });
    const readiness = await httpJson(
      base,
      'GET',
      readinessPath,
      {},
      {
        authorization: `Bearer ${cohort.workerCredential}`,
      },
    );
    expect(readiness.status, JSON.stringify(readiness.body)).toBe(200);
    expect(readiness.body).toMatchObject({
      ready: true,
      installationId: cohort.installationId,
      poolId: cohort.poolId,
    });
    const config = {
      url: base,
      pool_id: cohort.poolId,
      installation_id: cohort.installationId,
      worker_token: cohort.workerCredential,
      api_version: '0.1.0',
      cohort_receipt: cohort.cohortReceipt,
    };

    async function enqueue(instruction: string): Promise<string> {
      const content = JSON.stringify({ instruction });
      const sha256 = createHash('sha256').update(content).digest('hex');
      const allocated = await post(
        '/v1/artifact-uploads',
        {
          mediaType: 'application/json',
          classification: 'internal',
          sha256,
          byteLength: Buffer.byteLength(content),
        },
        ada(randomUUID()),
      );
      const uploadId = String(allocated.body['uploadId']);
      expect(
        (
          await httpPutContent(
            base,
            `/v1/artifact-uploads/${uploadId}/content`,
            content,
            ada(randomUUID()),
          )
        ).status,
      ).toBe(200);
      await post(
        `/v1/artifact-uploads/${uploadId}/finalize`,
        { sha256, byteLength: Buffer.byteLength(content) },
        ada(randomUUID()),
      );
      const body = { installationId: cohort.installationId, input: { sha256 } };
      const headers = ada(randomUUID());
      const query = await post('/v1/queries', body, headers);
      expect((await post('/v1/queries', body, headers)).body).toEqual(query.body);
      return String(query.body['runId']);
    }

    const runId = await enqueue('Persist a deterministic answer');
    const abandoned = await pythonProbe(root, cohort, config, true);
    const abandonedItemId = await awaitLeaseExpiryRedelivery(db, String(abandoned['attemptId']));
    await runCompose(
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'api', 'coordinator'],
      false,
      env,
    );
    expect(await pythonProbe(root, cohort, config)).toMatchObject({ claimed: 1, completed: 1 });
    const redelivery = await db.query(
      `SELECT count(*)::integer AS n FROM core.work_attempts next
         JOIN core.work_attempts prior USING(tenant_id,work_item_id)
         JOIN core.queue q ON q.tenant_id=prior.tenant_id AND q.item_id=prior.work_item_id
        WHERE prior.attempt_id=$1::uuid AND next.attempt_id<>prior.attempt_id
          AND prior.lifecycle='expired' AND next.lifecycle='completed'
          AND next.generation=prior.generation+1 AND q.generation=next.generation
          AND q.state='done' AND q.attempt_count=2 AND q.item_id=$2::uuid`,
      [abandoned['attemptId'], abandonedItemId],
    );
    expect(redelivery.rows[0].n).toBe(1);
    const stale = await httpJson(
      base,
      'POST',
      `/v1/worker/attempts/${abandoned['attemptId']}/heartbeat`,
      { generation: abandoned['generation'] },
      {
        authorization: `Bearer ${cohort.workerCredential}`,
        'x-agentdb-attempt-token': String(abandoned['token']),
        'idempotency-key': randomUUID(),
      },
    );
    expect([401, 409]).toContain(stale.status);
    await db.end();
    db = undefined;
    await runCompose(
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'postgres'],
      false,
      env,
    );
    await runCompose(
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'api', 'coordinator'],
      false,
      env,
    );
    db = new pg.Client(databaseConfig);
    await db.connect();
    const result = await httpJson(base, 'GET', `/v1/runs/${runId}/result`, {}, ada(randomUUID()));
    expect(result.status).toBe(200);
    const artifact = await db.query(
      `SELECT a.artifact_id AS result_artifact_id FROM core.runs r
       JOIN core.artifacts a USING(tenant_id,run_id)
       JOIN core.executions e ON e.tenant_id=r.tenant_id AND e.run_id=r.run_id
         AND e.execution_id::text=a.metadata->>'executionId' AND e.status='succeeded'
       WHERE r.tenant_id=$1 AND r.run_id=$2 AND r.lifecycle='succeeded'
         AND a.status='finalized' AND encode(a.content_sha256,'hex')=r.output->>'sha256'`,
      [ids.tenantA, runId],
    );
    expect(artifact.rows).toEqual([{ result_artifact_id: result.body['resultArtifactId'] }]);
    const stored = await httpJson(
      base,
      'GET',
      `/v1/artifacts/${artifact.rows[0].result_artifact_id}/content`,
      {},
      ada(randomUUID()),
    );
    expect(stored.status).toBe(200);
    expect(JSON.parse(String(stored.body['content']))).toMatchObject({
      status: 'completed',
      output: { answer: 42 },
    });
    await enqueue('Continue with another task');
    expect(await pythonProbe(root, cohort, config)).toMatchObject({ claimed: 1, completed: 1 });
    expect(await pythonProbe(root, cohort, config)).toMatchObject({ claimed: 0, completed: 0 });
  } finally {
    await db?.end();
    try {
      await runCompose(['down', '-v', '--remove-orphans'], false, env);
    } finally {
      if (createdEnv && existsSync(envFile)) unlinkSync(envFile);
    }
  }
});
