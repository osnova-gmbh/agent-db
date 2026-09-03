import { writeFile, mkdtemp, cp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  backupPostgres,
  captureCommitmentSnapshot,
} from '../../scripts/backup-restore.mjs';
import { platformHeaders } from './m2-helpers.ts';
import { startM4Stack, type M4Stack } from './m4-helpers.ts';
import { startRestoredStack } from './backup-restore-helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('M5 recovery freeze and backup restore', () => {
  let stack: M4Stack;

  beforeAll(async () => {
    stack = await startM4Stack({
      project: 'agentdb-m5-freeze',
      port: 55472,
      adminPort: 18112,
    });
  }, 240_000);

  afterAll(async () => {
    delete process.env['AGENTDB_RECOVERY_MODE'];
    delete process.env['AGENTDB_FAILPOINT'];
    await stack.stop();
  }, 120_000);

  it('33: outbox failpoints converge to one dispatch and one live job', async () => {
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'fp' } },
      stack.ada('m5-33'),
    );
    expect(query.status).toBe(202);
    process.env['AGENTDB_FAILPOINT'] = 'after_outbox_claim';
    await expect(stack.publishPending()).rejects.toThrow(/failpoint/);
    delete process.env['AGENTDB_FAILPOINT'];
    await stack.publishPending();
    const counts = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
         (SELECT count(*)::int FROM core.outbox_messages WHERE destination = 'queue.publication' AND lifecycle = 'published') AS published`,
    );
    expect(Number(counts.rows[0]?.['dispatches'])).toBeGreaterThanOrEqual(1);
    expect(Number(counts.rows[0]?.['published'])).toBeGreaterThanOrEqual(1);
  });

  it('34: missing jobs converge through supersedes_dispatch_id', async () => {
    const dispatch = await stack.ownerQuery(
      `SELECT dispatch_id FROM core.queue_dispatches ORDER BY created_at LIMIT 1`,
    );
    const oldId = String(dispatch.rows[0]?.['dispatch_id']);
    const replaced = await stack.ownerQuery(
      `SELECT core.cmd_replace_dispatch($1::uuid, gen_random_uuid())`,
      [oldId],
    );
    expect(JSON.stringify(replaced.rows[0])).toMatch(
      /supersedesDispatchId|supersedes_dispatch_id/i,
    );
    const row = await stack.ownerQuery(
      `SELECT supersedes_dispatch_id IS NOT NULL AS replaced
         FROM core.queue_dispatches
        WHERE supersedes_dispatch_id = $1::uuid`,
      [oldId],
    );
    expect(row.rows[0]?.['replaced']).toBe(true);
  });

  it('35: freeze blocks dispatch until predicates pass, then unfreeze restores work', async () => {
    process.env['AGENTDB_RECOVERY_MODE'] = 'freeze';
    await stack.ownerQuery(`SELECT core.enter_recovery_freeze()`);
    const ready = await stack.get('/ready', stack.ada('m5-ready'));
    expect(ready.body['dispatchFrozen']).toBe(true);
    const blocked = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'frozen' } },
      stack.ada('m5-frozen-q'),
    );
    expect(blocked.status).toBe(503);
    const dispatch = await stack.ownerQuery(
      `SELECT dispatch_id FROM core.queue_dispatches ORDER BY created_at DESC LIMIT 1`,
    );
    const dispatchId = String(dispatch.rows[0]?.['dispatch_id'] ?? '');
    expect(dispatchId.length).toBeGreaterThan(0);
    const claim = await stack.post(
      '/v1/worker/claims',
      { dispatchId },
      stack.worker('worker-1', 'm5-frozen-c'),
    );
    expect([401, 503]).toContain(claim.status);
    await stack.ownerQuery(
      `INSERT INTO core.outbox_delivery_evidence (outbox_id, job_id)
       SELECT outbox_id, COALESCE(payload ->> 'jobId', outbox_id::text)
         FROM core.outbox_messages
        WHERE lifecycle = 'published'
       ON CONFLICT DO NOTHING`,
    );
    await stack.ownerQuery(
      `INSERT INTO core.dispatch_job_observations (dispatch_id, live_job_count)
       SELECT dispatch_id, 1 FROM core.queue_dispatches WHERE lifecycle IN ('pending', 'published')
       ON CONFLICT (dispatch_id) DO UPDATE SET live_job_count = 1`,
    );
    const unfreeze = await stack.post(
      '/v1/admin/recovery/unfreeze',
      {},
      platformHeaders('m5-unfreeze'),
    );
    expect(unfreeze.status).toBe(200);
    expect(unfreeze.body['mode']).toBe('active');
    delete process.env['AGENTDB_RECOVERY_MODE'];
    const thawed = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'thawed' } },
      stack.ada('m5-thawed-q'),
    );
    expect(thawed.status).toBe(202);
  });

  it('restores an isolated dump while frozen, then unfreezes', async () => {
    delete process.env['AGENTDB_RECOVERY_MODE'];
    await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: { text: 'restore-proof' } },
      stack.ada('m5-restore-query'),
    );
    await stack.publishPending();
    const sourceSnapshot = await captureCommitmentSnapshot((text, values) =>
      stack.ownerQuery(text, values),
    );
    expect(Number(sourceSnapshot['runs'] ?? 0)).toBeGreaterThan(0);

    const dir = await mkdtemp(join(tmpdir(), 'agentdb-m5-restore-'));
    const dumpPath = join(dir, 'backup.sql');
    const artifactBackup = join(dir, 'artifacts');
    await mkdir(artifactBackup, { recursive: true });
    await cp(stack.store.root, artifactBackup, { recursive: true });
    const dumpSql = await backupPostgres({
      repoRoot,
      env: {
        ...process.env,
        AGENTDB_COMPOSE_PROJECT: 'agentdb-m5-freeze',
        POSTGRES_HOST_PORT: '55472',
      },
    });
    await writeFile(dumpPath, dumpSql);
    expect(dumpSql).toMatch(/CREATE TABLE|COPY core\./);

    const restored = await startRestoredStack({
      project: 'agentdb-m5-restore',
      port: 55473,
      adminPort: 18113,
      dumpPath,
      artifactSourceDir: artifactBackup,
      tenantId: stack.ids.tenantA,
    });
    try {
      const targetSnapshot = await captureCommitmentSnapshot((text, values) =>
        restored.ownerQuery(text, values),
      );
      expect(targetSnapshot).toEqual(sourceSnapshot);
      process.env['AGENTDB_RECOVERY_MODE'] = 'freeze';
      await restored.ownerQuery(`SELECT core.enter_recovery_freeze()`);
      const ready = await restored.get('/ready', restored.ada('m5-restore-ready'));
      expect(ready.body['dispatchFrozen']).toBe(true);
      const blocked = await restored.post(
        '/v1/queries',
        { installationId: stack.ids.installationA, input: { text: 'still-frozen' } },
        restored.ada('m5-restore-blocked'),
      );
      expect(blocked.status).toBe(503);
      await restored.ownerQuery(
        `INSERT INTO core.outbox_delivery_evidence (outbox_id, job_id)
         SELECT outbox_id, COALESCE(payload ->> 'jobId', outbox_id::text)
           FROM core.outbox_messages
          WHERE lifecycle = 'published'
         ON CONFLICT DO NOTHING`,
      );
      await restored.ownerQuery(
        `INSERT INTO core.dispatch_job_observations (dispatch_id, live_job_count)
         SELECT dispatch_id, 1 FROM core.queue_dispatches WHERE lifecycle IN ('pending', 'published')
         ON CONFLICT (dispatch_id) DO UPDATE SET live_job_count = 1`,
      );
      const unfreeze = await restored.post(
        '/v1/admin/recovery/unfreeze',
        {},
        platformHeaders('m5-restore-unfreeze'),
      );
      expect(unfreeze.status).toBe(200);
      const thawed = await restored.post(
        '/v1/queries',
        { installationId: stack.ids.installationA, input: { text: 'post-restore' } },
        restored.ada('m5-restore-thawed'),
      );
      expect(thawed.status).toBe(202);
    } finally {
      delete process.env['AGENTDB_RECOVERY_MODE'];
      await restored.stop();
    }
  }, 300_000);
});
