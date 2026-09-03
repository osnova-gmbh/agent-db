import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FORBIDDEN_QUEUE_EXPORTS,
  PG_BOSS_PACKAGE_VERSION,
  PG_BOSS_SCHEMA_VERSION,
  PUBLIC_QUEUE_EXPORTS,
  assertTransportOnlyExports,
} from '@agentdb/queue-boundary';
import { PREFLIGHT_ERROR, preflightDocker } from '../../scripts/compose.mjs';
import {
  SPIKE_OWNER_ROLE,
  SPIKE_RUNTIME_ROLE,
  runPgBossSpike,
} from '../../scripts/pgboss-spike.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('queue-boundary export allowlist', () => {
  it('publishes transport/version/lifecycle names only', async () => {
    const mod = await import('@agentdb/queue-boundary');
    assertTransportOnlyExports(Object.keys(mod));
    expect(Object.keys(mod).sort()).toEqual([...PUBLIC_QUEUE_EXPORTS].sort());
    expect(PG_BOSS_PACKAGE_VERSION).toBe('12.27.0');
    expect(PG_BOSS_SCHEMA_VERSION).toBe(37);
    expect(FORBIDDEN_QUEUE_EXPORTS).toEqual(
      expect.arrayContaining(['send', 'fetch', 'complete', 'work', 'dispatch', 'attempt', 'query']),
    );
  });
});

describe('docker preflight', () => {
  it('fails explicitly when Docker is missing instead of skipping', async () => {
    await expect(
      preflightDocker({
        ...process.env,
        AGENTDB_DOCKER_BIN: join(repoRoot, 'definitely-missing-docker'),
      }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });
});

describe('pg-boss PostgreSQL 17 boundary', () => {
  it('installs as fixture owner and denies runtime DDL/migration', async () => {
    expect(SPIKE_OWNER_ROLE.startsWith('spike_only_')).toBe(true);
    expect(SPIKE_RUNTIME_ROLE.startsWith('spike_only_')).toBe(true);
    expect(SPIKE_OWNER_ROLE).not.toMatch(/agentdb_/);
    const evidence = await runPgBossSpike();
    expect(evidence.packageVersion).toBe('12.27.0');
    expect(evidence.schemaVersion).toBe(37);
    expect(evidence.runtimeVersion).toBe(37);
    expect(evidence.schemaExistsBefore).toBe('f');
    expect(evidence.schemaOwner).toBe(SPIKE_OWNER_ROLE);
    expect(evidence.tableOwners).toEqual([SPIKE_OWNER_ROLE]);
    expect(evidence.ddlDenied).toMatch(/42501|permission denied|must be owner/i);
    expect(evidence.migrateDenied).toBeTruthy();
  }, 180_000);
});
