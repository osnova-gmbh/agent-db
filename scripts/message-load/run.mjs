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
// Against an already running message host (pilot VM; see docs/integration.md#addressed-messaging,
// "Load testing the batched outbox"):
//   node scripts/message-load/run.mjs --base http://127.0.0.1:8081 --tokens tokens.json \
//     --recipient <id> --operation <op> --input '{"...":"..."}' \
//     --admin-url postgres://... --pg-cpu docker:agentdb-db-1 --out results/pilot
//   tokens.json: one {token, tenantId, principalId, recipientId, signingKeyFile, recipientKey} per caller.
//
// Through the cogit-core gateway (A2A in, cogit-core adapter and peer child out to the
// echo-peer-fixture recipient; see cogit.mjs for the build steps):
//   node scripts/message-load/run.mjs --cogit-core ../cogit-core --cogit-bin /tmp/cogit-bin \
//     --tokens tokens.json --ladder 4,16,64 --out .message-load/gateway
// Delivered/s and end-to-end latency then come from the outbox itself: rows settled
// 'accepted' within the window, latency from the row's admission to its settlement.
//
// Every message is new (random messageId) and expires 290 s after it is sent.
import { fixtureSenders, loadSenders, sealLoadMessage } from './encryption.mjs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { appendFile, mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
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
import {
  COGIT_OPERATION,
  COGIT_RECIPIENT,
  a2aSendBody,
  prepareCogitDelivery,
  startCogitGateway,
} from './cogit.mjs';
import { startTlsProxy } from './tls-proxy.mjs';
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
    // Read the database's CPU over ssh (a JSON array or a space-separated command with the
    // key and host), for a load generator that runs off the database box.
    'pg-cpu-ssh': { type: 'string' },
    'fixture-url': { type: 'string' },
    'host-pid': { type: 'string' },
    // Count deliveries from the outbox (message_outbound) instead of a fixture recipient.
    'db-deliveries': { type: 'boolean', default: false },
    // cogit-core gateway path.
    'cogit-core': { type: 'string' },
    'cogit-bin': { type: 'string' },
    'echo-delay-ms': { type: 'string', default: '0' },
    // The gateway's requestLog setting (cogit-core #247): "all" logs every request at INFO
    // (the gateway's default), "problems" only status >= 400. Omitted: the gateway default.
    'gateway-request-log': { type: 'string' },
    // Existing deployment mode through the cogit-core gateway (the pilot's :443 proxy routes
    // only the gateway's /agents/ and /mcp paths): send A2A message:send with gateway caller
    // tokens instead of POST /v1/messages with AgentDB tokens. --recipient is the gateway's
    // recipient id; deliveries are still read from the outbox (--db-deliveries).
    a2a: { type: 'boolean', default: false },
    'a2a-profile': { type: 'string', default: 'urn:cogit:agent-messaging:durable-submission:v1' },
    // Open loop: a fixed arrival rate (messages/s, comma list = ladder) instead of a fixed
    // number of closed-loop clients. Latency is measured from the scheduled send time, so a
    // slow system shows up as latency (and as `dropped` once --max-inflight is reached)
    // instead of silently lowering the offered load.
    rate: { type: 'string' },
    'max-inflight': { type: 'string', default: '2000' },
    // Refuse to run with fewer caller tokens than this (the pilot test uses 50 or more).
    'min-callers': { type: 'string', default: '0' },
    // TLS: PEM file with the certificate authority (or the self-signed certificate) that
    // signs the proxy's certificate. Certificate verification is never switched off.
    ca: { type: 'string' },
    // Local stack only: put a TLS-terminating proxy (tls-proxy.mjs) in front of the host and
    // drive the load through it with its own certificate as --ca.
    'tls-local': { type: 'boolean', default: false },
    // Local stack only: start the host (and the TLS proxy with --tls-local), write
    // <out>/serve.json (mode 0600: base URL, CA file, tokens file, admin URL) and wait for
    // SIGTERM, so a second run.mjs can drive it in --base mode exactly like the pilot.
    serve: { type: 'boolean', default: false },
    // Soak: run the first ladder entry (or rate) for this long, as one measured interval of
    // --interval-ms after another. Every interval is appended to <out>/soak.jsonl as it ends.
    'soak-ms': { type: 'string', default: '0' },
    'interval-ms': { type: 'string', default: '300000' },
  },
});

let stepMs = Number(args['step-ms']);
let warmupMs = Number(args['warmup-ms']);
const openLoop = args.rate !== undefined;
const ladder = (openLoop ? args.rate : args.ladder).split(',').map(Number);
const soakMs = Number(args['soak-ms']);
const intervalMs = Number(args['interval-ms']);
let httpsAgent;
const external = args.base !== undefined;
const outDir =
  args.out || join(stateDir(args.name), 'results', new Date().toISOString().replace(/[:.]/g, '-'));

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

async function startLocalHost(stack, delivery = {}) {
  const dir = stateDir(stack.name);
  const objectStore = await startObjectStoreStub();
  const apiPort = 18000 + Math.floor(Math.random() * 900);
  const fixturePort = apiPort + 1000;
  const metricsPort = apiPort + 2000;
  const config = {
    adapterModule:
      delivery.adapterModule ?? join(repoRoot, 'scripts/message-load/fixture-adapter.mjs'),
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
  const senders = fixtureSenders(stack.identities, RECIPIENT);
  const pinsFile = join(dir, 'fixture-public-keys.json');
  await writeFile(pinsFile, JSON.stringify(senders.pins), { mode: 0o600 });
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
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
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
    LOAD_FIXTURE_PINS: pinsFile,
    LOAD_FIXTURE_PORT: String(fixturePort),
    LOAD_FIXTURE_RECIPIENT: RECIPIENT,
    LOAD_FIXTURE_DESTINATION: DESTINATION,
    ...delivery.env,
  };
  // Kept for re-running the host by hand (mode 0600, disposable credentials only).
  await writeFile(join(dir, 'message-host.env.json'), JSON.stringify(env, null, 2), {
    mode: 0o600,
  });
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
  let pendingLine = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-4000);
    // Only complete lines are parsed; the rest waits for the next chunk.
    const lines = (pendingLine + chunk).split('\n');
    pendingLine = lines.pop();
    for (const line of lines) {
      if (!line.includes('host_error') && !line.includes('startup_failed')) continue;
      let key;
      try {
        const record = JSON.parse(line);
        key = record.error_class ?? record.msg;
      } catch (error) {
        key = `unparsed host log line (${error.message})`;
      }
      errors.set(key, (errors.get(key) ?? 0) + 1);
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
    senders: senders.senders,
    fixture: delivery.adapterModule ? undefined : `http://127.0.0.1:${fixturePort}`,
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
function post(base, path, token, body, extraHeaders = {}) {
  const url = new URL(path, base);
  const data = JSON.stringify(body);
  const secure = url.protocol === 'https:';
  return new Promise((resolve) => {
    const req = (secure ? https : http).request(
      url,
      {
        method: 'POST',
        agent: secure ? httpsAgent : agent,
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(data),
          ...extraHeaders,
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

/**
 * Cumulative CPU seconds of the other processes on the path: cogit-message-peer children
 * and the echo recipient (by command name; Linux truncates it to 15 characters), and this
 * load generator itself.
 */
async function componentCpu(target) {
  const usage = process.cpuUsage();
  const out = { loadgen: (usage.user + usage.system) / 1e6 };
  if (target.gatewayPid) {
    out.peer = await processCpu((comm) => comm === 'cogit-message-p');
    out.recipient = await processCpu((comm) => comm === 'echo-peer-fixtu');
  }
  return out;
}

function sendOne(target, token, messageId, expiresAt, input) {
  const wire = sealLoadMessage(target, token, messageId, expiresAt, input);
  return target.a2a
    ? post(
        target.base,
        `/agents/${encodeURIComponent(target.recipient)}/message:send`,
        token,
        a2aSendBody(wire),
        { 'a2a-extensions': target.a2a.profile },
      )
    : post(target.base, '/v1/messages', token, wire);
}

/** Closed loop: `concurrency` clients, spread round-robin over the callers. */
async function closedLoad(target, concurrency, durationMs) {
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
        const expiresAt = new Date(started + 290_000).toISOString();
        const status = await sendOne(target, token, messageId, expiresAt, input);
        statuses[status] = (statuses[status] ?? 0) + 1;
        if (status >= 200 && status < 300) {
          admitLatency.push(performance.now() - t0);
          sent.set(messageId, started);
        } else if (status === 429 || status === 503 || status === 0)
          await new Promise((r) => setTimeout(r, 50));
      }
    }),
  );
  return { sent, admitLatency, statuses, dropped: 0 };
}

/**
 * Open loop: one message every 1/rate seconds, on schedule, whatever the system does.
 * Latency and the recorded send time are the scheduled ones. When --max-inflight requests
 * are already open the arrival is dropped and counted: the system could not keep up.
 */
async function openLoad(target, rate, durationMs) {
  const sent = new Map();
  const admitLatency = [];
  const statuses = {};
  const input = JSON.parse(args.input);
  const maxInflight = Number(args['max-inflight']);
  const total = Math.floor((rate * durationMs) / 1000);
  const wall0 = Date.now();
  const t0 = performance.now();
  const open = new Set();
  let dropped = 0;
  for (let i = 0; i < total; i++) {
    const offset = (i * 1000) / rate;
    const wait = t0 + offset - performance.now();
    if (wait > 1) await new Promise((r) => setTimeout(r, wait));
    if (open.size >= maxInflight) {
      dropped++;
      continue;
    }
    const messageId = randomUUID();
    const started = wall0 + offset;
    const scheduled = t0 + offset;
    const request = sendOne(
      target,
      target.tokens[i % target.tokens.length],
      messageId,
      new Date(started + 290_000).toISOString(),
      input,
    ).then((status) => {
      statuses[status] = (statuses[status] ?? 0) + 1;
      if (status >= 200 && status < 300) {
        admitLatency.push(performance.now() - scheduled);
        sent.set(messageId, started);
      }
      open.delete(request);
    });
    open.add(request);
  }
  await Promise.all(open);
  return { sent, admitLatency, statuses, dropped };
}

function load(target, level, durationMs) {
  return openLoop ? openLoad(target, level, durationMs) : closedLoad(target, level, durationMs);
}

async function measureLevel(target, admin, cpu, concurrency) {
  if (target.fixture) await resetFixture(target.fixture);
  // Warm-up at this level, not measured.
  if (warmupMs > 0) await load(target, concurrency, warmupMs);
  await resetStatements(admin);
  const sampler = sampleActivity(admin);
  const cpu0 = await cpu();
  const host0 = target.pid ? await processCpu(target.pid) : 0;
  const gw0 = target.gatewayPid ? await processCpu(target.gatewayPid) : 0;
  const parts0 = await componentCpu(target);
  const t0 = Date.now();
  const result = await load(target, concurrency, stepMs);
  const t1 = Date.now();
  const cpu1 = await cpu();
  const host1 = target.pid ? await processCpu(target.pid) : 0;
  const gw1 = target.gatewayPid ? await processCpu(target.gatewayPid) : 0;
  const parts1 = await componentCpu(target);
  const components = Object.fromEntries(
    Object.keys(parts1).map((k) => [
      k,
      Math.round(((parts1[k] - parts0[k]) * 100) / ((t1 - t0) / 1000)) / 100,
    ]),
  );
  const activity = await sampler.stop();
  const statements = await topStatements(admin, 15);
  if (!target.fixture)
    return finishFromOutbox(target, admin, concurrency, result, activity, statements, t0, t1, {
      cpu0,
      cpu1,
      host0,
      host1,
      gw0,
      gw1,
      components,
    });
  // Drain: wait until every admitted message reached the recipient (bounded).
  let deliveries = {};
  const drainUntil = Date.now() + 60_000;
  for (;;) {
    deliveries = target.fixture
      ? (await getJson(new URL('/deliveries', target.fixture))).delivered
      : {};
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
    dropped: result.dropped,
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
    componentCores: components,
    activeSessions: activeSessions(activity),
    lockWaits: activity.locks,
    waitsByStatement: activity.statements,
    samples: activity.samples,
    topStatements: statements,
  };
}

/**
 * Deliveries read from the outbox: rows of the run's tenant settled 'accepted' inside
 * the window, and the admission-to-settlement latency of the rows admitted in it.
 * The trigger on message_outbound stamps updated_at at every change and forbids
 * changes after settlement, so updated_at of an accepted row is its settlement time.
 */
async function finishFromOutbox(
  target,
  admin,
  concurrency,
  result,
  activity,
  statements,
  t0,
  t1,
  used,
) {
  const { cpu0, cpu1, host0, host1, gw0, gw1, components } = used;
  const from = new Date(t0);
  const to = new Date(t1);
  const scope = 'recipient_id=$3 AND ($4::uuid IS NULL OR tenant_id=$4)';
  const drainUntil = Date.now() + 60_000;
  let pending = 0;
  for (;;) {
    const { rows } = await admin.client.query(
      `SELECT count(*)::int AS n FROM core.message_outbound WHERE ${scope} AND created_at BETWEEN $1 AND $2 AND outcome='pending'`,
      [from, to, target.recipient, target.tenantId ?? null],
    );
    pending = rows[0].n;
    if (pending === 0 || Date.now() > drainUntil) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const { rows } = await admin.client.query(
    `SELECT count(*) FILTER (WHERE outcome='accepted' AND updated_at BETWEEN $1 AND $2)::int AS delivered,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM updated_at-created_at)*1000)
              FILTER (WHERE outcome='accepted' AND created_at BETWEEN $1 AND $2) AS p50,
            percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM updated_at-created_at)*1000)
              FILTER (WHERE outcome='accepted' AND created_at BETWEEN $1 AND $2) AS p95,
            count(*) FILTER (WHERE outcome NOT IN ('accepted','pending') AND created_at BETWEEN $1 AND $2)::int AS failed
       FROM core.message_outbound WHERE ${scope} AND updated_at >= $1`,
    [from, to, target.recipient, target.tenantId ?? null],
  );
  const { delivered, p50, p95, failed } = rows[0];
  const windowSeconds = (t1 - t0) / 1000;
  result.admitLatency.sort((a, b) => a - b);
  const round = (n, d = 1) =>
    n === null || n === undefined ? null : Math.round(Number(n) * 10 ** d) / 10 ** d;
  return {
    concurrency,
    dropped: result.dropped,
    windowSeconds,
    statuses: result.statuses,
    admittedPerSecond: round(result.sent.size / windowSeconds),
    deliveredPerSecond: round(delivered / windowSeconds),
    undelivered: pending,
    notAccepted: failed,
    admitMs: {
      p50: round(percentile(result.admitLatency, 50)),
      p95: round(percentile(result.admitLatency, 95)),
    },
    endToEndMs: { p50: round(p50), p95: round(p95), from: 'admission' },
    postgresCores: round((cpu1 - cpu0) / windowSeconds, 2),
    postgresCpuMsPerDelivered: delivered > 0 ? round(((cpu1 - cpu0) * 1000) / delivered, 2) : null,
    hostCores: target.pid ? round((host1 - host0) / windowSeconds, 2) : null,
    gatewayCores: target.gatewayPid ? round((gw1 - gw0) / windowSeconds, 2) : null,
    componentCores: components,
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
    `| ${openLoop ? 'rate/s' : 'clients'} | admitted/s | delivered/s | admit p50/p95 ms | e2e p50/p95 ms | PG cores | PG CPU ms/msg | host cores | gateway cores | peer cores | recipient cores | load generator cores | non-2xx / dropped |`,
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  if (results.some((r) => r.endToEndMs.from === 'admission'))
    lines.splice(
      4,
      0,
      'Delivered/s and end-to-end latency are read from the outbox: rows settled accepted in the window; latency from admission (row created) to settlement.',
      '',
    );
  for (const r of results) {
    const non = Object.entries(r.statuses)
      .filter(([s]) => !(Number(s) >= 200 && Number(s) < 300))
      .map(([s, n]) => `${s}:${n}`)
      .join(' ');
    const flagged = [non, r.dropped ? `dropped:${r.dropped}` : ''].filter(Boolean).join(' ');
    lines.push(
      `| ${r.concurrency} | ${r.admittedPerSecond} | ${r.deliveredPerSecond ?? '-'} | ${r.admitMs.p50}/${r.admitMs.p95} | ${r.endToEndMs.p50}/${r.endToEndMs.p95} | ${r.postgresCores} | ${r.postgresCpuMsPerDelivered ?? '-'} | ${r.hostCores ?? '-'} | ${r.gatewayCores ?? '-'} | ${r.componentCores?.peer ?? '-'} | ${r.componentCores?.recipient ?? '-'} | ${r.componentCores?.loadgen ?? '-'} | ${flagged || '-'} |`,
    );
  }
  for (const r of results) {
    lines.push(
      '',
      `## ${r.concurrency} ${openLoop ? 'msg/s' : 'clients'}`,
      '',
      'Average active backends by wait event:',
      '',
    );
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
  let delivery;
  let gateway;
  const meta = {
    started: new Date().toISOString(),
    label: args.label,
    batching: JSON.parse(args.batching),
  };
  if (external) {
    if (!args.tokens || !args.recipient || !args['admin-url'] || !args['pg-cpu'])
      throw new Error('--base needs --tokens, --recipient, --admin-url and --pg-cpu');
    const records = JSON.parse(await readFile(args.tokens, 'utf8'));
    const tokens = records.map((t) => t.token);
    target = {
      base: args.base,
      senders: loadSenders(records, args.recipient),
      tokens,
      recipient: args.recipient,
      operation: args.operation,
      fixture: args['db-deliveries'] ? undefined : args['fixture-url'],
      pid: args['host-pid'] ? Number(args['host-pid']) : undefined,
      ...(args.a2a ? { a2a: { profile: args['a2a-profile'] } } : {}),
    };
    if (args.a2a && !args['db-deliveries'])
      throw new Error('--a2a counts deliveries from the outbox: add --db-deliveries');
    admin = await connectAdmin({ connectionString: args['admin-url'] });
    cpu = pgCpuReader(args['pg-cpu'], args['pg-cpu-ssh']);
    meta.mode = 'existing host ' + args.base + (args.a2a ? ' (A2A through the gateway)' : '');
  } else {
    const stack = JSON.parse(await readFile(join(stateDir(args.name), 'stack.json'), 'utf8'));
    admin = await connectAdmin(stack.admin);
    cpu = pgCpuReader(`docker:${stack.container}`);
    meta.mode = `local stack ${stack.name}, ${stack.identities.length} callers`;
    if (args['cogit-core']) {
      if (!args.tokens)
        throw new Error('Gateway needs --tokens with pre-enrolled sender and recipient keys');
      if (!args['cogit-bin']) throw new Error('--cogit-core needs --cogit-bin (see cogit.mjs)');
      const cogit = {
        cogitCore: args['cogit-core'],
        bin: args['cogit-bin'],
        stack,
        dir: stateDir(stack.name),
      };
      const batching = JSON.parse(args.batching);
      delivery = await prepareCogitDelivery({
        ...cogit,
        echoDelayMs: Number(args['echo-delay-ms']),
        inflight: Math.max(1, batching.inflightTotal ?? 256),
      });
      host = await startLocalHost(stack, delivery);
      gateway = await startCogitGateway({
        ...cogit,
        backendUrl: host.base,
        writeConcurrency: Number(args['max-admissions']),
        requestLog: args['gateway-request-log'],
      });
      target = {
        base: gateway.base,
        tokens: gateway.tokens,
        senders: loadSenders(
          JSON.parse(await readFile(args.tokens, 'utf8')).map((record, i) => ({
            ...record,
            token: gateway.tokens[i],
          })),
          COGIT_RECIPIENT,
        ),
        recipient: COGIT_RECIPIENT,
        operation: COGIT_OPERATION,
        pid: host.pid,
        gatewayPid: gateway.pid,
        tenantId: stack.tenantId,
        a2a: { profile: gateway.profile },
      };
      meta.mode += `, cogit-core gateway path (echo delay ${args['echo-delay-ms']} ms)`;
      if (args['gateway-request-log']) meta.mode += `, requestLog ${args['gateway-request-log']}`;
    } else {
      host = await startLocalHost(stack);
      target = {
        base: host.base,
        senders: host.senders,
        tokens: stack.identities.map((i) => i.token),
        recipient: RECIPIENT,
        operation: 'echo.v1',
        fixture: args['db-deliveries'] ? undefined : host.fixture,
        pid: host.pid,
        tenantId: stack.tenantId,
      };
    }
  }
  let tlsProxy;
  if (args['tls-local']) {
    if (external)
      throw new Error('--tls-local is for the local stack; use --base https://... and --ca');
    tlsProxy = await startTlsProxy({ dir: stateDir(args.name), upstream: target.base });
    target.base = tlsProxy.base;
    args.ca = tlsProxy.ca;
    meta.mode += `, through a local TLS proxy`;
  }
  if (args.serve) {
    if (external) throw new Error('--serve is for the local stack');
    await mkdir(outDir, { recursive: true });
    // Keep endpoint credentials outside the report directory. Never export an
    // operator's signing key again when reusing an existing gateway configuration.
    const credentials = await mkdtemp(join(tmpdir(), 'load-senders-'));
    try {
      const tokensFile = join(credentials, 'tokens.json');
      const records = [];
      const originals = target.a2a ? JSON.parse(await readFile(args.tokens, 'utf8')) : [];
      for (const [index, token] of target.tokens.entries()) {
        const { tenantId, principalId, recipientId, signingKey, recipient } =
          target.senders.get(token);
        const signingKeyFile = target.a2a
          ? originals[index].signingKeyFile
          : join(credentials, index + '.pem');
        if (!target.a2a)
          await writeFile(signingKeyFile, signingKey.export({ format: 'pem', type: 'pkcs8' }), {
            mode: 0o600,
            flag: 'wx',
          });
        records.push({
          token,
          tenantId,
          principalId,
          recipientId,
          signingKeyFile,
          recipientKey: Buffer.from(recipient).toString('base64url'),
        });
      }
      await writeFile(tokensFile, JSON.stringify(records), { mode: 0o600, flag: 'wx' });
      const { host: h, port, user, password, database } = admin.client.connectionParameters;
      const adminUrl = `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${h}:${port}/${database}`;
      await writeFile(
        join(outDir, 'serve.json'),
        JSON.stringify({
          base: target.base,
          ca: args.ca,
          tokens: tokensFile,
          recipient: target.recipient,
          operation: target.operation,
          a2a: Boolean(target.a2a),
          adminUrl,
          container: `docker:agentdb-load`,
        }),
        { mode: 0o600 },
      );
      process.stdout.write(`serving ${target.base}; details in ${join(outDir, 'serve.json')}\n`);
      await new Promise((resolve) => process.once('SIGTERM', resolve));
    } finally {
      await rm(credentials, { recursive: true, force: true });
    }
    await tlsProxy?.stop();
    await gateway?.stop();
    await host?.stop();
    await delivery?.stop();
    await admin.client.end();
    return;
  }
  if (new URL(target.base).protocol === 'https:')
    httpsAgent = new https.Agent({
      keepAlive: true,
      maxSockets: 4096,
      ...(args.ca ? { ca: await readFile(args.ca) } : {}),
    });
  if (target.tokens.length < Number(args['min-callers']))
    throw new Error(
      `${target.tokens.length} caller tokens, --min-callers needs ${args['min-callers']}`,
    );
  meta.callers = target.tokens.length;
  meta.loop = openLoop ? 'open (fixed arrival rate)' : 'closed (fixed clients)';
  await mkdir(outDir, { recursive: true });
  const results = [];
  const levels =
    soakMs > 0 ? Array(Math.max(1, Math.ceil(soakMs / intervalMs))).fill(ladder[0]) : ladder;
  try {
    for (const [n, level] of levels.entries()) {
      if (soakMs > 0) stepMs = intervalMs;
      if (soakMs > 0 && n > 0) warmupMs = 0;
      const r = await measureLevel(target, admin, cpu, level);
      results.push(r);
      if (soakMs > 0)
        await appendFile(
          join(outDir, 'soak.jsonl'),
          JSON.stringify({
            at: new Date().toISOString(),
            interval: n + 1,
            of: levels.length,
            ...Object.fromEntries(
              Object.entries(r).filter(([k]) => !['topStatements', 'waitsByStatement'].includes(k)),
            ),
          }) + '\n',
        );
      process.stdout.write(
        `${openLoop ? 'rate' : 'clients'}=${level}${soakMs > 0 ? ` interval ${n + 1}/${levels.length}` : ''} admitted/s=${r.admittedPerSecond} delivered/s=${r.deliveredPerSecond} e2e p50/p95=${r.endToEndMs.p50}/${r.endToEndMs.p95}ms PG cores=${r.postgresCores} host cores=${r.hostCores}${r.dropped ? ` dropped=${r.dropped}` : ''}${r.gatewayCores === undefined || r.gatewayCores === null ? '' : ` gateway cores=${r.gatewayCores}`}${r.undelivered ? ` undelivered=${r.undelivered}` : ''}\n`,
      );
    }
  } finally {
    await tlsProxy?.stop();
    await gateway?.stop();
    await host?.stop();
    await delivery?.stop();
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
