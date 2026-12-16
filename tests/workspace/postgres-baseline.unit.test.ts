import { expect, it } from 'vitest';
import { readdir } from 'node:fs/promises';
import { POSTGRES_FIXTURE_PROOFS, REUSABLE_POSTGRES_FILES } from '../postgres-fixture-files.ts';
import { fixtureWorkers } from '../postgres-fixture-workers.ts';
import { matchesS3TestServerRecipe } from '../../scripts/s3-test-server-image.mjs';
import { fixtureConnection } from './postgres-baseline.env.ts';
import { isOwnedColdGovernance } from './query-wait-stack.helpers.ts';
import {
  databaseBootstrapStatements,
  validateBaseline,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

const baseline: PostgresBaseline = {
  runId: 'aabbccddeeff',
  project: 'agentdb-fixture-pilot-aabbccddeeff',
  port: 55783,
  adminPassword: 'a'.repeat(32),
  rolePassword: 'b'.repeat(32),
};

it('binds cold governance isolation to a generated project and non-shared port', () => {
  const project = `invoice-governance-owned-${'a'.repeat(32)}`;
  expect(isOwnedColdGovernance(project, 55784)).toBe(true);
  for (const [name, port] of [
    ['invoice-governance-tests', 55784],
    [project, 55539],
    [project, 55591],
    [project, 5432.5],
    [project, 65536],
    ['invoice-governance-owned-live', 55784],
  ] as const)
    expect(isOwnedColdGovernance(name, port)).toBe(false);
});

it.each([
  { project: 'user-production' },
  { port: 5432.1 },
  { runId: '../live' },
  { adminPassword: 'unvalidated' },
  { rolePassword: 'unvalidated' },
])('rejects a forged fixture endpoint or ownership boundary: %o', (override) => {
  expect(() => validateBaseline({ ...baseline, ...override })).toThrow('Invalid owned');
});

it('limits bootstrap statements to a validated generated database', () => {
  const database = 'agentdb_pilot_aabbccddeeff_001122334455';
  const sql = databaseBootstrapStatements(database).join('\n');
  expect(sql).toContain('target name := current_database()');
  expect(sql).toContain(`GRANT CREATE ON DATABASE "${database}" TO agentdb_queue_owner;`);
  expect(sql).not.toContain('DATABASE agentdb ');
  expect(() => databaseBootstrapStatements('agentdb"; DROP DATABASE live;--')).toThrow(
    'Invalid owned',
  );
});

it('rejects routing to a database not registered by this test worker', () => {
  expect(() =>
    fixtureConnection(
      { AGENTDB_TEST_FIXTURE_DATABASE: 'agentdb_pilot_aabbccddeeff_001122334455' },
      { host: '127.0.0.1', user: 'agentdb_api', database: 'agentdb' },
    ),
  ).toThrow('not owned by this test worker');
});

it.each([
  { recipe: 'current', revision: '830eaa9e09dc69ac2c9305d27bc1682d264f83c9', expected: true },
  { recipe: 'previous', revision: '830eaa9e09dc69ac2c9305d27bc1682d264f83c9', expected: false },
  { recipe: 'current', revision: 'another-source', expected: false },
  { recipe: 'current', revision: undefined, expected: false },
])('reuses the S3 test server image only for the current recipe and source: %o', (image) => {
  expect(
    matchesS3TestServerRecipe(
      {
        'io.agentdb.fixture.recipe-sha256': image.recipe,
        ...(image.revision ? { 'org.opencontainers.image.revision': image.revision } : {}),
      },
      'current',
    ),
  ).toBe(image.expected);
});

it('keeps every PostgreSQL file runnable and migration/lifecycle proofs cold', async () => {
  const files = (await readdir(new URL('.', import.meta.url)))
    .filter((file) => file.endsWith('.postgres.test.ts'))
    .map((file) => `tests/workspace/${file}`);
  const reused = new Set([...REUSABLE_POSTGRES_FILES, POSTGRES_FIXTURE_PROOFS]);
  const cold = files.filter((file) => !reused.has(file));
  expect(REUSABLE_POSTGRES_FILES).toHaveLength(65);
  expect(reused.size).toBe(66);
  expect(files).toHaveLength(128);
  expect(cold).toHaveLength(62);
  expect(cold).toContain('tests/workspace/mixed-queue-recovery.postgres.test.ts');
  expect(cold).toContain('tests/workspace/connection-recovery.postgres.test.ts');
  expect(cold).toContain('tests/workspace/module-platform-contract.postgres.test.ts');
  expect(cold).toContain('tests/workspace/named-database-install.postgres.test.ts');
  expect(cold).toContain('tests/workspace/effect-capability-grants.postgres.test.ts');
  expect(cold).toContain('tests/workspace/capability-administration.postgres.test.ts');
  expect(cold).toContain('tests/workspace/cohort-lifecycle-api.postgres.test.ts');
  expect(cold).toContain('tests/workspace/runtime-policy.postgres.test.ts');
  expect(cold).toContain('tests/workspace/runtime-journal-artifacts.postgres.test.ts');
  expect(cold).toContain('tests/workspace/governance-security.postgres.test.ts');
  expect(cold).toContain('tests/workspace/governance-settings.postgres.test.ts');
  expect(cold).toContain('tests/workspace/processing-batch.postgres.test.ts');
  expect(cold).toContain('tests/workspace/settled-action-evidence.postgres.test.ts');
  expect(cold).toContain('tests/workspace/queue-search-path.postgres.test.ts');
  expect(cold).toContain('tests/workspace/message-batch.postgres.test.ts');
  expect(cold).toContain('tests/workspace/universal-policy-late.postgres.test.ts');
  expect(cold).toContain('tests/workspace/universal-policy-late-rejections.postgres.test.ts');
  expect([...reused].every((file) => files.includes(file))).toBe(true);
  expect(
    files.filter((file) => file.includes('.upgrade.')).every((file) => cold.includes(file)),
  ).toBe(true);
  for (const proof of [
    'universal-policy',
    'universal-policy-evidence',
    'universal-policy-freshness',
    'universal-policy-identity',
    'universal-policy-reviews',
    'universal-policy-worker',
    'wait-continuation',
    'queued-wait-continuation',
    'wait-requirement-authority',
    'application-initialization',
    'checkpoint-publication-recovery',
    'invoice-package',
    'migration-runner',
    'queue-install',
    'roles-provision',
    'process-restart-recovery',
    'recovery-freeze-backup',
  ]) {
    expect(cold).toContain(`tests/workspace/${proof}.postgres.test.ts`);
  }
});

it('bounds reusable test workers to one or two', () => {
  expect(fixtureWorkers(undefined)).toBe(2);
  expect(fixtureWorkers('1')).toBe(1);
  expect(fixtureWorkers('2')).toBe(2);
  for (const invalid of ['0', '3', '1.5', '-1', 'two', '']) {
    expect(() => fixtureWorkers(invalid)).toThrow('must be 1 or 2');
  }
});
