import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import { expect, it } from 'vitest';
import { disposableComposeProjectName } from '../../packages/deployment/src/index.ts';
import { ensureEnv, envFile, readEnvFile, runCompose } from '../../scripts/hndb.mjs';
import { seedPublication } from '../workspace/query-wait.seed.ts';
import { httpJson, httpPutContent, tenantHeaders } from '../workspace/publication-stack.helpers.ts';

function pythonProbe(
  root: string,
  config: object,
  abandon = false,
): Promise<Record<string, unknown>> {
  const python = join(
    root,
    '.venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
  return new Promise((resolveProbe, reject) => {
    const child = spawn(python, ['scripts/prove_agentdb_worker.py'], {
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
    child.stdin.end(JSON.stringify({ config, abandon }));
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
    AGENTDB_OBJECT_VOLUME: `${project}_objects`,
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
    const pool = await db.query('SELECT pool_id FROM core.pool_workers WHERE principal_id = $1', [
      ids.worker1,
    ]);
    const config = {
      url: base,
      pool_id: pool.rows[0].pool_id,
      worker_token: env.AGENTDB_WORKER_CREDENTIAL,
      api_version: '0.1.0',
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
      const body = { installationId: ids.installationA, input: { sha256 } };
      const headers = ada(randomUUID());
      const query = await post('/v1/queries', body, headers);
      expect((await post('/v1/queries', body, headers)).body).toEqual(query.body);
      return String(query.body['runId']);
    }

    const runId = await enqueue('Persist a deterministic answer');
    const abandoned = await pythonProbe(root, config, true);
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
    expect(await pythonProbe(root, config)).toMatchObject({ claimed: 1, completed: 1 });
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
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'postgres', 'minio'],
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
    expect(await pythonProbe(root, config)).toMatchObject({ claimed: 1, completed: 1 });
    expect(await pythonProbe(root, config)).toMatchObject({ claimed: 0, completed: 0 });
  } finally {
    await db?.end();
    try {
      await runCompose(['down', '-v', '--remove-orphans'], false, env);
    } finally {
      if (createdEnv && existsSync(envFile)) unlinkSync(envFile);
    }
  }
});
