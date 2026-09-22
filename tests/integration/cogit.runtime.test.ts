import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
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
    // Accelerate only the abandoned lease; the real coordinator performs expiration/requeue.
    await db.query(
      "UPDATE core.work_attempts SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE attempt_id = $1",
      [abandoned['attemptId']],
    );
    await runCompose(
      ['up', '-d', '--no-deps', '--force-recreate', '--wait', 'api', 'coordinator'],
      false,
      env,
    );
    await expect
      .poll(
        async () => {
          const row = await db!.query(
            'SELECT lifecycle FROM core.work_attempts WHERE attempt_id = $1',
            [abandoned['attemptId']],
          );
          return row.rows[0]?.lifecycle;
        },
        { timeout: 30_000, interval: 500 },
      )
      .toBe('expired');
    expect(await pythonProbe(root, config)).toMatchObject({ claimed: 1, completed: 1 });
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
