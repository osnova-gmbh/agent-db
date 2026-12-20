import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { disposableComposeProjectName } from '@agentdb/deployment';
import { runCommand } from '../../scripts/compose.mjs';
import { GATES } from '../../scripts/validate-packaged-runtime.mjs';
import { ensureS3TestServerImage } from '../../scripts/s3-test-server-image.mjs';
import {
  cleanupByLabels,
  composeDir,
  ensureEnv,
  readEnvFile,
  runCompose,
} from '../../scripts/hndb.mjs';
import {
  apiBase,
  expectArtifactReadable,
  expectEmptyArtifactRoot,
  expectStoredFile,
  expectStoredObject,
  restartServices,
  verifyTenantSeparation,
  type UploadedArtifact,
} from './packaged-runtime-artifacts.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const uniqueId = randomBytes(4).toString('hex');
const project = disposableComposeProjectName('packaged-runtime', uniqueId);
const owner = `packaged-runtime-${uniqueId}`;
const envFile = join(composeDir, '.env.standalone');
const s3Override = fileURLToPath(
  new URL('../fixtures/compose/s3-test-server.yaml', import.meta.url),
);

// The stack runs the filesystem artifact store unless AGENTDB_TEST_ARTIFACT_STORE=s3,
// which replaces MinIO with the versitygw test server from the compose override.
const artifactStore = process.env.AGENTDB_TEST_ARTIFACT_STORE ?? 'filesystem';
if (artifactStore !== 'filesystem' && artifactStore !== 's3') {
  throw new Error('AGENTDB_TEST_ARTIFACT_STORE must be filesystem or s3');
}
const filesystem = artifactStore === 'filesystem';
const bucket = `agentdb-artifacts-${uniqueId}`;

type GateLine = { gate?: string; status?: string; evidence?: Record<string, unknown> };

function artifactStoreEnv(): Record<string, string> {
  if (filesystem) return { AGENTDB_ARTIFACT_STORE: 'filesystem' };
  return {
    AGENTDB_ARTIFACT_STORE: 's3',
    // Further host-specific overrides given by the caller apply after the S3 server.
    AGENTDB_TEST_STANDALONE_COMPOSE_OVERRIDE_FILE: [
      s3Override,
      process.env.AGENTDB_TEST_STANDALONE_COMPOSE_OVERRIDE_FILE,
    ]
      .filter(Boolean)
      .join(delimiter),
    AGENTDB_OBJECT_STORE_BUCKET: bucket,
    // Fresh per run; they reach the containers only through the compose environment.
    AGENTDB_OBJECT_STORE_ACCESS_KEY: `test${randomBytes(8).toString('hex')}`,
    AGENTDB_OBJECT_STORE_SECRET_KEY: randomBytes(24).toString('hex'),
  };
}

function gateEnv(base: Record<string, string>) {
  return {
    ...process.env,
    ...base,
    COMPOSE_PROJECT_NAME: project,
    AGENTDB_COMPOSE_OWNER: owner,
    AGENTDB_CLEANUP_PERMITTED: 'true',
    AGENTDB_PG_HOST: '127.0.0.1',
    AGENTDB_PG_VOLUME: `${project}_pg`,
    AGENTDB_ARTIFACT_VOLUME: `${project}_artifacts`,
    AGENTDB_PG_NETWORK: `${project}_net`,
    AGENTDB_API_HOST_PORT: '18148',
    AGENTDB_API_PROBE_HOST_PORT: '18149',
    AGENTDB_COORDINATOR_PROBE_HOST_PORT: '18150',
    POSTGRES_HOST_PORT: '55467',
    ...artifactStoreEnv(),
  };
}

async function runGates(env: NodeJS.ProcessEnv): Promise<GateLine[]> {
  const child = spawn(process.execPath, ['scripts/validate-packaged-runtime.mjs'], {
    cwd: repoRoot,
    env,
    shell: false,
    windowsHide: true,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const lines = stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GateLine);
  for (const gate of GATES) {
    const status = lines.find((line) => line.gate === gate)?.status;
    if (status !== 'PASS') {
      throw new Error(`Gate ${gate} did not pass:\n${stdout}\n${stderr}`);
    }
  }
  expect(code, `${stdout}\n${stderr}`).toBe(0);
  return lines;
}

function gateArtifact(lines: GateLine[]): UploadedArtifact & { otherTenantId: string } {
  const evidence = lines.find((line) => line.gate === 'artifact-upload')?.evidence ?? {};
  for (const key of ['tenantId', 'otherTenantId', 'uploadId', 'artifactId', 'sha256']) {
    expect(typeof evidence[key], `artifact-upload evidence ${key}`).toBe('string');
  }
  expect(typeof evidence['byteLength']).toBe('number');
  return evidence as unknown as UploadedArtifact & { otherTenantId: string };
}

async function expectStored(env: NodeJS.ProcessEnv, artifact: UploadedArtifact, bytes?: Buffer) {
  if (filesystem) await expectStoredFile(env, artifact, bytes);
  else await expectStoredObject(env, bucket, artifact);
}

/**
 * The PG17 baseline no longer seeds a bootstrap administrator, so bind the test-only
 * `platform-admin` token (AGENTDB_TEST_IDENTITY_TOKENS) to an active platform_admin
 * principal through the database superuser before the gates create tenants.
 */
async function seedPlatformAdmin(env: NodeJS.ProcessEnv): Promise<void> {
  const sql = `
    INSERT INTO core.principals (principal_id, kind, display_name)
    VALUES ('11111111-1111-4111-8111-111111111111', 'platform_admin', 'Packaged runtime test administrator')
    ON CONFLICT (principal_id) DO NOTHING;
    INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
    VALUES ('11111111-1111-4111-8111-111111111111', 'agentdb.local', 'platform-admin',
            'packaged-runtime-test-admin', 'ML-DSA-65')
    ON CONFLICT (issuer, subject) DO NOTHING;`;
  await runCompose(
    [
      'exec',
      '-T',
      'postgres',
      'psql',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      env['POSTGRES_USER'] ?? 'postgres',
      '-d',
      env['POSTGRES_DB'] ?? 'agentdb',
      '-c',
      sql,
    ],
    false,
    env,
  );
}

describe(`packaged runtime acceptance (${artifactStore} artifact store)`, () => {
  it('verifies the standalone stack and passes packaged runtime gates', async () => {
    if (!filesystem) await ensureS3TestServerImage();
    ensureEnv(false);
    const baseEnv = readEnvFile(envFile);
    const env = gateEnv(baseEnv);
    try {
      try {
        await runCompose(['up', '-d', '--build', '--wait'], false, env);
      } catch (error) {
        const logs = await runCompose(['logs', '--no-color'], false, env).catch((logError) => ({
          stdout: '',
          stderr: logError instanceof Error ? logError.message : String(logError),
        }));
        throw new Error(`packaged runtime startup failed:\n${logs.stdout}\n${logs.stderr}`, {
          cause: error,
        });
      }
      const services = (await runCompose(['ps', '--all', '--services'], false, env)).stdout
        .split(/\r?\n/)
        .filter(Boolean);
      if (!filesystem) {
        expect(services).toContain('s3-test-server');
        expect(services).not.toContain('minio');
      }
      const verify = await runCommand(process.execPath, ['scripts/hndb.mjs', 'verify'], {
        cwd: repoRoot,
        env,
      });
      expect(verify.stdout.trim()).toBe('verify ok');
      await seedPlatformAdmin(env);

      let gateLines: GateLine[];
      try {
        gateLines = await runGates(env);
      } catch (error) {
        // A failed gate names only the HTTP status; the service logs say why.
        const logs = await runCompose(['logs', '--no-color', '--tail', '120'], false, env).catch(
          (logError) => ({
            stdout: '',
            stderr: logError instanceof Error ? logError.message : String(logError),
          }),
        );
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}\n--- service logs ---\n${logs.stdout}\n${logs.stderr}`,
          { cause: error },
        );
      }
      const gateUpload = gateArtifact(gateLines);
      await expectStored(env, gateUpload);
      if (!filesystem) await expectEmptyArtifactRoot(env);

      const separated = await verifyTenantSeparation({
        env,
        owner: { token: 'ada', tenantId: gateUpload.tenantId },
        other: { token: 'bev', tenantId: gateUpload.otherTenantId },
        filesystem,
      });
      if (!filesystem) await expectStoredObject(env, bucket, separated.artifact);

      // Restart survival: artifacts written before the restart read back unchanged.
      await restartServices(env);
      const base = apiBase(env);
      await expectArtifactReadable(base, 'ada', gateUpload);
      const reread = await expectArtifactReadable(base, 'ada', separated.artifact);
      expect(reread.equals(separated.bytes)).toBe(true);
      await expectStored(env, gateUpload);
      await expectStored(env, separated.artifact, separated.bytes);
      if (!filesystem) await expectEmptyArtifactRoot(env);
    } finally {
      const cleanupErrors: unknown[] = [];
      try {
        await runCompose(['down', '-v', '--remove-orphans'], false, env);
      } catch (error) {
        cleanupErrors.push(error);
      }
      try {
        await cleanupByLabels(env, owner);
      } catch (error) {
        cleanupErrors.push(error);
      }
      try {
        await rm(envFile, { force: true });
      } catch (error) {
        cleanupErrors.push(error);
      }
      if (cleanupErrors.length > 0) {
        throw new AggregateError(cleanupErrors, 'packaged runtime cleanup failed');
      }
    }
  }, 1_500_000);
});
