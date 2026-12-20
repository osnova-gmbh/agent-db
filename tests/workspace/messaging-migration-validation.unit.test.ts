import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';
import {
  composeConfig,
  prepareSnapshot,
} from '../../scripts/prepare-messaging-migration-validation.mjs';

let snapshot: string;
beforeAll(async () => {
  snapshot = await prepareSnapshot();
});

function probe(mode = '--check') {
  return spawnSync(process.execPath, [join(snapshot, 'validate.cjs'), mode], {
    encoding: 'utf8',
    timeout: 10_000,
    env: { ...process.env, T02_ISOLATED_VALIDATION: '', POSTGRES_PASSWORD: '' },
  });
}

describe('isolated messaging migration preparation', () => {
  it('packages the current production runner and verifies inputs without a database', () => {
    const result = probe();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('no database connection');
    const proof = JSON.parse(readFileSync(join(snapshot, 'provenance.json'), 'utf8'));
    expect(Object.keys(proof.sourceInputHashes)).toContain(
      'packages/db-core/src/migration/runner.ts',
    );
    expect(proof.migrations.map((migration: { identity: string }) => migration.identity)).toEqual(
      RELEASE_MANIFEST.core.migrations,
    );
    expect(proof.migrations.at(-1).identity).toBe(
      '20261220000000__publication_cohort_and_worker_readiness_commands',
    );
    execFileSync(process.execPath, ['--check', join(snapshot, 'validate.cjs')]);
  });

  it('rejects altered baseline SQL before database execution', () => {
    const file = join(
      snapshot,
      'baseline/migrations/core/20261218000700__hierarchical_token_and_spend_budgets.sql',
    );
    const original = readFileSync(file);
    try {
      writeFileSync(file, Buffer.concat([original, Buffer.from('\n-- altered\n')]));
      const result = probe();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Prepared input or isolated execution guard failed');
    } finally {
      writeFileSync(file, original);
    }
  });

  it('requires explicit isolated execution approval before connecting', () => {
    const result = probe('--execute-isolated');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('isolated execution guard failed');
    expect(result.stderr).not.toContain('connect');
  });

  it('keeps both services isolated and within the combined resource budget', () => {
    const config = composeConfig(snapshot);
    expect(Object.keys(config.services)).toEqual(['postgres', 'validator']);
    const services = Object.values(config.services);
    expect(services.reduce((sum, service) => sum + service.cpus, 0)).toBe(1);
    expect(services.reduce((sum, service) => sum + Number.parseInt(service.mem_limit), 0)).toBe(
      1024,
    );
    for (const service of services) {
      expect(service).not.toHaveProperty('ports');
      expect(service).not.toHaveProperty('build');
      expect(service.pull_policy).toBe('never');
      expect(service.memswap_limit).toBe(service.mem_limit);
      expect(service.labels['com.cogit.thread']).toBe('T02');
      expect(service.labels['board.thread']).toBe('T02');
      expect(service.networks).toEqual(['isolated']);
    }
    expect(config.networks.isolated.internal).toBe(true);
    expect(config.networks.isolated.labels['board.thread']).toBe('T02');
    expect(config.volumes.data.labels['board.thread']).toBe('T02');
    expect(config.networks.isolated.ipam.config[0].subnet).toBe('10.253.240.0/28');
    expect(config.services.validator.volumes[0].read_only).toBe(true);
    expect(config.services.validator.read_only).toBe(true);
  });
});
