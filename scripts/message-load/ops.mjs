#!/usr/bin/env node
// Isolated per-operation profiling of the batched outbox: admission, claim and settlement
// measured one at a time under concurrency, through the real library calls the message host
// makes (createMessageOutbox: admitBatch, claimBatch, attempt, settleBatch), without HTTP or
// the dispatcher. For each operation and concurrency level it reports calls/s, messages/s,
// p50/p95 transaction latency, PostgreSQL CPU per message, top statements (nested ones
// included), wait events and ungranted locks.
//
// The claim phase also checks that concurrent claimers never claim one obligation twice.
//
//   node scripts/message-load/stack.mjs up --callers 4
//   node scripts/message-load/ops.mjs --levels 1,4,16 --messages 2000 --history 20000 \
//     --out .message-load/ops-before
//
// --history N first admits, claims and settles N messages per caller (not measured), so the
// measured calls run against retained history as a long-lived deployment does.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import pg from 'pg';
import {
  activeSessions,
  connectAdmin,
  percentile,
  pgCpuReader,
  resetStatements,
  sampleActivity,
  topStatements,
} from './profile-lib.mjs';
import { DESTINATION, RECIPIENT, repoRoot, stateDir } from './stack.mjs';

const { values: args } = parseArgs({
  options: {
    name: { type: 'string', default: 'agentdb-load' },
    levels: { type: 'string', default: '1,4,16' },
    messages: { type: 'string', default: '2000' },
    'admit-batch': { type: 'string', default: '1' },
    'claim-batch': { type: 'string', default: '64' },
    'settle-batch': { type: 'string', default: '16' },
    history: { type: 'string', default: '0' },
    // Admission batch of the history seed. Admission cost grows faster than the batch
    // (see the PR that added this), so the seed stays near the host's admitBatch.
    'seed-batch': { type: 'string', default: '100' },
    out: { type: 'string', default: '' },
    label: { type: 'string', default: '' },
    // PostgreSQL CPU source: docker:<container> (default: the stack's container) or sql.
    'pg-cpu': { type: 'string' },
  },
});
const dist = (path) => import(pathToFileURL(join(repoRoot, path)).href);
const { createMessageOutbox } = await dist('packages/database/dist/index.js');
const { withBatchTransaction } = await dist('packages/database/dist/queue-delivery/transaction.js');
const { createPgBossAdapters } = await dist('packages/queue-pgboss/dist/index.js');

const stack = JSON.parse(await readFile(join(stateDir(args.name), 'stack.json'), 'utf8'));
const connection = {
  ...stack.connection,
  user: 'agentdb_queue_api',
  password: stack.canary,
};
const pool = new pg.Pool({ ...connection, max: 64, connectionTimeoutMillis: 30000 });
const adapters = createPgBossAdapters(connection);
const queue = adapters.createTransactionalApiQueue();
const limits = {
  maxConcurrentAdmissions: 1024,
  admissionTimeoutMs: 30000,
  retryLimit: 3,
  retryDelaySeconds: 30,
  timeoutMs: 10000,
  maxTtlSeconds: 3600,
  retentionSeconds: 86400,
  maxPayloadBytes: 16384,
  maxPending: 1_000_000,
};
const peer = {
  recipientId: RECIPIENT,
  destinationId: DESTINATION,
  async deliver() {
    return { accepted: true, receipt: { state: 'completed' } };
  },
};
const callers = stack.identities.map((i) => {
  const identity = {
    scope: 'tenant',
    tenantId: i.tenantId,
    principalId: i.principalId,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  };
  return { identity, outbox: createMessageOutbox(pool, queue, identity, [peer], limits) };
});

const entry = () => ({
  intent: {
    recipientId: RECIPIENT,
    messageId: randomUUID(),
    operation: 'echo.v1',
    input: { text: 'load' },
    expiresAt: new Date(Date.now() + 3_000_000).toISOString(),
  },
});
const admit = (caller, n) =>
  withBatchTransaction(
    pool,
    { ...caller.identity, requestId: randomUUID() },
    (tx) => caller.outbox.admitBatch(tx, Array.from({ length: n }, entry)),
    { timeoutMs: 30000 },
  );

/** Runs `work` on `concurrency` workers, worker n on caller n mod callers, until it says stop. */
async function workers(concurrency, work) {
  const latencies = [];
  let calls = 0;
  let messages = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async (_, n) => {
      const caller = callers[n % callers.length];
      for (;;) {
        const t0 = performance.now();
        const done = await work(caller, n);
        if (done === false) return;
        latencies.push(performance.now() - t0);
        calls++;
        messages += done;
      }
    }),
  );
  return { latencies, calls, messages };
}

async function seedHistory(perCaller) {
  if (perCaller <= 0) return;
  process.stdout.write(`seeding ${perCaller} settled messages per caller\n`);
  await Promise.all(
    callers.map(async (caller) => {
      for (let left = perCaller; left > 0; ) {
        const n = Math.min(Number(args['seed-batch']), left);
        await admit(caller, n);
        for (let got = 0; got < n; ) {
          const claims = await caller.outbox.claimBatch(256);
          if (!claims.length) break;
          got += claims.length;
          const attempts = await Promise.all(claims.map((c) => caller.outbox.attempt(c)));
          await caller.outbox.settleBatch(attempts);
        }
        left -= n;
      }
    }),
  );
  const admin = new pg.Client(stack.admin);
  await admin.connect();
  await admin.query(
    'VACUUM ANALYZE core.message_outbound, core.external_message_bindings, pgboss.job_common',
  );
  await admin.end();
}

async function measure(admin, cpu, operation, concurrency, work) {
  await resetStatements(admin);
  const sampler = sampleActivity(admin);
  const cpu0 = await cpu();
  const t0 = performance.now();
  const r = await workers(concurrency, work);
  const seconds = (performance.now() - t0) / 1000;
  const cpu1 = await cpu();
  const activity = await sampler.stop();
  const statements = await topStatements(admin, 12);
  r.latencies.sort((a, b) => a - b);
  const round = (n, d = 1) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
  const result = {
    operation,
    concurrency,
    seconds: round(seconds, 2),
    calls: r.calls,
    messages: r.messages,
    callsPerSecond: round(r.calls / seconds),
    messagesPerSecond: round(r.messages / seconds),
    messagesPerCall: round(r.messages / Math.max(1, r.calls), 2),
    latencyMs: { p50: round(percentile(r.latencies, 50)), p95: round(percentile(r.latencies, 95)) },
    postgresCores: round((cpu1 - cpu0) / seconds, 2),
    postgresCpuMsPerMessage: r.messages ? round(((cpu1 - cpu0) * 1000) / r.messages, 3) : null,
    activeSessions: activeSessions(activity),
    lockWaits: activity.locks,
    topStatements: statements,
  };
  process.stdout.write(
    `${operation} c=${concurrency}: ${result.messagesPerSecond} msg/s, ${result.callsPerSecond} calls/s, ${result.messagesPerCall} msg/call, p50/p95 ${result.latencyMs.p50}/${result.latencyMs.p95} ms, PG ${result.postgresCpuMsPerMessage} ms CPU/msg\n`,
  );
  return result;
}

async function main() {
  const admin = await connectAdmin(stack.admin);
  const cpu = pgCpuReader(args['pg-cpu'] ?? `docker:${stack.container}`, undefined, admin);
  await seedHistory(Number(args.history));
  const total = Number(args.messages);
  const admitBatch = Number(args['admit-batch']);
  const claimBatch = Number(args['claim-batch']);
  const settleBatch = Number(args['settle-batch']);
  const results = [];
  const doubleClaims = [];
  for (const concurrency of args.levels
    .split(',')
    .map(Number)
    .filter((n) => n > 0)) {
    // Admission: `total` messages in batches of admitBatch.
    let admitted = 0;
    results.push(
      await measure(admin, cpu, 'admit', concurrency, async (caller) => {
        if (admitted >= total) return false;
        admitted += admitBatch;
        const rows = await admit(caller, admitBatch);
        return rows.filter((row) => row.ok).length;
      }),
    );
    // Claim: concurrent claimers drain every caller's queue. No obligation twice.
    const claimed = new Map();
    const perCaller = new Map(callers.map((c) => [c, []]));
    results.push(
      await measure(admin, cpu, 'claim', concurrency, async (caller) => {
        const claims = await caller.outbox.claimBatch(claimBatch);
        if (!claims.length) return false;
        for (const c of claims) {
          if (claimed.has(c.deliveryId)) doubleClaims.push(c.deliveryId);
          claimed.set(c.deliveryId, c);
        }
        perCaller.get(caller).push(...claims);
        return claims.length;
      }),
    );
    // Settlement of every claimed attempt, accepted.
    const pending = new Map();
    for (const [caller, claims] of perCaller)
      pending.set(caller, await Promise.all(claims.map((c) => caller.outbox.attempt(c))));
    results.push(
      await measure(admin, cpu, 'settle', concurrency, async (caller) => {
        const left = pending.get(caller);
        if (!left.length) return false;
        const batch = left.splice(0, settleBatch);
        const stale = await caller.outbox.settleBatch(batch);
        if (stale) throw new Error(`${stale} stale settlements`);
        return batch.length;
      }),
    );
  }
  await admin.client.end();
  await adapters.stop?.();
  await pool.end();
  const meta = {
    started: new Date().toISOString(),
    label: args.label,
    history: Number(args.history),
    admitBatch,
    claimBatch,
    settleBatch,
    callers: callers.length,
    doubleClaims: doubleClaims.length,
  };
  if (doubleClaims.length) process.stdout.write(`DOUBLE CLAIMS: ${doubleClaims.length}\n`);
  const outDir =
    args.out || join(stateDir(args.name), 'ops', new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'ops.json'), JSON.stringify({ meta, results }, null, 2));
  const lines = [
    `# Per-operation profile: ${args.label || 'run'}`,
    '',
    `${meta.started} · ${meta.callers} callers · history ${meta.history}/caller · batches admit ${admitBatch}, claim ≤${claimBatch}, settle ${settleBatch} · double claims ${meta.doubleClaims}`,
    '',
    '| op | workers | msg/s | calls/s | msg/call | p50/p95 ms | PG cores | PG CPU ms/msg | top waits |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const r of results)
    lines.push(
      `| ${r.operation} | ${r.concurrency} | ${r.messagesPerSecond} | ${r.callsPerSecond} | ${r.messagesPerCall} | ${r.latencyMs.p50}/${r.latencyMs.p95} | ${r.postgresCores} | ${r.postgresCpuMsPerMessage} | ${Object.entries(
        r.activeSessions,
      )
        .slice(0, 3)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ')} |`,
    );
  for (const r of results) {
    lines.push('', `## ${r.operation}, ${r.concurrency} workers`, '');
    if (Object.keys(r.lockWaits).length)
      lines.push(
        'Ungranted locks (samples): ' +
          Object.entries(r.lockWaits)
            .slice(0, 6)
            .map(([k, v]) => `\`${k}\` ${v}`)
            .join(' · '),
        '',
      );
    lines.push(
      '| statement | calls | mean ms | total ms | buffers hit |',
      '| --- | ---: | ---: | ---: | ---: |',
    );
    for (const s of r.topStatements.slice(0, 8))
      lines.push(
        `| \`${s.query.slice(0, 100).replaceAll('|', '\\|')}\` | ${s.calls} | ${s.mean_ms} | ${s.total_ms} | ${s.hit} |`,
      );
  }
  await writeFile(join(outDir, 'ops.md'), lines.join('\n') + '\n');
  process.stdout.write(`results in ${outDir}\n`);
  if (doubleClaims.length) process.exitCode = 1;
}

await main();
