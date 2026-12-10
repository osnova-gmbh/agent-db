#!/usr/bin/env node
// Whole-flow messaging load test: HTTP admission through the real AgentDB message host
// and API, the outbox, claim by the real batched dispatcher, delivery through the fixture
// adapter, settlement. Reports per concurrency level: admitted/s, delivered/s, admission
// and end-to-end latency (p50/p95), PostgreSQL and host CPU, top statements, wait events
// and lock waits.
//
// Local (disposable stack from stack.mjs):
//   node scripts/message-load/stack.mjs up --callers 4
//   node scripts/message-load/run.mjs --ladder 4,16,64 --step-ms 20000 --out .message-load/before
//
// Against an already running message host (pilot VM; see docs/agent-messaging.md,
// "Load testing the batched outbox"):
//   node scripts/message-load/run.mjs --base http://127.0.0.1:8081 --tokens tokens.json \
//     --recipient <id> --operation <op> --input '{"...":"..."}' \
//     --admin-url postgres://... --pg-cpu docker:hndb-container --out results/pilot
//   tokens.json: [{"token":"<AgentDB API bearer>"}, ...] one entry per caller.
//
// Every message is new (random messageId) and expires 290 s after it is sent.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  activeSessions,
  connectAdmin,
  percentile,
  pgCpuReader,
  processCpu,
  resetStatements,
  sampleActivity,
  topStatements,
} from './profile-lib.mjs';
import { DESTINATION, ISSUER, RECIPIENT, repoRoot, stateDir } from './stack.mjs';

const { values: args } = parseArgs({
  options: {
    name: { type: 'string', default: 'agentdb-load' },
    ladder: { type: 'string', default: '4,16,64' },
    'step-ms': { type: 'string', default: '20000' },
    'warmup-ms': { type: 'string', default: '3000' },
    out: { type: 'string', default: '' },
    label: { type: 'string', default: '' },
    // Batching settings of the pilot test (2026-12-10) unless overridden.
    batching: {
      type: 'string',
      default: JSON.stringify({
        enabled: true,
        admitWindowMs: 2,
        admitBatch: 128,
        claimBatch: 64,
        inflightPerCaller: 64,
        inflightTotal: 256,
        inflightPerRecipient: 64,
      }),
    },
    'max-pending': { type: 'string', default: '100000' },
    'max-admissions': { type: 'string', default: '64' },
    // Existing deployment mode.
    base: { type: 'string' },
    tokens: { type: 'string' },
    recipient: { type: 'string' },
    operation: { type: 'string', default: 'echo.v1' },
    input: { type: 'string', default: '{"text":"load"}' },
    'admin-url': { type: 'string' },
    'pg-cpu': { type: 'string' },
    'fixture-url': { type: 'string' },
    'host-pid': { type: 'string' },
  },
});

const stepMs = Number(args['step-ms']);
const warmupMs = Number(args['warmup-ms']);
const ladder = args.ladder.split(',').map(Number);
const external = args.base !== undefined;
const outDir = args.out || join(stateDir(args.name), 'results', new Date().toISOString().replace(/[:.]/g, '-'));

/**
 * The API checks its object store at startup (HeadBucket). Messaging never stores
 * artifacts, so a loopback stub that answers 200 stands in for it.
 */
async function startObjectStoreStub() {
  const server = http.createServer((req, res) => {
    res.writeHead(req.method === 'HEAD' ? 200 : 501).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

async function startLocalHost(stack) {
  const dir = stateDir(stack.name);
  const objectStore = await startObjectStoreStub();
  const apiPort = 18000 + Math.floor(Math.random() * 900);
  const fixturePort = apiPort + 1000;
  const metricsPort = apiPort + 2000;
  const config = {
    adapterModule: join(repoRoot, 'scripts/message-load/fixture-adapter.mjs'),
    retentionDays: 1,
    nativeLimits: {
      maxConcurrentAdmissions: Number(args['max-admissions']),
      admissionTimeoutMs: 10000,
      maxPayloadBytes: 16384,
      maxPendingPerCaller: 20,
      maxTtlSeconds: 300,
      maxPageSize: 20,
    },
    externalLimits: {
      maxConcurrentAdmissions: Number(args['max-admissions']),
      admissionTimeoutMs: 10000,
      retryLimit: 3,
      retryDelaySeconds: 30,
      timeoutMs: 10000,
      maxTtlSeconds: 300,
      maxPayloadBytes: 16384,
      maxPending: Number(args['max-pending']),
    },
    deliveryPrincipals: stack.identities.map((i) => ({
      tenantId: i.tenantId,
      principalId: i.principalId,
    })),
    concurrency: 4,
    pollIntervalMs: 1000,
    metricsPort,
    batching: JSON.parse(args.batching),
  };
  const configFile = join(dir, 'message-host.json');
  await writeFile(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    AGENTDB_MESSAGE_HOST_CONFIG: configFile,
    // Test identity tokens: a disposable harness database only. Messaging deployments
    // run in production mode with OIDC; authentication is not on the measured path.
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_TEST_IDENTITY_TOKENS: stack.identities
      .map((i) => `${i.token}:${ISSUER}:${i.subject}`)
      .join(','),
    AGENTDB_OIDC_ISSUER: 'https://idp.load.invalid',
    AGENTDB_OIDC_AUDIENCE: 'agentdb',
    AGENTDB_OIDC_ALGORITHMS: 'ES256',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.load.invalid/jwks',
    AGENTDB_PG_HOST: stack.connection.host,
    POSTGRES_HOST_PORT: String(stack.connection.port),
    POSTGRES_DB: stack.connection.database,
    AGENTDB_ROLE_CANARY: stack.canary,
    AGENTDB_PASSWORD_agentdb_api: stack.canary,
    AGENTDB_PASSWORD_agentdb_queue_api: stack.canary,
    AGENTDB_API_HOST: '127.0.0.1',
    AGENTDB_API_PRODUCT_PORT: String(apiPort),
    AGENTDB_API_PROBE_PORT: String(apiPort + 3000),
    AGENTDB_WORKER_CREDENTIAL: 'load-worker-credential-unused',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'load-provider-callback-unused',
    AGENTDB_OBJECT_STORE_ENDPOINT: `http://127.0.0.1:${objectStore.address().port}`,
    AGENTDB_OBJECT_STORE_BUCKET: 'unused',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'unused',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'unused',
    LOAD_FIXTURE_PORT: String(fixturePort),
    LOAD_FIXTURE_RECIPIENT: RECIPIENT,
    LOAD_FIXTURE_DESTINATION: DESTINATION,
  };
  // Kept for re-running the host by hand (mode 0600, disposable credentials only).
  await writeFile(join(dir, 'message-host.env.json'), JSON.stringify(env, null, 2), { mode: 0o600 });
  const child = spawn(
    process.execPath,
    [
      join(repoRoot, 'services/agentdb/dist/message-host.js'),
      join(repoRoot, 'services/agentdb/dist/configured-message-host.js'),
    ],
    { env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const errors = new Map();
  let stderrTail = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-4000);
    for (const line of chunk.split('\n')) {
      if (!line.includes('host_error') && !line.includes('startup_failed')) continue;
      try {
        const record = JSON.parse(line);
        const key = record.error_class ?? record.msg;
        errors.set(key, (errors.get(key) ?? 0) + 1);
      } catch {
        /* partial line */
      }
    }
  });
  await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.includes('"status":"ready"')) resolve();
    });
    child.once('exit', (code) => reject(new Error(`message host exited ${code}: ${stderrTail}`)));
    setTimeout(() => reject(new Error('message host not ready: ' + stderrTail)), 60000);
  });
  return {
    base: `http://127.0.0.1:${apiPort}`,
    fixture: `http://127.0.0.1:${fixturePort}`,
    pid: child.pid,
    errors,
    config,
    async stop() {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
      objectStore.close();
    },
  };
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 4096 });
function post(base, path, token, body) {
  const url = new URL(path, base);
  const data = JSON.stringify(body);
  return new Promise((resolve) => {
    const req = http.request(
      url,
      {
        method: 'POST',
        agent,
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(data),
        },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', () => resolve(0));
    req.end(data);
  });
}

async function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, { agent }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve(JSON.parse(body)));
      })
      .on('error', reject);
  });
}

async function resetFixture(fixture) {
  await new Promise((resolve) => {
    const req = http.request(new URL('/reset', fixture), { method: 'POST', agent }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.end();
  });
}

/** Closed loop: `concurrency` clients, spread round-robin over the callers. */
async function load(target, concurrency, durationMs) {
  const sent = new Map();
  const admitLatency = [];
  const statuses = {};
  const deadline = Date.now() + durationMs;
  const input = JSON.parse(args.input);
  await Promise.all(
    Array.from({ length: concurrency }, async (_, n) => {
      const token = target.tokens[n % target.tokens.length];
      while (Date.now() < deadline) {
        const messageId = randomUUID();
        const started = Date.now();
        const t0 = performance.now();
        const status = await post(target.base, '/v1/messages', token, {
          recipientId: target.recipient,
          messageId,
          operation: target.operation,
          input,
          expiresAt: new Date(started + 290_000).toISOString(),
        });
        statuses[status] = (statuses[status] ?? 0) + 1;
        if (status === 202) {
          admitLatency.push(performance.now() - t0);
          sent.set(messageId, started);
        } else if (status === 429 || status === 503 || status === 0)
          await new Promise((r) => setTimeout(r, 50));
      }
    }),
  );
  return { sent, admitLatency, statuses };
}

async function measureLevel(target, admin, cpu, concurrency) {
  if (target.fixture) await resetFixture(target.fixture);
  // Warm-up at this level, not measured.
  if (warmupMs > 0) await load(target, concurrency, warmupMs);
  await resetStatements(admin);
  const sampler = sampleActivity(admin);
  const cpu0 = await cpu();
  const host0 = target.pid ? await processCpu(target.pid) : 0;
  const t0 = Date.now();
  const result = await load(target, concurrency, stepMs);
  const t1 = Date.now();
  const cpu1 = await cpu();
  const host1 = target.pid ? await processCpu(target.pid) : 0;
  const activity = await sampler.stop();
  const statements = await topStatements(admin, 15);
  // Drain: wait until every admitted message reached the recipient (bounded).
  let deliveries = {};
  const drainUntil = Date.now() + 60_000;
  for (;;) {
    deliveries = target.fixture ? (await getJson(new URL('/deliveries', target.fixture))).delivered : {};
    const done = [...result.sent.keys()].every((id) => deliveries[id] !== undefined);
    if (done || Date.now() > drainUntil || !target.fixture) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const windowSeconds = (t1 - t0) / 1000;
  let deliveredInWindow = 0;
  for (const at of Object.values(deliveries)) if (at >= t0 && at <= t1) deliveredInWindow++;
  const e2e = [];
  let undelivered = 0;
  for (const [id, started] of result.sent) {
    const at = deliveries[id];
    if (at === undefined) undelivered++;
    else e2e.push(at - started);
  }
  e2e.sort((a, b) => a - b);
  result.admitLatency.sort((a, b) => a - b);
  const round = (n, d = 1) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
  return {
    concurrency,
    windowSeconds,
    statuses: result.statuses,
    admittedPerSecond: round(result.sent.size / windowSeconds),
    deliveredPerSecond: target.fixture ? round(deliveredInWindow / windowSeconds) : null,
    undelivered,
    admitMs: {
      p50: round(percentile(result.admitLatency, 50)),
      p95: round(percentile(result.admitLatency, 95)),
    },
    endToEndMs: { p50: round(percentile(e2e, 50)), p95: round(percentile(e2e, 95)) },
    postgresCores: round((cpu1 - cpu0) / windowSeconds, 2),
    postgresCpuMsPerDelivered:
      deliveredInWindow > 0 ? round(((cpu1 - cpu0) * 1000) / deliveredInWindow, 2) : null,
    hostCores: target.pid ? round((host1 - host0) / windowSeconds, 2) : null,
    activeSessions: activeSessions(activity),
    lockWaits: activity.locks,
    waitsByStatement: activity.statements,
    samples: activity.samples,
    topStatements: statements,
  };
}

function markdown(results, meta) {
  const lines = [
    `# Whole-flow messaging load: ${meta.label || 'run'}`,
    '',
    `${meta.started} · ${meta.mode} · step ${stepMs / 1000}s · batching ${JSON.stringify(meta.batching)}`,
    '',
    '| clients | admitted/s | delivered/s | admit p50/p95 ms | e2e p50/p95 ms | PG cores | PG CPU ms/msg | host cores | non-202 |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const r of results) {
    const non = Object.entries(r.statuses)
      .filter(([s]) => s !== '202')
      .map(([s, n]) => `${s}:${n}`)
      .join(' ');
    lines.push(
      `| ${r.concurrency} | ${r.admittedPerSecond} | ${r.deliveredPerSecond ?? '-'} | ${r.admitMs.p50}/${r.admitMs.p95} | ${r.endToEndMs.p50}/${r.endToEndMs.p95} | ${r.postgresCores} | ${r.postgresCpuMsPerDelivered ?? '-'} | ${r.hostCores ?? '-'} | ${non || '-'} |`,
    );
  }
  for (const r of results) {
    lines.push('', `## ${r.concurrency} clients`, '', 'Average active backends by wait event:', '');
    lines.push(
      Object.entries(r.activeSessions)
        .slice(0, 10)
        .map(([k, v]) => `\`${k}\` ${v}`)
        .join(' · ') || '-',
    );
    if (Object.keys(r.lockWaits).length)
      lines.push(
        '',
        'Ungranted locks (samples): ' +
          Object.entries(r.lockWaits)
            .slice(0, 8)
            .map(([k, v]) => `\`${k}\` ${v}`)
            .join(' · '),
      );
    lines.push('', '| statement | calls | mean ms | total ms |', '| --- | ---: | ---: | ---: |');
    for (const s of r.topStatements.slice(0, 10))
      lines.push(
        `| \`${s.query.slice(0, 110).replaceAll('|', '\\|')}\` | ${s.calls} | ${s.mean_ms} | ${s.total_ms} |`,
      );
  }
  return lines.join('\n') + '\n';
}

async function main() {
  let host;
  let target;
  let admin;
  let cpu;
  const meta = { started: new Date().toISOString(), label: args.label, batching: JSON.parse(args.batching) };
  if (external) {
    if (!args.tokens || !args.recipient || !args['admin-url'] || !args['pg-cpu'])
      throw new Error('--base needs --tokens, --recipient, --admin-url and --pg-cpu');
    const tokens = JSON.parse(await readFile(args.tokens, 'utf8')).map((t) => t.token);
    target = {
      base: args.base,
      tokens,
      recipient: args.recipient,
      operation: args.operation,
      fixture: args['fixture-url'],
      pid: args['host-pid'] ? Number(args['host-pid']) : undefined,
    };
    admin = await connectAdmin({ connectionString: args['admin-url'] });
    cpu = pgCpuReader(args['pg-cpu']);
    meta.mode = 'existing host ' + args.base;
  } else {
    const stack = JSON.parse(await readFile(join(stateDir(args.name), 'stack.json'), 'utf8'));
    host = await startLocalHost(stack);
    target = {
      base: host.base,
      tokens: stack.identities.map((i) => i.token),
      recipient: RECIPIENT,
      operation: 'echo.v1',
      fixture: host.fixture,
      pid: host.pid,
    };
    admin = await connectAdmin(stack.admin);
    cpu = pgCpuReader(`docker:${stack.container}`);
    meta.mode = `local stack ${stack.name}, ${stack.identities.length} callers`;
  }
  const results = [];
  try {
    for (const level of ladder) {
      const r = await measureLevel(target, admin, cpu, level);
      results.push(r);
      process.stdout.write(
        `clients=${level} admitted/s=${r.admittedPerSecond} delivered/s=${r.deliveredPerSecond} e2e p50/p95=${r.endToEndMs.p50}/${r.endToEndMs.p95}ms PG cores=${r.postgresCores} host cores=${r.hostCores}\n`,
      );
    }
  } finally {
    await host?.stop();
    await admin.client.end();
  }
  if (host) meta.hostErrors = Object.fromEntries(host.errors);
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'whole-flow.json'), JSON.stringify({ meta, results }, null, 2));
  await writeFile(join(outDir, 'whole-flow.md'), markdown(results, meta));
  process.stdout.write(`results in ${outDir}\n`);
  if (meta.hostErrors && Object.keys(meta.hostErrors).length)
    process.stdout.write(`host errors: ${JSON.stringify(meta.hostErrors)}\n`);
}

await main();
