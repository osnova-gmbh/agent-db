import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import { expect, it } from 'vitest';
import { disposableComposeProjectName } from '../../packages/deployment/src/index.ts';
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

async function expirePgBossAttempt(
  db: pg.Client,
  attemptId: string,
  database: string,
  queuePassword: string,
): Promise<void> {
  const bound = await db.query<{ id: string; name: string; expire_seconds: number }>(
    `SELECT j.id,j.name,j.expire_seconds FROM pgboss.job j
       JOIN core.work_attempts a ON a.pgboss_job_id=j.id
      WHERE a.attempt_id=$1::uuid AND j.state='active'`,
    [attemptId],
  );
  expect(bound.rows).toHaveLength(1);
  const job = bound.rows[0]!;
  await db.query(
    `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
       expire_seconds=1,retry_delay=0 WHERE id=$1::uuid AND state='active'`,
    [job.id],
  );
  await db.query(
    "UPDATE pgboss.queue SET monitor_on=clock_timestamp()-interval '2 minutes' WHERE name=$1",
    [job.name],
  );
  const supervisor = new PgBoss({
    host: '127.0.0.1',
    port: 55519,
    user: 'agentdb_queue_coordinator',
    password: queuePassword,
    database,
    schema: 'pgboss',
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
  });
  supervisor.on('error', () => undefined);
  try {
    await supervisor.start();
    await supervisor.supervise(job.name);
  } finally {
    await supervisor.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
    await db.query(
      `UPDATE pgboss.job SET expire_seconds=$2
        WHERE id=$1::uuid AND state IN ('retry','failed')`,
      [job.id, job.expire_seconds],
    );
  }
  const expired = await db.query('SELECT state,retry_count FROM pgboss.job WHERE id=$1::uuid', [
    job.id,
  ]);
  // pg-boss increments retry_count when the next worker fetches this retry.
  expect(expired.rows[0]).toMatchObject({ state: 'retry', retry_count: 0 });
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
  await db.query("UPDATE core.pool_workers SET status='disabled' WHERE principal_id=$1", [
    ids['worker1'],
  ]);
  await admin(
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
  const cohortReceipt = join(prepared.root, 'cohort.json');
  await writeFile(
    cohortReceipt,
    JSON.stringify({
      contractVersion: 'cogit.worker-cohort.v1',
      tenantId: ids['tenantA'],
      route: {
        installationId: installation['installationId'],
        definitionId: definition['definitionId'],
        versionId: version['versionId'],
        deploymentId: deployment['deploymentId'],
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
    installationId: String(installation['installationId']),
    poolId: String(pool['poolId']),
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
    const config = {
      url: base,
      pool_id: cohort.poolId,
      installation_id: cohort.installationId,
      worker_token: env.AGENTDB_WORKER_CREDENTIAL,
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
    await expirePgBossAttempt(
      db,
      String(abandoned['attemptId']),
      String(env.POSTGRES_DB),
      String(env.AGENTDB_PASSWORD_agentdb_queue_coordinator),
    );
    await runCompose(
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'api', 'coordinator'],
      false,
      env,
    );
    expect(await pythonProbe(root, cohort, config)).toMatchObject({ claimed: 1, completed: 1 });
    const redelivery = await db.query(
      `SELECT count(*)::integer AS n FROM core.work_attempts next
         JOIN core.work_attempts prior ON prior.pgboss_job_id=next.pgboss_job_id
        WHERE prior.attempt_id=$1::uuid AND next.attempt_id<>prior.attempt_id
          AND next.pgboss_retry_count=1`,
      [abandoned['attemptId']],
    );
    expect(redelivery.rows[0].n).toBe(1);
    const stale = await httpJson(
      base,
      'POST',
      `/v1/worker/attempts/${abandoned['attemptId']}/heartbeat`,
      { generation: abandoned['generation'] },
      {
        authorization: `Bearer ${env.AGENTDB_WORKER_CREDENTIAL}`,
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
    const artifact = await db.query('SELECT result_artifact_id FROM core.runs WHERE run_id = $1', [
      runId,
    ]);
    const stored = await httpJson(
      base,
      'GET',
      `/v1/artifacts/${artifact.rows[0].result_artifact_id}/content`,
      {},
      ada(randomUUID()),
    );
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
