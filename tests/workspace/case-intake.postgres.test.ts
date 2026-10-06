import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { bindBaselineEnv, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ARTIFACT_A,
  ARTIFACT_MISSING,
  INTAKE_A,
  INTAKE_B,
  INBOX_A,
  SHA_A,
  TENANT_A,
  TENANT_B,
  countRows,
  env,
  expectRejectedWrite,
  intakeInsertSql,
  migratorConfig,
  paths,
  repoRoot,
  seedIntakeFixtures,
  snapshotCounts,
  tableExists,
  withTenantRequest,
} from './case-intake.helpers.ts';

describe('case intake storage migration (WS2-T02)', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(repoRoot, migratorConfig());
    }
    await seedIntakeFixtures();
  }, 180_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 60_000);

  it('creates case_intakes and the later resolution side tables', async () => {
    expect(await tableExists('case_intakes')).toBe(true);
    expect(await tableExists('case_resolution_candidates')).toBe(true);
  });

  it('records latest schema component version after full migration', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain('000178__optional_database_modules_release');
  });

  it('assigns agentdb_owner and runtime SELECT-only grants', async () => {
    const owner = await composeQuery(
      `SELECT tableowner FROM pg_tables WHERE schemaname = 'core' AND tablename = 'case_intakes';`,
      { paths, env },
    );
    expect(owner.stdout).toContain('agentdb_owner');
    const grants = await composeQuery(
      `SELECT
         has_table_privilege('agentdb_api', 'core.case_intakes', 'SELECT') AS api_read,
         NOT has_table_privilege('agentdb_api', 'core.case_intakes', 'INSERT,UPDATE,DELETE') AS api_no_write,
         has_table_privilege('agentdb_coordinator', 'core.case_intakes', 'SELECT') AS coordinator_read,
         NOT has_table_privilege('agentdb_coordinator', 'core.case_intakes', 'INSERT,UPDATE,DELETE') AS coordinator_no_write;`,
      { paths, env },
    );
    expect(grants.stdout).toMatch(/t\s+\|\s+t\s+\|\s+t\s+\|\s+t/);
  });

  it('persists intake linked to inbox receipt and artifact commitment', async () => {
    await composeQuery(intakeInsertSql(), { paths, env });
    const row = await composeQuery(
      `SELECT lifecycle, quarantine_status, artifact_byte_length, inbox_id IS NOT NULL AS has_inbox
         FROM core.case_intakes
        WHERE tenant_id = '${TENANT_A}'::uuid AND intake_id = '${INTAKE_A}'::uuid;`,
      { paths, env },
    );
    expect(row.stdout).toMatch(/accepted\s+\|\s+none\s+\|\s+12\s+\|\s+t/);
  });

  it('allows inbox-less intake for API or upload sources', async () => {
    const before = await snapshotCounts();
    await composeQuery(
      intakeInsertSql({
        intakeId: '77777777-7777-4777-8777-777777777777',
        externalEventId: 'evt-upload-001',
        inboxId: null,
      }),
      { paths, env },
    );
    expect(await countRows('case_intakes')).toBe(before.intakes + 1);
  });

  it('isolates intakes across tenants under forced RLS', async () => {
    const visible = await withTenantRequest(async (client) => {
      const result = await client.query(
        `SELECT count(*)::int AS n FROM core.case_intakes WHERE intake_id = $1::uuid`,
        [INTAKE_A],
      );
      return Number(result.rows[0]?.['n']);
    }, TENANT_B);
    expect(visible).toBe(0);
    const hidden = await withTenantRequest(async (client) => {
      const result = await client.query(
        `SELECT count(*)::int AS n FROM core.case_intakes WHERE intake_id = $1::uuid`,
        [INTAKE_A],
      );
      return Number(result.rows[0]?.['n']);
    }, TENANT_A);
    expect(hidden).toBe(1);
  });

  it('denies runtime INSERT under tenant request scope', async () => {
    const before = await snapshotCounts();
    await expect(
      withTenantRequest(async (client) => {
        await client.query(
          `INSERT INTO core.case_intakes (
             tenant_id, intake_id, source, external_event_id, artifact_id,
             artifact_sha256, artifact_byte_length, artifact_media_type,
             artifact_classification, source_type
           ) VALUES (
             $1::uuid, $2::uuid, 'email', 'evt-runtime-deny', $3::uuid,
             decode($4, 'hex'), 12, 'message/rfc822', 'internal', 'email.inbound'
           )`,
          [TENANT_A, INTAKE_B, ARTIFACT_A, SHA_A],
        );
      }),
    ).rejects.toThrow();
    expect(await countRows('case_intakes')).toBe(before.intakes);
  });

  it('does not create cases when persisting intake rows', async () => {
    const casesBefore = await countRows('cases');
    await composeQuery(
      intakeInsertSql({
        intakeId: '88888888-8888-4888-8888-888888888888',
        externalEventId: 'evt-no-case',
        inboxId: null,
      }),
      { paths, env },
    );
    expect(await countRows('cases')).toBe(casesBefore);
  });
});

describe('case intake integrity constraints (WS2-T02)', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(repoRoot, migratorConfig());
    }
    await seedIntakeFixtures();
    await composeQuery(intakeInsertSql(), { paths, env });
  }, 180_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 60_000);

  it('enforces dedup and one intake per inbox receipt', async () => {
    const before = await snapshotCounts();
    await expectRejectedWrite(intakeInsertSql({ intakeId: INTAKE_B }), before);
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-different-key-same-inbox',
      }),
      before,
    );
  });

  it('rejects cross-tenant artifact and inbox references', async () => {
    const before = await snapshotCounts();
    await expectRejectedWrite(
      intakeInsertSql({
        tenantId: TENANT_B,
        intakeId: INTAKE_B,
        externalEventId: 'evt-cross-artifact',
        artifactId: ARTIFACT_A,
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        tenantId: TENANT_B,
        intakeId: INTAKE_B,
        externalEventId: 'evt-cross-inbox',
        inboxId: `'${INBOX_A}'`,
      }),
      before,
    );
  });

  it('rejects valid-length SHA and grouped commitment mismatches', async () => {
    const before = await snapshotCounts();
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-sha-mismatch',
        artifactSha256: 'b'.repeat(64),
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-length-mismatch',
        artifactByteLength: 99,
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-media-mismatch',
        artifactMediaType: 'application/pdf',
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-class-mismatch',
        artifactClassification: 'restricted',
      }),
      before,
    );
  });

  it('rejects missing artifact rows and orphan quarantine states', async () => {
    const before = await snapshotCounts();
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-missing-artifact',
        artifactId: ARTIFACT_MISSING,
        artifactSha256: 'd'.repeat(64),
        artifactByteLength: 1,
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-quarantine-no-reason',
        quarantineStatus: 'quarantined',
        quarantinedAt: '2026-01-02T03:04:05Z',
      }),
      before,
    );
    await expectRejectedWrite(
      intakeInsertSql({
        intakeId: INTAKE_B,
        externalEventId: 'evt-quarantine-blank-reason',
        quarantineStatus: 'quarantined',
        quarantinedAt: '2026-01-02T03:04:05Z',
        quarantineReasonCode: '   ',
      }),
      before,
    );
  });

  it('rejects receipt identity updates while allowing lifecycle mutation', async () => {
    const before = await snapshotCounts();
    await expect(
      composeQuery(
        `UPDATE core.case_intakes SET source = 'webhook'
          WHERE tenant_id = '${TENANT_A}'::uuid AND intake_id = '${INTAKE_A}'::uuid;`,
        { paths, env },
      ),
    ).rejects.toThrow(/invalid_transition|case_intake_receipt/i);
    expect(await countRows('case_intakes')).toBe(before.intakes);
    await composeQuery(
      `UPDATE core.case_intakes
          SET lifecycle = 'normalizing',
              fingerprint = decode(repeat('c', 64), 'hex'),
              version = 2,
              updated_at = clock_timestamp()
        WHERE tenant_id = '${TENANT_A}'::uuid AND intake_id = '${INTAKE_A}'::uuid;`,
      { paths, env },
    );
    const row = await composeQuery(
      `SELECT lifecycle, version, encode(fingerprint, 'hex') AS fingerprint
         FROM core.case_intakes
        WHERE tenant_id = '${TENANT_A}'::uuid AND intake_id = '${INTAKE_A}'::uuid;`,
      { paths, env },
    );
    expect(row.stdout).toMatch(/normalizing\s+\|\s+2\s+\|\s+c{64}/);
  });
});
