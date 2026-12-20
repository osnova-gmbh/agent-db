import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  assertFilesystemArtifactRoot,
  createFilesystemArtifactStore,
  ensureS3Bucket,
} from '../packages/artifact-store/dist/index.js';
import {
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  discoverCoreMigrations,
  normalizeSecuritySnapshot,
} from '../packages/db-core/dist/index.js';
import { queueOwnershipAndGrantStatements } from '../packages/queue-boundary/dist/install.js';
import { composePaths, dockerBin, readComposeEnv, runCommand } from './compose.mjs';

async function execSql(sql, options = {}) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
  await runCommand(
    dockerBin(env),
    [
      'compose',
      ...(env.AGENTDB_COMPOSE_PROJECT ? ['-p', env.AGENTDB_COMPOSE_PROJECT] : []),
      '--env-file',
      paths.envFile,
      '-f',
      paths.composeFile,
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      user,
      '-d',
      db,
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      env,
      cwd: paths.composeDir,
      timeoutMs: options.timeoutMs ?? 120_000,
      stdin: sql,
    },
  );
}

const REASSIGN_RESTORE_OWNERSHIP_SQL = `
DO $$
DECLARE
  item record;
  owner_role name;
BEGIN
  FOR item IN
    SELECT n.nspname AS schema_name,
           c.relname AS object_name,
           CASE c.relkind
             WHEN 'S' THEN 'SEQUENCE'
             WHEN 'v' THEN 'VIEW'
             WHEN 'm' THEN 'MATERIALIZED VIEW'
             WHEN 'f' THEN 'FOREIGN TABLE'
             ELSE 'TABLE'
           END AS kind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('core', 'pgboss')
      AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
      -- ALTER TABLE transfers its owned sequences. Replaying a separate owner
      -- change for an identity sequence is rejected by PostgreSQL.
      AND NOT (c.relkind = 'S' AND EXISTS (
        SELECT 1 FROM pg_depend d
        JOIN pg_class parent ON parent.oid = d.refobjid
        JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
          AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
          AND parent.relkind IN ('r', 'p') AND parent_ns.oid = n.oid
      ))
      AND pg_get_userbyid(c.relowner) IS DISTINCT FROM CASE n.nspname
        WHEN 'core' THEN 'agentdb_owner'
        ELSE 'agentdb_queue_owner'
      END
  LOOP
    owner_role := CASE item.schema_name WHEN 'core' THEN 'agentdb_owner' ELSE 'agentdb_queue_owner' END;
    EXECUTE format(
      'ALTER %s %I.%I OWNER TO %I',
      item.kind,
      item.schema_name,
      item.object_name,
      owner_role
    );
  END LOOP;

  FOR item IN
    SELECT n.nspname AS schema_name,
           p.proname AS function_name,
           pg_get_function_identity_arguments(p.oid) AS args,
           CASE n.nspname WHEN 'core' THEN 'agentdb_owner' ELSE 'agentdb_queue_owner' END AS owner_role
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('core', 'pgboss')
      AND pg_get_userbyid(p.proowner) IS DISTINCT FROM CASE n.nspname
        WHEN 'core' THEN 'agentdb_owner'
        ELSE 'agentdb_queue_owner'
      END
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %I.%I(%s) OWNER TO %I',
      item.schema_name,
      item.function_name,
      item.args,
      item.owner_role
    );
  END LOOP;

  FOR item IN
    SELECT n.nspname AS schema_name,
           t.typname AS type_name,
           CASE n.nspname WHEN 'core' THEN 'agentdb_owner' ELSE 'agentdb_queue_owner' END AS owner_role
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname IN ('core', 'pgboss')
      AND t.typtype IN ('b', 'c', 'd', 'e', 'r', 'm')
      AND left(t.typname, 1) <> '_'
      AND pg_get_userbyid(t.typowner) IS DISTINCT FROM CASE n.nspname
        WHEN 'core' THEN 'agentdb_owner'
        ELSE 'agentdb_queue_owner'
      END
  LOOP
    EXECUTE format(
      'ALTER TYPE %I.%I OWNER TO %I',
      item.schema_name,
      item.type_name,
      item.owner_role
    );
  END LOOP;

  ALTER SCHEMA core OWNER TO agentdb_owner;
  ALTER SCHEMA pgboss OWNER TO agentdb_queue_owner;
END $$;
`;

function createS3Client(config) {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

async function readBody(body) {
  if (!body) return Buffer.alloc(0);
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function extractPrivilegeStatements(sql) {
  const statements = [];
  let buffer = '';
  for (const line of sql.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buffer += buffer ? `\n${line}` : line;
    if (!trimmed.endsWith(';')) continue;
    const upper = buffer.toUpperCase();
    const isGrant = upper.startsWith('GRANT ');
    const isRevoke = upper.startsWith('REVOKE ');
    const isDefault = upper.startsWith('ALTER DEFAULT PRIVILEGES');
    const isOwner =
      /^ALTER\s+(TABLE|FUNCTION|SCHEMA|SEQUENCE|TYPE|DOMAIN|VIEW|MATERIALIZED VIEW)\s+/i.test(
        buffer,
      ) && /OWNER TO/i.test(buffer);
    if (isGrant || isRevoke || isDefault || isOwner) {
      statements.push(`${buffer.trim()}\n`);
    }
    buffer = '';
  }
  return statements;
}

export function migrationPrivilegeStatements(repoRoot) {
  const statements = [];
  for (const migration of discoverCoreMigrations(repoRoot)) {
    const sql = readFileSync(migration.path, 'utf8');
    statements.push(...extractPrivilegeStatements(sql));
  }
  return statements;
}

export async function backupPostgres(options = {}) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
  const dumped = await runCommand(
    dockerBin(env),
    [
      'compose',
      ...(env.AGENTDB_COMPOSE_PROJECT ? ['-p', env.AGENTDB_COMPOSE_PROJECT] : []),
      '--env-file',
      paths.envFile,
      '-f',
      paths.composeFile,
      'exec',
      '-T',
      'postgres',
      'pg_dump',
      '-U',
      user,
      '-d',
      db,
      '--no-owner',
    ],
    { env, cwd: paths.composeDir, timeoutMs: options.timeoutMs ?? 120_000 },
  );
  if (options.outputPath) {
    await writeFile(options.outputPath, dumped.stdout);
  }
  return dumped.stdout;
}

/** @deprecated Use reapplySecurityCatalog instead. */
export async function restoreRoleGrants(options = {}) {
  return reapplySecurityCatalog(options);
}

export async function reapplySecurityCatalog(options = {}) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const repoRoot = options.repoRoot ?? paths.repoRoot;
  const statements = [REASSIGN_RESTORE_OWNERSHIP_SQL, ...queueOwnershipAndGrantStatements()];
  for (const sql of statements) {
    await execSql(sql, { paths, env, repoRoot });
  }
}

export async function restoreDump(options) {
  const paths = options.paths ?? composePaths(options.repoRoot);
  const env = options.env ?? process.env;
  const values = readComposeEnv(paths);
  const user = values.POSTGRES_USER || 'agentdb_local';
  const db = values.POSTGRES_DB || 'agentdb';
  const sql = options.sql ?? (options.dumpPath ? await readFile(options.dumpPath, 'utf8') : '');
  if (!sql) {
    throw new Error('restoreDump requires sql or dumpPath');
  }
  await runCommand(
    dockerBin(env),
    [
      'compose',
      ...(env.AGENTDB_COMPOSE_PROJECT ? ['-p', env.AGENTDB_COMPOSE_PROJECT] : []),
      '--env-file',
      paths.envFile,
      '-f',
      paths.composeFile,
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      user,
      '-d',
      db,
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      env,
      cwd: paths.composeDir,
      timeoutMs: options.timeoutMs ?? 120_000,
      stdin: sql,
    },
  );
}

export async function backupObjectStore(config) {
  const client = createS3Client(config);
  const objects = [];
  let continuationToken;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucket,
        ContinuationToken: continuationToken,
      }),
    );
    for (const item of page.Contents ?? []) {
      if (!item.Key) continue;
      const got = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: item.Key }));
      const bytes = await readBody(got.Body);
      objects.push({
        key: item.Key,
        size: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      });
    }
    continuationToken = page.NextContinuationToken;
  } while (continuationToken);
  client.destroy();
  return { bucket: config.bucket, objects };
}

export async function restoreObjectStore(sourceConfig, targetConfig, manifest) {
  await ensureS3Bucket(targetConfig);
  const source = createS3Client(sourceConfig);
  const target = createS3Client(targetConfig);
  try {
    for (const item of manifest.objects) {
      const got = await source.send(
        new GetObjectCommand({ Bucket: sourceConfig.bucket, Key: item.key }),
      );
      const bytes = await readBody(got.Body);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== item.sha256 || bytes.byteLength !== item.size) {
        throw new Error(`object store backup mismatch for ${item.key}`);
      }
      await target.send(
        new PutObjectCommand({
          Bucket: targetConfig.bucket,
          Key: item.key,
          Body: bytes,
          ContentLength: bytes.byteLength,
          Metadata: {
            'agentdb-sha256': item.sha256,
            'agentdb-size': String(item.size),
          },
        }),
      );
    }
  } finally {
    source.destroy();
    target.destroy();
  }
}

export const ARTIFACT_BACKUP_FORMAT = 'agentdb-artifact-backup/1';
const ARTIFACT_BACKUP_MANIFEST = 'manifest.json';
const ARTIFACT_BACKUP_OBJECTS = 'objects';
const PRIVATE_DIRECTORY_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;

function requireAbsoluteDirectory(value, name) {
  if (typeof value !== 'string' || !value.trim() || !isAbsolute(value)) {
    throw new Error(`${name} must be an absolute path`);
  }
  return resolve(value);
}

/** Writes a file through a synced temporary name and an atomic rename. */
async function writePrivateFileAtomic(path, text) {
  const temp = `${path}.tmp-${randomBytes(8).toString('hex')}`;
  const handle = await open(temp, 'wx', PRIVATE_FILE_MODE);
  try {
    await handle.writeFile(text);
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  await handle.close();
  try {
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

function sameDigest(a, b) {
  return a.sha256 === b.sha256 && a.size === b.size;
}

/**
 * Copies every artifact of a store into backupDir/objects (one file per handle,
 * written atomically by the filesystem store with files 0600 and directories 0700)
 * and records handle, size and SHA-256 in backupDir/manifest.json. Each copy is
 * verified against the digest computed while it was read. Writers must be stopped.
 */
export async function backupArtifactStore(store, backupDir, options = {}) {
  const dir = requireAbsoluteDirectory(backupDir, 'artifact backup directory');
  const objectsDir = join(dir, ARTIFACT_BACKUP_OBJECTS);
  const existing = await readFile(join(dir, ARTIFACT_BACKUP_MANIFEST)).catch(() => undefined);
  if (existing !== undefined) {
    throw new Error('artifact backup directory already holds a backup; use an empty directory');
  }
  await mkdir(objectsDir, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  const backup = createFilesystemArtifactStore(objectsDir, options.storeOptions ?? {});
  const objects = [];
  for await (const entry of store.list(options.prefix ?? '')) {
    const digest = await backup.writeStream(entry.handle, await store.get(entry.handle));
    if (digest.size !== entry.size) {
      throw new Error(`artifact changed during backup: ${entry.handle}`);
    }
    await backup.verify(entry.handle, digest);
    objects.push({ handle: entry.handle, size: digest.size, sha256: digest.sha256 });
  }
  const manifest = {
    format: ARTIFACT_BACKUP_FORMAT,
    createdAt: new Date().toISOString(),
    objects,
  };
  await writePrivateFileAtomic(
    join(dir, ARTIFACT_BACKUP_MANIFEST),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return manifest;
}

/** Backs up the artifact directory of the filesystem backend. */
export async function backupArtifactDirectory(options) {
  const root = requireAbsoluteDirectory(options.root, 'artifact root');
  await assertFilesystemArtifactRoot(root);
  const store = createFilesystemArtifactStore(root, options.storeOptions ?? {});
  return backupArtifactStore(store, options.backupDir, options);
}

export async function readArtifactBackupManifest(backupDir) {
  const dir = requireAbsoluteDirectory(backupDir, 'artifact backup directory');
  const manifest = JSON.parse(await readFile(join(dir, ARTIFACT_BACKUP_MANIFEST), 'utf8'));
  if (manifest?.format !== ARTIFACT_BACKUP_FORMAT || !Array.isArray(manifest.objects)) {
    throw new Error('artifact backup manifest has an unsupported format');
  }
  for (const item of manifest.objects) {
    if (
      typeof item?.handle !== 'string' ||
      !Number.isSafeInteger(item.size) ||
      item.size < 0 ||
      !/^[0-9a-f]{64}$/.test(String(item.sha256))
    ) {
      throw new Error('artifact backup manifest has an invalid entry');
    }
  }
  return manifest;
}

/**
 * Restores a backup made by backupArtifactStore into a target store. Every body is
 * checked against the manifest while it streams, written atomically through the
 * store and verified again at the target. Target objects that already match are
 * kept; a differing target object stops the restore unless overwrite is set.
 */
export async function restoreArtifactStore(backupDir, target, options = {}) {
  const dir = requireAbsoluteDirectory(backupDir, 'artifact backup directory');
  const manifest = options.manifest ?? (await readArtifactBackupManifest(dir));
  const backup = createFilesystemArtifactStore(
    join(dir, ARTIFACT_BACKUP_OBJECTS),
    options.storeOptions ?? {},
  );
  let restored = 0;
  let unchanged = 0;
  let bytes = 0;
  for (const item of manifest.objects) {
    const digest = { sha256: item.sha256, size: item.size };
    let present = true;
    try {
      await target.head(item.handle);
    } catch (error) {
      if (error?.code !== 'not_found') throw error;
      present = false;
    }
    if (present) {
      try {
        await target.verify(item.handle, digest);
        unchanged += 1;
        continue;
      } catch (error) {
        if (error?.code !== 'hash_mismatch' && error?.code !== 'size_mismatch') throw error;
        if (!options.overwrite) {
          throw new Error(`restore target holds different content for ${item.handle}`);
        }
      }
    }
    const written = await target.writeStream(
      item.handle,
      await backup.get(item.handle, digest),
      digest,
    );
    if (!sameDigest(written, digest)) {
      throw new Error(`artifact backup mismatch for ${item.handle}`);
    }
    await target.verify(item.handle, digest);
    restored += 1;
    bytes += item.size;
  }
  return { objects: manifest.objects.length, restored, unchanged, bytes };
}

/** Restores an artifact backup into the root directory of the filesystem backend. */
export async function restoreArtifactDirectory(options) {
  const root = requireAbsoluteDirectory(options.targetRoot, 'artifact target root');
  await mkdir(root, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  await assertFilesystemArtifactRoot(root);
  const target = createFilesystemArtifactStore(root, options.storeOptions ?? {});
  return restoreArtifactStore(options.backupDir, target, options);
}

export async function publishArtifactBytesToObjectStore(config, artifacts) {
  const client = createS3Client(config);
  await ensureS3Bucket(config);
  try {
    for (const artifact of artifacts) {
      const bytes = Buffer.from(artifact.bytes);
      const sha256 = artifact.sha256 ?? createHash('sha256').update(bytes).digest('hex');
      if (artifact.sha256) {
        const actual = createHash('sha256').update(bytes).digest('hex');
        if (actual !== artifact.sha256) {
          throw new Error(`artifact bytes mismatch for ${artifact.handle}`);
        }
      }
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: artifact.handle,
          Body: bytes,
          ContentLength: bytes.byteLength,
          Metadata: {
            'agentdb-sha256': sha256,
            'agentdb-size': String(bytes.byteLength),
          },
        }),
      );
    }
  } finally {
    client.destroy();
  }
}

export function securityCatalogForRestoreCompare(snapshot) {
  return normalizeSecuritySnapshot({
    ...snapshot,
    privileges: snapshot.privileges.filter(
      (row) => row.grantee !== 'agentdb_owner' && row.grantee !== 'agentdb_queue_owner',
    ),
  });
}

export async function captureSecurityCatalog(ownerQuery) {
  const entries = await Promise.all(
    Object.entries(SECURITY_SNAPSHOT_QUERIES).map(async ([name, sql]) => [
      name,
      (await ownerQuery(sql)).rows,
    ]),
  );
  const snapshot = normalizeSecuritySnapshot(Object.fromEntries(entries));
  assertSecurityInvariants(snapshot);
  return snapshot;
}

export async function captureCommitmentSnapshot(ownerQuery) {
  const rows = await ownerQuery(
    `SELECT
       (SELECT count(*)::int FROM core.runs) AS runs,
       (SELECT count(*)::int FROM core.events) AS events,
       (SELECT count(*)::int FROM core.artifacts) AS artifacts,
       (SELECT count(*)::int FROM core.message_outbound) AS outbox,
       (SELECT count(*)::int FROM core.work_items) AS dispatches,
       (SELECT count(*)::int FROM core.actions) AS actions,
       (SELECT coalesce(max(recorded_at)::text, '') FROM core.events) AS event_head,
       (SELECT md5(string_agg(version || ':' || sha256, ',' ORDER BY version))
          FROM core.schema_migrations) AS migration_digest`,
  );
  return rows.rows[0] ?? {};
}

export async function verifyArtifactCommitments(ownerQuery, store) {
  const rows = await ownerQuery(
    `SELECT storage_handle AS handle,
            encode(content_sha256, 'hex') AS sha256,
            byte_size::bigint AS byte_length
       FROM core.artifacts
      WHERE status = 'finalized'
        AND storage_backend IN ('filesystem', 's3')
      ORDER BY storage_handle`,
  );
  for (const row of rows.rows) {
    const handle = String(row.handle);
    const sha256 = String(row.sha256);
    const size = Number(row.byte_length);
    await store.verify(handle, { sha256, size });
  }
  return rows.rows.length;
}

export async function restoreIntoEmpty(options) {
  const {
    targetEnv,
    dumpPath,
    repoRoot,
    prepareTarget,
    objectStoreManifest,
    sourceObjectStore,
    targetObjectStore,
    artifactBackupDir,
    targetArtifactRoot,
  } = options;
  const paths = composePaths(repoRoot);
  if (typeof prepareTarget === 'function') {
    await prepareTarget({ paths, env: targetEnv });
  }
  await restoreDump({ paths, env: targetEnv, dumpPath, repoRoot });
  await reapplySecurityCatalog({ paths, env: targetEnv, repoRoot });
  if (objectStoreManifest && sourceObjectStore && targetObjectStore) {
    await restoreObjectStore(sourceObjectStore, targetObjectStore, objectStoreManifest);
  }
  let artifactRestore;
  if (artifactBackupDir && targetArtifactRoot) {
    artifactRestore = await restoreArtifactDirectory({
      backupDir: artifactBackupDir,
      targetRoot: targetArtifactRoot,
    });
  }
  return { targetEnv, dumpPath, objectStoreManifest, artifactRestore };
}
