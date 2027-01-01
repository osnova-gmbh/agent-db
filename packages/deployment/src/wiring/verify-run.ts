import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import {
  discoverCoreMigrations,
  loadSchemaCompatibility,
  runCoreMigrations,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  normalizeSecuritySnapshot,
} from '@agentdb/db-core';
import { RELEASE_MANIFEST, pqPostgresTls } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { assertStorageEncryptionReady } from '../storage-encryption.js';
import { verifyInstalledExtensions, type InstalledExtensionCatalogRow } from '../verify.js';
import { artifactStoreSettingsFromConfig, assertArtifactStoreReady } from './artifact-store.js';
import { runtimeEnvFromConfig, secretValue } from './env.js';

function repoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

export async function runDeploymentVerify(config: AgentDbDeploymentConfig): Promise<void> {
  assertStorageEncryptionReady(config);
  const env = runtimeEnvFromConfig(config);
  const ssl = pqPostgresTls(env);
  const client = new pg.Client({
    ...(ssl ? { ssl } : {}),
    host: config.core.host,
    port: config.core.port,
    database: config.core.database,
    user: config.verifier.role,
    password: secretValue(env, config.verifier.password.envVar),
  });
  await client.connect();
  try {
    const migrations = discoverCoreMigrations(repoRoot());
    const state = await runCoreMigrations(
      repoRoot(),
      {
        ...(ssl ? { ssl } : {}),
        host: config.core.host,
        port: config.core.port,
        database: config.core.database,
        user: config.verifier.role,
        password: secretValue(env, config.verifier.password.envVar),
      },
      { mode: 'verify' },
    );
    if (state.pending.length > 0) {
      throw new Error(`pending migrations: ${state.pending.join(', ')}`);
    }
    if (state.verified.length !== migrations.length) {
      throw new Error('migration ledger mismatch');
    }
    const entries = await Promise.all(
      Object.entries(SECURITY_SNAPSHOT_QUERIES).map(async ([name, sql]) => [
        name,
        (await client.query(sql)).rows,
      ]),
    );
    assertSecurityInvariants(normalizeSecuritySnapshot(Object.fromEntries(entries)));
    const extensionRows = (
      await client.query<InstalledExtensionCatalogRow>(
        `SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema
           FROM pg_catalog.pg_extension e
           JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
          ORDER BY e.extname`,
      )
    ).rows;
    const extensionVerification = verifyInstalledExtensions({
      policy: RELEASE_MANIFEST.postgres.extensions,
      installedExtensions: extensionRows,
      enabledProfiles: config.extensionProfiles,
      requireBaseline: false,
    });
    if (!extensionVerification.ok) {
      const summary = extensionVerification.diagnostics
        .map((diagnostic) => `${diagnostic.code}(${diagnostic.extension}): ${diagnostic.message}`)
        .join('; ');
      throw new Error(`extension verification failed: ${summary}`);
    }
    const compatibility = await loadSchemaCompatibility(
      client,
      RELEASE_MANIFEST.core.minRequiredVersion,
    );
    if (!compatibility.compatible) {
      throw new Error('schema version compatibility failed');
    }
    const manifest = JSON.parse(
      readFileSync(join(repoRoot(), 'docs/release-manifest.json'), 'utf8'),
    );
    if (
      JSON.stringify(manifest.core.migrations) !== JSON.stringify(RELEASE_MANIFEST.core.migrations)
    ) {
      throw new Error('release manifest migration list mismatch');
    }
    if (JSON.stringify(manifest.postgres) !== JSON.stringify(RELEASE_MANIFEST.postgres)) {
      throw new Error('release manifest postgres policy mismatch');
    }
  } finally {
    await client.end();
  }
  await assertArtifactStoreReady(artifactStoreSettingsFromConfig(config, env));
}
