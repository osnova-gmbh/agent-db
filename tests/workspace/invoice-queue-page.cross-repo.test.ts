import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import {
  installQueueFixture,
  seedQueueSource,
  updateQueueEvidence,
} from './invoice-queue-bundle.helpers.ts';
import { profileProcessing } from './processing-profile.helpers.ts';

const bundlePath = process.env['AGENTDB_INVOICE_QUEUE_BUNDLE'];
const output = 'artifacts/queue-performance';

describe('actual invoice query SQL with separate data/core identities', () => {
  let stack: GovernanceStack;
  let fixture: Awaited<ReturnType<typeof installQueueFixture>>;
  const items: Array<Record<string, unknown>> = [];
  const modulePath = (): string =>
    `/v1/tenants/${stack.ids.tenantA}/modules/cogit.invoice.eval/queries/queue.page`;
  const batchPath = (): string => `/v1/tenants/${stack.ids.tenantA}/processing-items/queries/batch`;
  const query = (input: Record<string, unknown>) => ({
    exportVersion: '1.0.0',
    contractId: 'invoice.eval.queue.page.v1',
    input: { namespace: 'invoice:test-account', limit: 50, ...input },
  });
  beforeAll(async () => {
    if (!bundlePath)
      throw new Error('Set AGENTDB_INVOICE_QUEUE_BUNDLE to the actual invoice eval module bundle');
    stack = await startGovernanceStack('invoice_queue', 18843);
    fixture = await installQueueFixture(stack, bundlePath!);
    for (let i = 0; i < 16; i++) items.push(await seedQueueSource(stack, fixture.schema, i));
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
    if (fixture) await rm(fixture.root, { recursive: true, force: true });
  }, 120_000);

  it('returns snapshots under data authority, core state only under its own grant', async () => {
    const page = await stack.post(modulePath(), query({}), stack.cam('data'));
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    const rows = page.body.items as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(16);
    expect(
      rows.every((row) => row.processing === null && row.run === null && row.observation !== null),
    ).toBe(true);
    expect(page.body.coverage).toMatchObject({ historyComplete: false, authorityComplete: false });
    const core = await stack.post(
      batchPath(),
      { processingIds: rows.map((row) => row.processingId) },
      stack.ada('core'),
    );
    expect(core.status, JSON.stringify(core.body)).toBe(200);
    expect(
      (core.body.items as Array<{ status: string }>).every((row) => row.status === 'available'),
    ).toBe(true);
    const denied = await stack.post(modulePath(), query({}), stack.bev('cross'));
    expect(denied.status).toBe(404);
  });
  it('paginates without duplicates and enforces the query bound', async () => {
    const seen = new Set<string>();
    let after: string | null = null;
    do {
      const page = await stack.post(
        modulePath(),
        query({ limit: 5, ...(after ? { after } : {}) }),
        stack.cam('page'),
      );
      expect(page.status, JSON.stringify(page.body)).toBe(200);
      for (const row of page.body.items as Array<{ processingId: string }>) {
        expect(seen.has(row.processingId)).toBe(false);
        seen.add(row.processingId);
      }
      after = page.body.nextAfter as string | null;
    } while (after);
    expect(seen.size).toBe(16);
    expect((await stack.post(modulePath(), query({ limit: 51 }), stack.cam('limit'))).status).toBe(
      400,
    );
  });
  it('does not reveal current state through filters, cursors or counts to snapshot-only readers', async () => {
    for (const state of [
      'queued',
      'processing',
      'retry',
      'completed',
      'review_required',
      'paused',
    ]) {
      const page = await stack.post(modulePath(), query({ state }), stack.cam('state-probe'));
      expect(page.status, JSON.stringify(page.body)).toBe(200);
      expect(page.body.items).toEqual([]);
      expect(page.body.hasMore).toBe(false);
      expect(page.body.nextAfter).toBe(null);
    }
    const allowed = await stack.post(
      modulePath(),
      query({ state: 'queued' }),
      stack.ada('state-allowed'),
    );
    expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
    expect(allowed.body.items).toHaveLength(16);
  });
  it('compares the same sixteen rows over thirty alternating HTTP samples', async () => {
    const before: number[] = [];
    const after: number[] = [];
    const summary = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return { p50: sorted[14], p95: sorted[28], max: sorted.at(-1), samples: values };
    };
    const oldRead = async () => {
      const started = performance.now();
      // Same six-request ceiling as the app; core state then current run pins.
      for (let i = 0; i < items.length; i += 6)
        await Promise.all(
          items.slice(i, i + 6).map(async (item) => {
            expect(
              (await stack.get('/v1/processing-items/' + item.processingId, stack.ada('old')))
                .status,
            ).toBe(200);
            expect((await stack.get('/v1/runs/' + item.runId, stack.ada('pins'))).status).toBe(200);
          }),
        );
      return performance.now() - started;
    };
    const newRead = async () => {
      const started = performance.now();
      const page = await stack.post(modulePath(), query({}), stack.cam('new-data'));
      expect(page.status).toBe(200);
      const ids = (page.body.items as Array<{ processingId: string }>).map(
        (row) => row.processingId,
      );
      expect(
        (await stack.post(batchPath(), { processingIds: ids }, stack.ada('new-core'))).status,
      ).toBe(200);
      return performance.now() - started;
    };
    const first = { before: await oldRead(), after: await newRead() };
    for (let i = 0; i < 30; i++) {
      if (i % 2) {
        after.push(await newRead());
        before.push(await oldRead());
      } else {
        before.push(await oldRead());
        after.push(await newRead());
      }
    }
    await mkdir(output, { recursive: true });
    await writeFile(
      output + '/http.json',
      JSON.stringify(
        {
          dataset: '16 synthetic mailbox invoices, real isolated PostgreSQL/API',
          beforeWork:
            '16 processing reads +16 current-run reads, six consumers; no display snapshot reads',
          afterWork: 'one data snapshot page +one core batch, including display snapshots',
          beforeRequests: 32,
          afterRequests: 2,
          rows: 16,
          n: 30,
          first,
          before: summary(before),
          after: summary(after),
        },
        null,
        2,
      ),
    );
  }, 120_000);

  it('measures the same rows at driver and server layers', async () => {
    await profileProcessing(
      stack,
      items.map((item) => item.processingId),
    );
    await holdFixture();
  }, 670_000);

  async function holdFixture(): Promise<void> {
    if (process.env['AGENTDB_QUEUE_PROFILE_HOLD'] === '1') {
      await mkdir(output, { recursive: true });
      await writeFile(
        output + '/fixture.json',
        JSON.stringify(
          {
            apiUrl: stack.apiBaseUrl(),
            tenantId: stack.ids.tenantA,
            namespaces: ['invoice:test-account'],
            clientToken: 'ada',
            dataToken: 'cam',
            syntheticOnly: true,
          },
          null,
          2,
        ),
      );
      const end = Date.now() + 600_000;
      while (Date.now() < end) {
        if ((await readFile(output + '/release-fixture', 'utf8').catch(() => '')) === 'release')
          return;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  it('omits oversized snapshots and rejects mismatched PDF/source provenance', async () => {
    await updateQueueEvidence(stack, fixture.schema, items[0]!.processingId, {
      padding: 'x'.repeat(20_000),
    });
    await updateQueueEvidence(stack, fixture.schema, items[1]!.processingId, {
      sourceArtifactId: items[0]!.sourceArtifactId,
    });
    await updateQueueEvidence(stack, fixture.schema, items[2]!.processingId, {}, true);
    const page = await stack.post(modulePath(), query({}), stack.cam('provenance'));
    expect(page.status).toBe(200);
    const rows = page.body.items as Array<Record<string, unknown>>;
    expect(rows.find((row) => row.processingId === items[0]!.processingId)).toMatchObject({
      displayStatus: 'unavailable',
      observation: null,
    });
    for (const item of items.slice(1, 3))
      expect(rows.find((row) => row.processingId === item.processingId)).toMatchObject({
        displayStatus: 'missing',
        observation: null,
      });
    // A full page with heavily escaped near-limit evidence must fit the module's 256KiB value cap.
    for (let i = 16; i < 50; i++) items.push(await seedQueueSource(stack, fixture.schema, i));
    for (const item of items)
      await updateQueueEvidence(stack, fixture.schema, item.processingId, {
        padding: '"'.repeat(7_000),
      });
    const full = await stack.post(modulePath(), query({}), stack.cam('response-budget'));
    expect(full.status, JSON.stringify(full.body)).toBe(200);
    expect(full.body.items).toHaveLength(50);
    expect(Buffer.byteLength(JSON.stringify(full.body))).toBeLessThan(256 * 1024);
    const displayed = (full.body.items as Array<{ displayStatus: string }>).filter(
      (row) => row.displayStatus === 'snapshot',
    ).length;
    expect(displayed).toBeGreaterThan(0);
    expect(displayed).toBeLessThan(48);
    const authorized = await stack.post(
      modulePath(),
      query({}),
      stack.ada('full-authority-budget'),
    );
    expect(authorized.status, JSON.stringify(authorized.body)).toBe(200);
    expect(authorized.body.items).toHaveLength(50);
    expect(Buffer.byteLength(JSON.stringify(authorized.body))).toBeLessThan(256 * 1024);
  }, 60_000);
});
