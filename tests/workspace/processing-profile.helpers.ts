import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import pg from 'pg';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import { createMemoryTelemetry } from '../../packages/observability/src/metrics.ts';

const summarize = (samples: number[]) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    n: samples.length,
    p50: sorted[Math.floor((samples.length - 1) * 0.5)],
    p95: sorted[Math.ceil(samples.length * 0.95) - 1],
    max: sorted.at(-1),
    samples,
  };
};

/** Same synthetic rows at driver/server layers. No payload/credentials enter the report. */
export async function profileProcessing(
  stack: GovernanceStack,
  processingIds: unknown[],
): Promise<void> {
  const connected: number[] = [];
  const server: number[] = [];
  const driver: number[] = [];
  const telemetry = createMemoryTelemetry();
  for (let i = 0; i < 6; i++) {
    const client = new pg.Client(stack.apiConnection);
    const start = performance.now();
    await client.connect();
    connected.push(performance.now() - start);
    await client.end();
  }
  const pool = new pg.Pool({ ...stack.apiConnection, max: 1 });
  const input = { tenantId: stack.ids.tenantA, processingIds };
  const identity = () => ({
    scope: 'tenant' as const,
    tenantId: stack.ids.tenantA!,
    principalId: stack.ids.ada!,
    requestId: randomUUID(),
    correlationId: randomUUID(),
  });
  try {
    const work = createApiRequestUnitOfWork(pool, { telemetry: telemetry.port });
    for (let i = 0; i < 30; i++) {
      const start = performance.now();
      await work.run(identity(), (scope) =>
        scope.queries.execute({ name: 'processing.batch', input }),
      );
      driver.push(performance.now() - start);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
          'tenant',
          stack.ids.tenantA,
          stack.ids.ada,
          randomUUID(),
          randomUUID(),
        ]);
        const plan = await client.query(
          'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT core.get_processing_batch($1::jsonb)',
          [input],
        );
        server.push(Number(plan.rows[0]['QUERY PLAN'][0]['Execution Time']));
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    }
  } finally {
    await pool.end();
  }
  const phases: Record<string, number[]> = {};
  for (const event of telemetry.events)
    if (event.name === 'database.duration_ms') {
      const phase = String(event.attributes.phase);
      (phases[phase] ??= []).push(Number(event.attributes.value));
    }
  await mkdir('artifacts/queue-performance', { recursive: true });
  await writeFile(
    'artifacts/queue-performance/database.json',
    JSON.stringify(
      {
        rows: processingIds.length,
        syntheticOnly: true,
        connectionIncludes:
          'new pg.Client TCP/auth/ready handshake, local isolated Docker PostgreSQL',
        serverIncludes:
          'EXPLAIN ANALYZE function execution, context already established; no network or BEGIN/COMMIT',
        driverIncludes:
          'pool checkout +BEGIN +tenant context +batch SQL +COMMIT; fixture has no queue nonce',
        connection: summarize(connected),
        server: summarize(server),
        driver: summarize(driver),
        phases: Object.fromEntries(
          Object.entries(phases).map(([key, samples]) => [key, summarize(samples)]),
        ),
        driverStatements: telemetry.events.filter(
          (event) => event.name === 'database.driver_statements',
        ).length,
      },
      null,
      2,
    ),
  );
}
