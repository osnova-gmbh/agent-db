import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import {
  discoverCoreMigrations,
  evaluateComponentCompatibility,
  runCoreMigrations,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  normalizeSecuritySnapshot,
} from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { artifactStoreSettingsFromConfig, assertArtifactStoreReady } from './artifact-store.js';
import { runtimeEnvFromConfig, secretValue } from './env.js';

function repoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

export async function runDeploymentVerify(config: AgentDbDeploymentConfig): Promise<void> {
  const env = runtimeEnvFromConfig(config);
  const client = new pg.Client({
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
    const entries = await Promise.all(
      Object.entries(SECURITY_SNAPSHOT_QUERIES).map(async ([name, sql]) => [
        name,
        (await client.query(sql)).rows,
      ]),
    );
    assertSecurityInvariants(normalizeSecuritySnapshot(Object.fromEntries(entries)));
    const componentRows = (
      await client.query(
        'SELECT component, version, metadata FROM core.component_versions ORDER BY component',
      )
    ).rows;
    const compatibility = evaluateComponentCompatibility(
      RELEASE_MANIFEST.components,
      componentRows,
    );
    if (!compatibility.compatible) {
      throw new Error('component compatibility failed');
    }
    const manifest = JSON.parse(
      readFileSync(join(repoRoot(), 'docs/release-manifest.json'), 'utf8'),
    );
    if (
      JSON.stringify(manifest.core.migrations) !==
        JSON.stringify(RELEASE_MANIFEST.core.migrations) ||
      JSON.stringify(migrations.map(({ identity }) => identity)) !==
        JSON.stringify(RELEASE_MANIFEST.core.migrations)
    ) {
      throw new Error('release manifest migration list mismatch');
    }
  } finally {
    await client.end();
  }
  await assertArtifactStoreReady(artifactStoreSettingsFromConfig(config, env));
}
