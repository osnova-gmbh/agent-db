#!/usr/bin/env node
// Closed-loop job throughput benchmark on a disposable PostgreSQL 17 container.
// Drives the real database package (claimQueueWork -> mutateQueueDelivery 'complete')
// with W concurrent workers over the agentdb_api role, and reports jobs/s, latency
// percentiles, PostgreSQL CPU ms/job, XIDs/job, WAL bytes/job and driver statements/job.
//
//   pnpm build && node scripts/bench/jobs-throughput.mjs --workers 32 --jobs 20000
//
// Options: --workers N, --jobs N, --pipeline (enables pg client pipeline mode),
//          --rtt-ms N (adds N ms of one-way delay through an in-process TCP proxy),
//          --patch FILE (candidate SQL applied after migrations, repeatable),
//          --keep (leave the container running), --port N, --image IMAGE.
// Uses only a throwaway container named agentdb-bench-<port>; never a shared database.
import { spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  provisionRoleStatements,
  databaseHardenStatements,
  runCoreMigrations,
  ROLE_CANARY_ENV,
} from '../../packages/db-core/dist/index.js';
import { claimQueueWork } from '../../packages/database/dist/queue-delivery/claim.js';
import { mutateQueueDelivery } from '../../packages/database/dist/queue-delivery/mutate.js';

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i < 0 ? def : argv[i + 1];
};
const flag = (name) => argv.includes(`--${name}`);
const WORKERS = Number(opt('workers', 32));
const JOBS = Number(opt('jobs', 20000));
const PORT = Number(opt('port', 55491));
const IMAGE = opt('image', 'postgres:17');
const RTT = Number(opt('rtt-ms', 0));
const PIPELINE = flag('pipeline');
const NAME = `agentdb-bench-${PORT}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const password = `bench-${randomUUID()}`;

function docker(...args) {
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`docker ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}
// Container CPU in microseconds (cgroup v2 cpu.stat, falling back to v1 cpuacct).
const cgroupCpuUsec = () => {
  const out = docker(
    'exec',
    NAME,
    'sh',
    '-c',
    'cat /sys/fs/cgroup/cpu.stat 2>/dev/null || echo usage_ns $(cat /sys/fs/cgroup/cpuacct/cpuacct.usage)',
  );
  const v2 = /usage_usec (\d+)/.exec(out);
  return v2 ? Number(v2[1]) : Number(/usage_ns (\d+)/.exec(out)[1]) / 1000;
};

async function startPg() {
  spawnSync('docker', ['rm', '-f', NAME]);
  docker(
    'run',
    '-d',
    '--name',
    NAME,
    '-p',
    `127.0.0.1:${PORT}:5432`,
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    'POSTGRES_DB=agentdb',
    IMAGE,
    'postgres',
    '-c',
    'max_connections=200',
    '-c',
    'shared_buffers=512MB',
    '-c',
    `shared_preload_libraries=pg_stat_statements${flag('auto-explain') ? ',auto_explain' : ''}`,
    '-c',
    'pg_stat_statements.track=all',
    ...(flag('auto-explain')
      ? [
          '-c',
          'auto_explain.log_min_duration=8',
          '-c',
          'auto_explain.log_analyze=on',
          '-c',
          'auto_explain.log_buffers=on',
          '-c',
          'auto_explain.log_nested_statements=on',
          '-c',
          'auto_explain.sample_rate=0.05',
        ]
      : []),
    '-c',
    'synchronous_commit=on',
    '-c',
    'track_functions=all',
  );
  for (let i = 0; i < 120; i += 1) {
    const r = spawnSync('docker', [
      'exec',
      NAME,
      'pg_isready',
      '-h',
      '127.0.0.1',
      '-U',
      'agentdb_local',
      '-d',
      'agentdb',
    ]);
    if (r.status === 0) return;
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('postgres did not start');
}

function delayProxy(targetPort, oneWayMs) {
  return new Promise((resolve) => {
    const server = net.createServer((c) => {
      const u = net.connect(targetPort, '127.0.0.1');
      const pipe = (a, b) => a.on('data', (d) => setTimeout(() => b.write(d), oneWayMs));
      pipe(c, u);
      pipe(u, c);
      c.on('close', () => u.destroy());
      u.on('close', () => c.destroy());
      c.on('error', () => u.destroy());
      u.on('error', () => c.destroy());
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const env = { ...process.env, [ROLE_CANARY_ENV]: password };
for (const r of [
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
  'agentdb_migrator',
])
  env[`AGENTDB_PASSWORD_${r}`] = password;

const ids = Object.fromEntries(
  [
    'tenant',
    'principalA',
    'principalWorker',
    'publisher',
    'definition',
    'version',
    'installation',
    'pool',
    'worker',
    'case',
  ].map((k) => [k, randomUUID()]),
);

async function setup() {
  await startPg();
  const su = new pg.Client({
    host: '127.0.0.1',
    port: PORT,
    user: 'agentdb_local',
    password,
    database: 'agentdb',
  });
  await su.connect();
  for (const sql of provisionRoleStatements(env)) await su.query(sql);
  await su.query('CREATE SCHEMA IF NOT EXISTS bench');
  await su.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA bench');
  for (const sql of databaseHardenStatements()) await su.query(sql);
  await su.end();
  await runCoreMigrations(root, {
    host: '127.0.0.1',
    port: PORT,
    user: 'agentdb_migrator',
    password,
    database: 'agentdb',
  });
  // --patch FILE: candidate SQL applied as the bootstrap superuser after migrations (A/B only).
  for (const file of argv.flatMap((a, i) => (a === '--patch' ? [argv[i + 1]] : []))) {
    const su2 = new pg.Client({
      host: '127.0.0.1',
      port: PORT,
      user: 'agentdb_local',
      password,
      database: 'agentdb',
    });
    await su2.connect();
    await su2.query(readFileSync(file, 'utf8'));
    await su2.end();
  }
  const admin = new pg.Client({
    host: '127.0.0.1',
    port: PORT,
    user: 'agentdb_migrator',
    password,
    database: 'agentdb',
  });
  await admin.connect();
  const q = (sql, p) => admin.query(sql, p);
  await q('BEGIN');
  await q("SELECT set_config('agentdb.scope', 'platform', true)");
  await q(
    `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'bench', 'Bench')`,
    [ids.tenant],
  );
  await q(
    `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1,'service','A'),($2,'service','W')`,
    [ids.principalA, ids.principalWorker],
  );
  await q(
    `INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES ($1,$2,'member')`,
    [ids.tenant, ids.principalA],
  );
  await q(`INSERT INTO core.cases (tenant_id, case_id, title) VALUES ($1,$2,'Bench')`, [
    ids.tenant,
    ids.case,
  ]);
  await q(
    `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1,$2,'pub','Pub')`,
    [ids.tenant, ids.publisher],
  );
  await q(
    `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name) VALUES ($1,$2,$3,'def','Def')`,
    [ids.tenant, ids.definition, ids.publisher],
  );
  await q(
    `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version) VALUES ($1,$2,$3,'1.0.0')`,
    [ids.tenant, ids.version, ids.definition],
  );
  await q(
    `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id) VALUES ($1,$2,$3,$4,$5)`,
    [ids.tenant, ids.installation, ids.definition, ids.version, ids.principalA],
  );
  await q(
    `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1,$2,'pool','Pool')`,
    [ids.tenant, ids.pool],
  );
  await q(
    `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id) VALUES ($1,$2,$3,$4)`,
    [ids.tenant, ids.definition, ids.installation, ids.pool],
  );
  await q(
    `INSERT INTO core.pool_workers (tenant_id, worker_id, pool_id, principal_id, worker_name, token_sha256) VALUES ($1,$2,$3,$4,'w',$5)`,
    [
      ids.tenant,
      ids.worker,
      ids.pool,
      ids.principalWorker,
      createHash('sha256').update('bench').digest(),
    ],
  );
  await q(
    `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, state)
           SELECT $1, gen_random_uuid(), $2, $3, 'work', $4, 'ready' FROM generate_series(1, $5)`,
    [ids.tenant, ids.definition, ids.installation, ids.case, JOBS],
  );
  await q('COMMIT');
  await q('VACUUM ANALYZE core.queue');
  await admin.end();
}

const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))];

async function main() {
  await setup();
  let port = PORT;
  let proxy;
  if (RTT > 0) {
    proxy = await delayProxy(PORT, RTT / 2);
    port = proxy.address().port;
  }
  const pool = new pg.Pool({
    host: '127.0.0.1',
    port,
    user: 'agentdb_api',
    password,
    database: 'agentdb',
    max: Math.max(WORKERS, 1),
    options: '-c search_path=core,pg_catalog',
    ...(PIPELINE ? { pipeline: true } : {}),
  });
  let statements = 0;
  pool.on('connect', (c) => {
    const o = c.query.bind(c);
    c.query = (...a) => {
      statements += 1;
      return o(...a);
    };
  });
  const stat = new pg.Client({
    host: '127.0.0.1',
    port: PORT,
    user: 'agentdb_local',
    password,
    database: 'agentdb',
  });
  await stat.connect();
  const snap = async () =>
    (
      await stat.query(`SELECT txid_current_if_assigned() IS NULL AS x,
      pg_current_wal_lsn()::text AS lsn, (SELECT xact_commit FROM pg_stat_database WHERE datname='agentdb') AS commits,
      txid_snapshot_xmax(txid_current_snapshot())::text AS xmax`)
    ).rows[0];
  await stat.query('SELECT bench.pg_stat_statements_reset()');
  const identity = {
    scope: 'worker',
    tenantId: ids.tenant,
    principalId: ids.principalWorker,
    workerId: ids.worker,
    workerPoolId: ids.pool,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  };
  const claimLat = [];
  const doneLat = [];
  const jobLat = [];
  let done = 0;
  let empty = 0;
  let errors = 0;
  // Wait-event sampler: every 20 ms, what each active runtime backend is doing.
  const waits = new Map();
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const r =
        await stat.query(`SELECT coalesce(wait_event_type || ':' || wait_event, 'CPU') AS w, left(regexp_replace(query, '\\s+', ' ', 'g'), 60) AS q
        FROM pg_stat_activity WHERE usename = 'agentdb_api' AND state = 'active'`);
      for (const row of r.rows) {
        const k = `${row.w} | ${row.q}`;
        waits.set(k, (waits.get(k) ?? 0) + 1);
      }
      await new Promise((res) => setTimeout(res, 20));
    }
  })();
  const s0 = await snap();
  const cpu0 = cgroupCpuUsec();
  const t0 = performance.now();
  async function worker() {
    while (done + WORKERS <= JOBS + WORKERS) {
      const a = performance.now();
      let claim;
      try {
        claim = await claimQueueWork(pool, identity, ids.pool, randomUUID());
      } catch (e) {
        errors += 1;
        if (errors < 5) console.error(e.message);
        continue;
      }
      const b = performance.now();
      if (!claim) {
        empty += 1;
        return;
      }
      try {
        await mutateQueueDelivery(
          pool,
          { ...identity, attemptId: claim.attemptId, attemptToken: claim.token },
          'complete',
          claim.attemptId,
          { generation: claim.generation, resultSha256: 'a'.repeat(64) },
          randomUUID(),
        );
      } catch (e) {
        errors += 1;
        if (errors < 5) console.error(e.message);
        continue;
      }
      const c = performance.now();
      claimLat.push(b - a);
      doneLat.push(c - b);
      jobLat.push(c - a);
      done += 1;
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  const secs = (performance.now() - t0) / 1000;
  sampling = false;
  await sampler;
  const cpu1 = cgroupCpuUsec();
  const s1 = await snap();
  const walBytes = Number(
    (await stat.query('SELECT pg_wal_lsn_diff($1,$2) AS d', [s1.lsn, s0.lsn])).rows[0].d,
  );
  const top = (
    await stat.query(`SELECT calls, round(total_exec_time::numeric,1) AS ms, round((total_exec_time/calls)::numeric,3) AS mean_ms,
      left(regexp_replace(query, '\\s+', ' ', 'g'), 90) AS q FROM bench.pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname='agentdb')
      ORDER BY total_exec_time DESC LIMIT 25`)
  ).rows;
  [claimLat, doneLat, jobLat].forEach((x) => x.sort((m, n) => m - n));
  const result = {
    workers: WORKERS,
    jobs: done,
    pipeline: PIPELINE,
    addedRttMs: RTT,
    seconds: +secs.toFixed(2),
    jobsPerSec: +(done / secs).toFixed(1),
    errors,
    emptyClaims: empty,
    claimMs: {
      p50: +pct(claimLat, 50).toFixed(2),
      p95: +pct(claimLat, 95).toFixed(2),
      p99: +pct(claimLat, 99).toFixed(2),
    },
    completeMs: {
      p50: +pct(doneLat, 50).toFixed(2),
      p95: +pct(doneLat, 95).toFixed(2),
      p99: +pct(doneLat, 99).toFixed(2),
    },
    jobMs: {
      p50: +pct(jobLat, 50).toFixed(2),
      p95: +pct(jobLat, 95).toFixed(2),
      p99: +pct(jobLat, 99).toFixed(2),
    },
    pgCpuMsPerJob: +((cpu1 - cpu0) / 1000 / done).toFixed(3),
    pgCores: +((cpu1 - cpu0) / 1e6 / secs).toFixed(2),
    xidsPerJob: +((Number(s1.xmax) - Number(s0.xmax)) / done).toFixed(2),
    commitsPerJob: +((Number(s1.commits) - Number(s0.commits)) / done).toFixed(2),
    walBytesPerJob: Math.round(walBytes / done),
    driverStatementsPerJob: +(statements / done).toFixed(2),
  };
  console.log(JSON.stringify(result, null, 2));
  if (flag('statements')) console.table(top);
  if (flag('waits')) {
    const total = [...waits.values()].reduce((a, b) => a + b, 0);
    console.table(
      [...waits.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([k, n]) => ({ share: `${((100 * n) / total).toFixed(1)}%`, sample: k })),
    );
  }
  await pool.end();
  await stat.end();
  proxy?.close();
  if (!flag('keep')) spawnSync('docker', ['rm', '-f', NAME]);
}
main().catch((e) => {
  console.error(e);
  spawnSync('docker', ['rm', '-f', NAME]);
  process.exit(1);
});
