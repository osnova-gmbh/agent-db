import { writeFile, mkdtemp, mkdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  backupArtifactDirectory,
  backupPostgres,
  backupObjectStore,
  captureCommitmentSnapshot,
  captureSecurityCatalog,
  publishArtifactBytesToObjectStore,
  verifyArtifactCommitments,
} from '../../scripts/backup-restore.mjs';
import { preflightDocker } from '../../scripts/compose.mjs';
import { platformHeaders } from './publication-stack.helpers.ts';
import {
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { finalizeArtifactViaApi, prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { startRestoredStack, type RestoreArtifactSource } from './backup-restore-helpers.ts';
import { startS3TestServer, type S3TestServer } from './s3-test-server-fixture.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/** Artifact backend under test: `filesystem` (default) or `s3`. */
const artifactBackend = (process.env['AGENTDB_TEST_ARTIFACT_STORE'] ?? 'filesystem')
  .trim()
  .toLowerCase();
if (artifactBackend !== 'filesystem' && artifactBackend !== 's3') {
  throw new Error('AGENTDB_TEST_ARTIFACT_STORE must be filesystem or s3');
}

describe('recovery freeze and backup restore', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-recovery-freeze',
      port: 55472,
      adminPort: 18112,
    });
  }, 240_000);

  afterAll(async () => {
    delete process.env['AGENTDB_RECOVERY_MODE'];
    delete process.env['AGENTDB_FAILPOINT'];
    await stack.stop();
  }, 120_000);

  it('converges outbox failpoints to one dispatch and one live job', async () => {
    const input = await prepareQueryInput(stack, { text: 'fp' }, 'm5-33-in');
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input },
      stack.ada('m5-33'),
    );
    expect(query.status).toBe(202);
    process.env['AGENTDB_FAILPOINT'] = 'after_outbox_claim';
    await expect(stack.publishPending()).rejects.toThrow(/failpoint/);
    delete process.env['AGENTDB_FAILPOINT'];
    await stack.ownerQuery(
      `UPDATE core.outbox_messages
          SET lease_expires_at = clock_timestamp() - interval '1 second'
        WHERE destination = 'queue.publication'
          AND lifecycle = 'publishing'`,
    );
    await stack.publishPending();
    const counts = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.queue_dispatches) AS dispatches,
         (SELECT count(*)::int FROM core.outbox_messages WHERE destination = 'queue.publication' AND lifecycle = 'published') AS published`,
    );
    expect(Number(counts.rows[0]?.['dispatches'])).toBeGreaterThanOrEqual(1);
    expect(Number(counts.rows[0]?.['published'])).toBeGreaterThanOrEqual(1);
  });

  it('does not replace a dispatch already bound to a pg-boss job', async () => {
    const dispatch = await stack.ownerQuery(
      `SELECT dispatch_id FROM core.queue_dispatches ORDER BY created_at LIMIT 1`,
    );
    const oldId = String(dispatch.rows[0]?.['dispatch_id']);
    const before = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.queue_dispatches
       WHERE supersedes_dispatch_id=$1::uuid`,
      [oldId],
    );
    await expect(
      stack.ownerQuery(`SELECT core.cmd_replace_dispatch($1::uuid, gen_random_uuid())`, [oldId]),
    ).rejects.toThrow(/invalid_transition/);
    const row = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.queue_dispatches
       WHERE supersedes_dispatch_id=$1::uuid`,
      [oldId],
    );
    expect(row.rows[0]?.['n']).toBe(before.rows[0]?.['n']);
  });

  it('blocks dispatch while frozen and restores work after safe unfreeze', async () => {
    const frozenInput = await prepareQueryInput(stack, { text: 'frozen' }, 'm5-frozen-in');
    const thawedInput = await prepareQueryInput(stack, { text: 'thawed' }, 'm5-thawed-in');
    const claimableInput = await prepareQueryInput(
      stack,
      { text: 'claimable-before-freeze' },
      'm5-claimable-in',
    );
    const claimable = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: claimableInput },
      stack.ada('m5-claimable-query'),
    );
    expect(claimable.status).toBe(202);
    const acceptFrozenIntake = async (key: string) => {
      const artifact = await finalizeArtifactViaApi(stack, `freeze:${key}`, `${key}-artifact`);
      const response = await stack.post(
        '/v1/case-intakes',
        {
          source: 'api',
          externalEventId: key,
          artifactId: artifact.artifactId,
          artifact: {
            sha256: artifact.sha256,
            byteLength: artifact.byteLength,
            mediaType: artifact.mediaType,
            classification: artifact.classification,
          },
          sourceType: 'api.upload',
        },
        stack.ada(`${key}-accept`),
      );
      expect(response.status).toBe(201);
      return response;
    };
    const triageIntake = await acceptFrozenIntake('m5-frozen-triage');
    const resolutionIntake = await acceptFrozenIntake('m5-frozen-resolution');
    const resolutionCandidate = await stack.post(
      `/v1/case-intakes/${String(resolutionIntake.body['intakeId'])}/resolution-candidates`,
      {
        expectedVersion: 1,
        disposition: 'create',
        resolverVersion: 'recovery-test.v1',
        confidence: 1,
        evidenceRefs: [],
      },
      stack.ada('m5-frozen-resolution-candidate'),
    );
    expect(resolutionCandidate.status).toBe(201);
    const template = await stack.post(
      '/v1/case-start-templates',
      {
        templateKey: 'recovery.start',
        templateVersion: 1,
        installationId: stack.ids.installationA,
        tasks: [{ title: 'Must not dispatch while frozen' }],
      },
      stack.ada('m5-frozen-template'),
    );
    expect(template.status).toBe(201);
    process.env['AGENTDB_RECOVERY_MODE'] = 'freeze';
    try {
      await stack.applyRecoveryStartup();
      const ready = await stack.get('/ready', stack.ada('m5-ready'));
      expect(ready.body['dispatchFrozen']).toBe(true);
      const blocked = await stack.post(
        '/v1/queries',
        { installationId: stack.ids.installationA, input: frozenInput },
        stack.ada('m5-frozen-q'),
      );
      expect(blocked.status).toBe(503);
      await expect(
        stack.ownerQuery(
          `INSERT INTO core.queue_dispatches
            (tenant_id,dispatch_id,work_item_id,queue_name,job_id,generation,lifecycle)
           SELECT tenant_id,gen_random_uuid(),work_item_id,queue_name,
             'frozen-direct-'||gen_random_uuid()::text,generation+1,'pending'
           FROM core.queue_dispatches WHERE dispatch_id=$1::uuid`,
          [claimable.body['dispatchId']],
        ),
      ).rejects.toThrow(/permission_denied/);
      const dispatchesBefore = await stack.ownerQuery(
        `SELECT count(*)::int AS n FROM core.queue_dispatches`,
      );
      const blockedTriage = await stack.post(
        `/v1/case-intakes/${String(triageIntake.body['intakeId'])}/triage`,
        { installationId: stack.ids.installationA },
        stack.ada('m5-frozen-triage-admit'),
      );
      expect(blockedTriage.status).toBe(503);
      const blockedTemplateResolution = await stack.post(
        `/v1/case-intakes/${String(resolutionIntake.body['intakeId'])}/resolve`,
        {
          expectedVersion: 2,
          candidateId: resolutionCandidate.body['candidateId'],
          disposition: 'create',
          caseTitle: 'Must not start while frozen',
          startTemplateKey: 'recovery.start',
          startTemplateVersion: 1,
        },
        stack.ada('m5-frozen-template-resolve'),
      );
      expect(blockedTemplateResolution.status).toBe(503);
      const dispatchesAfter = await stack.ownerQuery(
        `SELECT count(*)::int AS n FROM core.queue_dispatches`,
      );
      expect(dispatchesAfter.rows[0]?.['n']).toBe(dispatchesBefore.rows[0]?.['n']);
      const dispatchId = String(claimable.body['dispatchId'] ?? '');
      expect(dispatchId.length).toBeGreaterThan(0);
      const claimBefore = await stack.ownerQuery(
        `SELECT d.pgboss_job_id,j.state,j.retry_count,
          (SELECT count(*)::int FROM core.work_attempts a
           WHERE a.dispatch_id=d.dispatch_id) AS attempts
         FROM core.queue_dispatches d JOIN pgboss.job j
           ON j.id=d.pgboss_job_id AND j.name=d.queue_name
         WHERE d.dispatch_id=$1::uuid`,
        [dispatchId],
      );
      const claim = await stack.post(
        '/v1/worker/claims',
        {},
        stack.worker('worker-1', 'm5-frozen-c'),
      );
      expect(claim.status).toBe(503);
      const claimAfter = await stack.ownerQuery(
        `SELECT d.pgboss_job_id,j.state,j.retry_count,
          (SELECT count(*)::int FROM core.work_attempts a
           WHERE a.dispatch_id=d.dispatch_id) AS attempts
         FROM core.queue_dispatches d JOIN pgboss.job j
           ON j.id=d.pgboss_job_id AND j.name=d.queue_name
         WHERE d.dispatch_id=$1::uuid`,
        [dispatchId],
      );
      expect(claimAfter.rows).toEqual(claimBefore.rows);
      const unfreeze = await stack.post(
        '/v1/admin/recovery/unfreeze',
        {},
        platformHeaders('m5-unfreeze'),
      );
      expect(unfreeze.status).toBe(200);
      expect(unfreeze.body['mode']).toBe('active');
      const thawed = await stack.post(
        '/v1/queries',
        { installationId: stack.ids.installationA, input: thawedInput },
        stack.ada('m5-thawed-q'),
      );
      expect(thawed.status).toBe(202);
    } finally {
      delete process.env['AGENTDB_RECOVERY_MODE'];
      await stack.ownerQuery(
        `UPDATE core.recovery_state SET mode = 'active', updated_at = core.now() WHERE state_key = 'singleton'`,
      );
    }
  });

  it('restores an isolated dump while frozen, then unfreezes', async () => {
    const restoreProofInput = await prepareQueryInput(
      stack,
      { text: 'restore-proof' },
      'm5-restore-query-in',
    );
    const postRestoreInput = await prepareQueryInput(
      stack,
      { text: 'post-restore' },
      'm5-restore-thawed-in',
    );
    const stillFrozenInput = await prepareQueryInput(
      stack,
      { text: 'still-frozen' },
      'm5-restore-blocked-in',
    );
    delete process.env['AGENTDB_RECOVERY_MODE'];
    await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: restoreProofInput },
      stack.ada('m5-restore-query'),
    );
    await stack.publishPending();

    const artifactBody = `restore-artifact-${Date.now()}`;
    const artifactDigest = sha256Hex(artifactBody);
    const alloc = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: artifactDigest,
        byteLength: Buffer.byteLength(artifactBody),
      },
      stack.ada('m5-restore-art-alloc'),
    );
    expect(alloc.status).toBe(201);
    await stack.putContent(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/content`,
      artifactBody,
      stack.ada('m5-restore-art-put'),
    );
    const finalize = await stack.post(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
      { sha256: artifactDigest, byteLength: Buffer.byteLength(artifactBody) },
      stack.ada('m5-restore-art-fin'),
    );
    expect(finalize.status).toBe(200);

    const sourceSecurityCatalog = await captureSecurityCatalog((text, values) =>
      stack.ownerQuery(text, values),
    );
    const sourceSnapshot = await captureCommitmentSnapshot((text, values) =>
      stack.ownerQuery(text, values),
    );
    expect(Number(sourceSnapshot['runs'] ?? 0)).toBeGreaterThan(0);

    const dir = await mkdtemp(join(tmpdir(), 'agentdb-recovery-restore-'));
    const s3Servers: S3TestServer[] = [];
    try {
      const uploadRows = await stack.ownerQuery(
        `SELECT handle, encode(a.sha256, 'hex') AS sha256, a.byte_length::bigint AS byte_length
           FROM core.artifact_uploads au
           JOIN core.artifacts a ON a.artifact_id = au.artifact_id
          WHERE au.lifecycle = 'finalized'`,
      );
      const artifacts: Array<{ handle: string; bytes: Uint8Array; sha256: string }> = [];
      for (const row of uploadRows.rows) {
        const handle = String(row['handle']);
        const bytes = await stack.store.read(handle);
        artifacts.push({
          handle,
          bytes,
          sha256: String(row['sha256']),
        });
      }
      expect(artifacts.length).toBeGreaterThan(0);

      let restoreArtifacts: RestoreArtifactSource;
      if (artifactBackend === 's3') {
        await preflightDocker();
        const sourceServer = await startS3TestServer();
        s3Servers.push(sourceServer);
        const restoreServer = await startS3TestServer();
        s3Servers.push(restoreServer);
        await publishArtifactBytesToObjectStore(sourceServer.config, artifacts);
        const objectStoreManifest = await backupObjectStore(sourceServer.config);
        expect(objectStoreManifest.objects.length).toBe(artifacts.length);
        restoreArtifacts = {
          backend: 's3',
          objectStore: restoreServer.config,
          objectStoreManifest,
          sourceObjectStore: sourceServer.config,
        };
      } else {
        const backupDir = join(dir, 'artifacts');
        const manifest = await backupArtifactDirectory({ root: stack.store.root, backupDir });
        expect(manifest.objects.map((item: { handle: string }) => item.handle).sort()).toEqual(
          artifacts.map((item) => item.handle).sort(),
        );
        for (const artifact of artifacts) {
          const item = manifest.objects.find(
            (entry: { handle: string }) => entry.handle === artifact.handle,
          );
          expect(item).toMatchObject({
            sha256: artifact.sha256,
            size: artifact.bytes.byteLength,
          });
        }
        restoreArtifacts = {
          backend: 'filesystem',
          backupDir,
          targetRoot: join(dir, 'restored-artifacts'),
        };
      }

      const dumpPath = join(dir, 'backup.sql');
      await mkdir(dir, { recursive: true });
      const dumpSql = await backupPostgres({
        repoRoot,
        env: {
          ...process.env,
          AGENTDB_COMPOSE_PROJECT: 'agentdb-recovery-freeze',
          POSTGRES_HOST_PORT: '55472',
        },
      });
      await writeFile(dumpPath, dumpSql);
      expect(dumpSql).toMatch(/CREATE TABLE|COPY core\./);

      const dispatchBefore = Number(sourceSnapshot['dispatches'] ?? 0);
      const restored = await startRestoredStack({
        project: 'agentdb-recovery-restore',
        port: 55473,
        adminPort: 18113,
        dumpPath,
        artifacts: restoreArtifacts,
        tenantId: stack.ids.tenantA,
        referenceSecurityCatalog: sourceSecurityCatalog,
      });
      try {
        const targetSnapshot = await captureCommitmentSnapshot((text, values) =>
          restored.ownerQuery(text, values),
        );
        expect(targetSnapshot).toEqual(sourceSnapshot);
        expect(Number(targetSnapshot['dispatches'] ?? 0)).toBe(dispatchBefore);

        expect(
          await verifyArtifactCommitments(
            (text, values) => restored.ownerQuery(text, values),
            restored.store,
          ),
        ).toBe(new Set(artifacts.map((artifact) => artifact.handle)).size);
        for (const artifact of artifacts) {
          const restoredBytes = Buffer.from(await restored.store.read(artifact.handle));
          expect(restoredBytes.equals(Buffer.from(artifact.bytes))).toBe(true);
          if (restoreArtifacts.backend === 'filesystem' && process.platform !== 'win32') {
            const file = await stat(
              join(restoreArtifacts.targetRoot, ...artifact.handle.split('/')),
            );
            expect(file.mode & 0o777).toBe(0o600);
          }
        }

        process.env['AGENTDB_RECOVERY_MODE'] = 'freeze';
        try {
          const ready = await restored.get('/ready', restored.ada('m5-restore-ready'));
          expect(ready.body['dispatchFrozen']).toBe(true);
          const blocked = await restored.post(
            '/v1/queries',
            { installationId: stack.ids.installationA, input: stillFrozenInput },
            restored.ada('m5-restore-blocked'),
          );
          expect(blocked.status).toBe(503);
          const unfreeze = await restored.post(
            '/v1/admin/recovery/unfreeze',
            {},
            platformHeaders('m5-restore-unfreeze'),
          );
          expect(unfreeze.status).toBe(200);
          const thawed = await restored.post(
            '/v1/queries',
            { installationId: stack.ids.installationA, input: postRestoreInput },
            restored.ada('m5-restore-thawed'),
          );
          expect(thawed.status).toBe(202);
          const after = await captureCommitmentSnapshot((text, values) =>
            restored.ownerQuery(text, values),
          );
          expect(Number(after['runs'] ?? 0)).toBeGreaterThan(Number(targetSnapshot['runs'] ?? 0));
          expect(Number(after['dispatches'] ?? 0)).toBe(dispatchBefore + 1);
        } finally {
          delete process.env['AGENTDB_RECOVERY_MODE'];
        }
      } finally {
        await restored.stop();
      }
    } finally {
      for (const server of s3Servers) await server.cleanup();
      await rm(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
