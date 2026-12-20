import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { loadSchemaCompatibility } from '../../packages/db-core/src/compatibility/index.ts';
import {
  discoverCoreMigrations,
  runCoreMigrations,
} from '../../packages/db-core/src/migration/index.ts';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';

const root = dirname(process.argv[1]);
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function verifyInputs() {
  const proof = JSON.parse(readFileSync(join(root, 'provenance.json'), 'utf8'));
  assert.equal(proof.kind, 't02-isolated-migration-validation');
  assert.equal(hash(join(root, 'validate.cjs')), proof.bundleSha256);
  assert.equal(hash(join(root, 'release-manifest.json')), proof.manifestSha256);
  for (const [directory, expected] of [
    ['current', proof.migrations],
    ['baseline', proof.migrations.filter((item) => item.version <= '20261218000700')],
  ]) {
    const actual = discoverCoreMigrations(join(root, directory));
    assert.deepEqual(
      actual.map(({ identity, version, sha256 }) => ({ identity, version, sha256 })),
      expected,
    );
  }
  const manifest = JSON.parse(readFileSync(join(root, 'release-manifest.json'), 'utf8'));
  assert.deepEqual(
    manifest.core.migrations,
    proof.migrations.map((item) => item.identity),
  );
  return manifest;
}

async function execute(manifest) {
  // No host address or caller-selected database is accepted by this fixture.
  assert.equal(process.env.T02_ISOLATED_VALIDATION, 'approved');
  assert(process.env.POSTGRES_PASSWORD, 'Missing synthetic fixture authentication');
  const base = {
    host: 'postgres',
    port: 5432,
    database: 'agentdb',
    connectionTimeoutMillis: 5_000,
    query_timeout: 30_000,
    statement_timeout: 30_000,
  };
  const admin = new pg.Client({
    ...base,
    user: 'agentdb_local',
    password: process.env.POSTGRES_PASSWORD,
  });
  const deadline = setTimeout(() => {
    console.error('Isolated migration validation exceeded 120 seconds.');
    process.exit(1);
  }, 120_000);
  let phase = 'connect';
  try {
    await admin.connect();
    assert.equal(
      (await admin.query("SELECT to_regclass('core.schema_migrations') AS ledger")).rows[0].ledger,
      null,
    );
    phase = 'provision synthetic roles';
    const rolePassword = randomBytes(32).toString('hex');
    for (const sql of provisionRoleStatements({ [ROLE_CANARY_ENV]: rolePassword }))
      await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    const migrator = { ...base, user: 'agentdb_migrator', password: rolePassword };
    phase = 'baseline through 20261218000700';
    const baseline = await runCoreMigrations(join(root, 'baseline'), migrator, { mode: 'up' });
    assert.equal(
      baseline.applied.at(-1)?.identity,
      '20261218000700__hierarchical_token_and_spend_budgets',
    );
    const ledgerSql =
      'SELECT version, slug, sha256, applied_at FROM core.schema_migrations ORDER BY version';
    const prefix = (await admin.query(ledgerSql)).rows;
    phase = 'upgrade through 20261220000400';
    const upgrade = await runCoreMigrations(join(root, 'current'), migrator, { mode: 'up' });
    assert.deepEqual(
      upgrade.applied.map((item) => item.identity),
      [
        '20261218000800__shared_outbox_messaging',
        '20261218000900__event_envelopes_signals_and_evolution',
        '20261218010000__module_control_plane',
        '20261218020000__governance_hooks_and_business_rules',
        '20261219000000__identity_and_artifact_commands',
        '20261220000100__publication_commands',
        '20261220000200__worker_and_module_control',
        '20261220000300__query_admission_and_claim_payload',
        '20261220000400__recover_expired_delivery',
      ],
    );
    assert.deepEqual(upgrade.pending, []);
    const after = (await admin.query(ledgerSql)).rows;
    assert.deepEqual(
      after.filter((item) => item.version <= '20261218000700'),
      prefix,
    );
    assert.deepEqual(
      after.map((item) => `${item.version}__${item.slug}`),
      manifest.core.migrations,
    );
    phase = 'readiness and replay';
    const compatibility = await loadSchemaCompatibility(admin, manifest.core.minRequiredVersion);
    assert.equal(compatibility.compatible, true);
    const replay = await runCoreMigrations(join(root, 'current'), migrator, { mode: 'up' });
    assert.deepEqual(replay.applied, []);
    assert.deepEqual(replay.pending, []);
    assert.deepEqual((await admin.query(ledgerSql)).rows, after);
    phase = 'ledger and permission guards';
    await assert.rejects(
      admin.query('UPDATE core.schema_migrations SET applied_at = now()'),
      /schema_migrations is immutable/,
    );
    await assert.rejects(
      admin.query('DELETE FROM core.schema_migrations'),
      /schema_migrations is immutable/,
    );
    const privileges = (
      await admin.query(`SELECT
      c.relowner = (SELECT oid FROM pg_roles WHERE rolname='agentdb_owner') AS owner_ok,
      NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee=0) AS no_public,
      has_table_privilege('agentdb_api','core.schema_migrations','SELECT') AS api_read,
      NOT has_table_privilege('agentdb_api','core.schema_migrations','INSERT,UPDATE,DELETE') AS api_no_write,
      has_table_privilege('agentdb_coordinator','core.schema_migrations','SELECT') AS coordinator_read,
      NOT has_table_privilege('agentdb_coordinator','core.schema_migrations','INSERT,UPDATE,DELETE') AS coordinator_no_write,
      NOT has_table_privilege('agentdb_queue_api','core.schema_migrations','SELECT,INSERT,UPDATE,DELETE') AS queue_api_none,
      NOT has_table_privilege('agentdb_queue_coordinator','core.schema_migrations','SELECT,INSERT,UPDATE,DELETE') AS queue_coordinator_none
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='core' AND c.relname='schema_migrations'`)
    ).rows;
    assert.equal(privileges.length, 1);
    assert(Object.values(privileges[0]).every((value) => value === true));
    console.log(
      JSON.stringify({
        result: 'passed',
        upgraded: upgrade.applied.map((item) => item.identity),
        ledgerPreserved: true,
        replayNoop: true,
        readiness: compatibility,
        permissionGuards: true,
      }),
    );
  } catch (error) {
    // Never echo provisioning SQL, connection options or raw driver errors.
    const identity =
      typeof error.identity === 'string' && /^\d{14}__[a-z0-9_]+$/.test(error.identity)
        ? `; migration=${error.identity}`
        : '';
    const code =
      typeof error.code === 'string' && /^[A-Z0-9_]{2,20}$/.test(error.code)
        ? `; code=${error.code}`
        : '';
    throw new Error(`Isolated migration validation failed during: ${phase}${identity}${code}`);
  } finally {
    clearTimeout(deadline);
    await admin.end();
  }
}

async function main() {
  const manifest = verifyInputs();
  if (process.argv[2] === '--check') {
    console.log('Prepared bundle and migration input integrity verified; no database connection.');
    return;
  }
  assert.equal(
    process.argv[2],
    '--execute-isolated',
    'Execution requires the explicit isolated mode',
  );
  await execute(manifest);
}

main().catch((error) => {
  console.error(
    error.message.startsWith('Isolated migration validation failed during:')
      ? error.message
      : 'Prepared input or isolated execution guard failed.',
  );
  process.exitCode = 1;
});
