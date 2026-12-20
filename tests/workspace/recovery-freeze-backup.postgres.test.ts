import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createFilesystemArtifactStore,
  createS3ArtifactStore,
  type ArtifactStoreBackend,
} from '../../packages/artifact-store/src/index.ts';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import {
  backupArtifactDirectory,
  backupObjectStore,
  backupPostgres,
  captureCommitmentSnapshot,
  captureSecurityCatalog,
  publishArtifactBytesToObjectStore,
  reapplySecurityCatalog,
  restoreArtifactDirectory,
  restoreDump,
  restoreObjectStore,
  securityCatalogForRestoreCompare,
  verifyArtifactCommitments,
} from '../../scripts/backup-restore.mjs';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  preflightDocker,
} from '../../scripts/compose.mjs';
import { startS3TestServer, type S3TestServer } from './s3-test-server-fixture.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_recovery_backup_do_not_print';
const SOURCE_PORT = 55472;
const RESTORE_PORT = 55473;

const artifactBackend = (process.env['AGENTDB_TEST_ARTIFACT_STORE'] ?? 'filesystem')
  .trim()
  .toLowerCase();
if (artifactBackend !== 'filesystem' && artifactBackend !== 's3') {
  throw new Error('AGENTDB_TEST_ARTIFACT_STORE must be filesystem or s3');
}

function projectEnv(project: string, port: number): NodeJS.ProcessEnv {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: project,
    POSTGRES_HOST_PORT: String(port),
    AGENTDB_PG_VOLUME: `${project}_pg`,
    AGENTDB_PG_NETWORK: `${project}_net`,
  };
}

async function createOwnerQuery(port: number) {
  const pool = new pg.Pool({
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
    max: 2,
  });
  pool.on('error', () => undefined);
  const ownerQuery = async (text: string, values: unknown[] = []) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE agentdb_owner');
      await client.query("SELECT set_config('agentdb.scope', 'platform', true)");
      const result = await client.query(text, values);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  return { pool, ownerQuery };
}

async function readRecoveryState(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
): Promise<{ mode: string; dispatchFrozen: boolean }> {
  const row = await ownerQuery(
    `SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'`,
  );
  const mode = String(row.rows[0]?.['mode'] ?? 'active');
  return { mode, dispatchFrozen: mode === 'freeze' };
}

describe('recovery freeze and backup restore', () => {
  const sourceEnv = projectEnv('agentdb-recovery-freeze', SOURCE_PORT);
  const restoreEnv = projectEnv('agentdb-recovery-restore', RESTORE_PORT);

  beforeAll(async () => {
    await composeReset({ paths, env: sourceEnv }).catch(() => undefined);
    await composeUp({ paths, env: sourceEnv });
    for (const sql of provisionRoleStatements(sourceEnv)) {
      await composeQuery(sql, { paths, env: sourceEnv });
    }
    for (const sql of databaseHardenStatements()) {
      await composeQuery(sql, { paths, env: sourceEnv });
    }
    await runCoreMigrations(
      repoRoot,
      {
        host: '127.0.0.1',
        port: SOURCE_PORT,
        user: 'agentdb_migrator',
        password: CANARY,
        database: 'agentdb',
      },
      { mode: 'up' },
    );
    for (const sql of queueInstallPreludeStatements()) {
      await composeQuery(sql, { paths, env: sourceEnv });
    }
    await installQueueSchema({
      host: '127.0.0.1',
      port: SOURCE_PORT,
      user: 'agentdb_queue_migrator',
      password: CANARY,
      database: 'agentdb',
    });
    for (const sql of queueOwnershipAndGrantStatements()) {
      await composeQuery(sql, { paths, env: sourceEnv });
    }
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env: restoreEnv }).catch(() => undefined);
    await composeReset({ paths, env: sourceEnv }).catch(() => undefined);
  }, 120_000);

  it('restores a pg_dump and artifact store into an isolated installation with freeze and recovery/unfreeze', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-v2-backup-'));
    const s3Servers: S3TestServer[] = [];
    const sourceDb = await createOwnerQuery(SOURCE_PORT);
    let restoredDb: Awaited<ReturnType<typeof createOwnerQuery>> | undefined;
    try {
      await sourceDb.ownerQuery(`
        CREATE SEQUENCE core.restore_standalone_seq;
        CREATE TABLE core.restore_sequence_fixture (
          id bigint GENERATED ALWAYS AS IDENTITY,
          serial_id bigserial
        );
      `);
      const tenantId = randomUUID();
      const payload = Buffer.from(JSON.stringify({ kind: 'backup-proof', ok: true }), 'utf8');
      const sha256 = createHash('sha256').update(payload).digest('hex');
      const handle = `tenants/${tenantId}/artifacts/${randomUUID()}`;

      await sourceDb.ownerQuery(
        `INSERT INTO core.tenants (tenant_id, slug, display_name)
         VALUES ($1::uuid, 'backup-tenant', 'Backup Tenant')`,
        [tenantId],
      );
      await sourceDb.ownerQuery(
        `INSERT INTO core.artifacts (
           tenant_id, content_sha256, byte_size, media_type,
           storage_backend, storage_handle, status, finalized_at
         )
         VALUES (
           $1::uuid, decode($2, 'hex'), $3::bigint, 'application/json',
           $4, $5, 'finalized', clock_timestamp()
         )`,
        [tenantId, sha256, payload.byteLength, artifactBackend, handle],
      );
      await sourceDb.ownerQuery(
        `INSERT INTO core.events (tenant_id, event_type, payload, payload_sha256)
         VALUES ($1::uuid, 'backup.seeded', '{"step":1}'::jsonb, decode($2, 'hex'))`,
        [tenantId, sha256],
      );
      await sourceDb.ownerQuery(
        `UPDATE core.recovery_state
            SET mode = 'freeze', reason = 'backup snapshot', updated_at = clock_timestamp()
          WHERE state_key = 'singleton'`,
      );
      expect((await readRecoveryState(sourceDb.ownerQuery)).dispatchFrozen).toBe(true);

      const sourceSnapshot = await captureCommitmentSnapshot(sourceDb.ownerQuery);
      const sourceSecurityCatalog = await captureSecurityCatalog(sourceDb.ownerQuery);

      let targetStore: ArtifactStoreBackend;
      let targetArtifactRoot: string | undefined;
      if (artifactBackend === 's3') {
        await preflightDocker();
        const sourceServer = await startS3TestServer();
        s3Servers.push(sourceServer);
        const restoreServer = await startS3TestServer();
        s3Servers.push(restoreServer);
        await publishArtifactBytesToObjectStore(sourceServer.config, [
          { handle, bytes: payload, sha256 },
        ]);
        const objectStoreManifest = await backupObjectStore(sourceServer.config);
        expect(objectStoreManifest.objects).toHaveLength(1);
        await restoreObjectStore(sourceServer.config, restoreServer.config, objectStoreManifest);
        targetStore = createS3ArtifactStore(restoreServer.config);
      } else {
        const sourceRoot = join(dir, 'source-artifacts');
        const backupDir = join(dir, 'backup-artifacts');
        targetArtifactRoot = join(dir, 'restored-artifacts');
        await mkdir(sourceRoot, { recursive: true, mode: 0o700 });
        const sourceStore = createFilesystemArtifactStore(sourceRoot);
        await sourceStore.write(handle, payload, { sha256, size: payload.byteLength });
        const manifest = await backupArtifactDirectory({ root: sourceRoot, backupDir });
        expect(manifest.objects).toEqual([{ handle, sha256, size: payload.byteLength }]);
        await restoreArtifactDirectory({ backupDir, targetRoot: targetArtifactRoot });
        targetStore = createFilesystemArtifactStore(targetArtifactRoot);
      }

      const dumpPath = join(dir, 'backup.sql');
      const dumpSql = await backupPostgres({ repoRoot, env: sourceEnv });
      await writeFile(dumpPath, dumpSql);
      expect(dumpSql).toMatch(/CREATE TABLE|COPY core\./);

      await composeReset({ paths, env: restoreEnv }).catch(() => undefined);
      await composeUp({ paths, env: restoreEnv });
      for (const sql of provisionRoleStatements(restoreEnv)) {
        await composeQuery(sql, { paths, env: restoreEnv });
      }
      for (const sql of databaseHardenStatements()) {
        await composeQuery(sql, { paths, env: restoreEnv });
      }
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', {
        paths,
        env: restoreEnv,
      });
      await restoreDump({ paths, env: restoreEnv, dumpPath, repoRoot });
      await reapplySecurityCatalog({ paths, env: restoreEnv, repoRoot });

      restoredDb = await createOwnerQuery(RESTORE_PORT);
      const sequenceOwners = await restoredDb.ownerQuery(`
        SELECT c.relname, pg_get_userbyid(c.relowner) AS owner
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'core' AND c.relname IN (
          'restore_standalone_seq', 'restore_sequence_fixture_id_seq',
          'restore_sequence_fixture_serial_id_seq'
        ) ORDER BY c.relname
      `);
      expect(sequenceOwners.rows).toEqual([
        { relname: 'restore_sequence_fixture_id_seq', owner: 'agentdb_owner' },
        { relname: 'restore_sequence_fixture_serial_id_seq', owner: 'agentdb_owner' },
        { relname: 'restore_standalone_seq', owner: 'agentdb_owner' },
      ]);
      const targetSnapshot = await captureCommitmentSnapshot(restoredDb.ownerQuery);
      expect(targetSnapshot).toEqual(sourceSnapshot);

      const restoredCatalog = await captureSecurityCatalog(restoredDb.ownerQuery);
      expect(securityCatalogForRestoreCompare(restoredCatalog)).toEqual(
        securityCatalogForRestoreCompare(sourceSecurityCatalog),
      );

      expect(await verifyArtifactCommitments(restoredDb.ownerQuery, targetStore)).toBe(1);
      const restoredBytes = Buffer.from(await targetStore.read(handle));
      expect(restoredBytes.equals(payload)).toBe(true);
      if (targetArtifactRoot && process.platform !== 'win32') {
        const file = await stat(join(targetArtifactRoot, ...handle.split('/')));
        expect(file.mode & 0o777).toBe(0o600);
      }

      expect((await readRecoveryState(restoredDb.ownerQuery)).dispatchFrozen).toBe(true);
      await restoredDb.ownerQuery(
        `UPDATE core.recovery_state
            SET mode = 'active', reason = 'recovery/unfreeze verified', updated_at = clock_timestamp()
          WHERE state_key = 'singleton'`,
      );
      expect((await readRecoveryState(restoredDb.ownerQuery)).dispatchFrozen).toBe(false);
    } finally {
      await restoredDb?.pool.end().catch(() => undefined);
      await sourceDb.pool.end().catch(() => undefined);
      for (const server of s3Servers) await server.cleanup();
      await rm(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
