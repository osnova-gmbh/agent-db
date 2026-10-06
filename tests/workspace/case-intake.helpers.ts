import { fixtureConnection, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { composePaths } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const port = 55443;
export const CANARY = 'CANARY_case_intake_do_not_print';
export const TENANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const TENANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const WORKSPACE_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const WORKSPACE_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const INBOX_A = '11111111-1111-4111-8111-111111111111';
export const INBOX_B = '22222222-2222-4222-8222-222222222222';
export const INBOX_UPGRADE = '88888888-8888-4888-8888-888888888888';
export const ARTIFACT_A = '33333333-3333-4333-8333-333333333333';
export const ARTIFACT_B = '44444444-4444-4444-8444-444444444444';
export const ARTIFACT_UPGRADE = '99999999-9999-4999-8999-999999999999';
export const ARTIFACT_MISSING = '12121212-1212-4212-8212-121212121212';
export const INTAKE_A = '55555555-5555-4555-8555-555555555556';
export const INTAKE_B = '66666666-6666-4666-8666-666666666666';
export const SHA_A = 'a'.repeat(64);
export const SHA_B = 'b'.repeat(64);
export const SHA_UPGRADE = 'c'.repeat(64);

export const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws2-case-intake',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_ws2_case_intake_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws2_case_intake_net',
};

export function migratorConfig(): pg.ClientConfig {
  return fixtureConnection(env, {
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  });
}

export function apiClient(): pg.Client {
  return new pg.Client(
    fixtureConnection(env, {
      host: '127.0.0.1',
      port,
      user: 'agentdb_api',
      password: CANARY,
      database: 'agentdb',
    }),
  );
}

export async function seedIntakeFixtures() {
  await composeQuery(
    `INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES ('${ACTOR}', 'user', 'active', 'Intake tester')
     ON CONFLICT (principal_id) DO NOTHING;
     INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
     VALUES
       ('${TENANT_A}', 'intake-a', 'Intake A', 'active', 1),
       ('${TENANT_B}', 'intake-b', 'Intake B', 'active', 1)
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES
       ('${TENANT_A}', '${WORKSPACE_A}', 'default', 'Default', true, 'active'),
       ('${TENANT_B}', '${WORKSPACE_B}', 'default', 'Default', true, 'active')
     ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
     INSERT INTO core.memberships (
       tenant_id, membership_id, principal_id, workspace_id, role_name, valid_from
     ) VALUES
       ('${TENANT_A}', '77777777-7777-4777-8777-777777777771', '${ACTOR}', '${WORKSPACE_A}',
        'tenant_admin', clock_timestamp()),
       ('${TENANT_B}', '77777777-7777-4777-8777-777777777772', '${ACTOR}', '${WORKSPACE_B}',
        'tenant_admin', clock_timestamp())
     ON CONFLICT (tenant_id, membership_id) DO NOTHING;
     INSERT INTO core.inbox_messages (tenant_id, inbox_id, source, message_key)
     VALUES
       ('${TENANT_A}', '${INBOX_A}', 'email', 'evt-a-001'),
       ('${TENANT_B}', '${INBOX_B}', 'email', 'evt-b-001')
     ON CONFLICT (inbox_id) DO NOTHING;
     INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification
     ) VALUES
       ('${TENANT_A}', '${ARTIFACT_A}', decode('${SHA_A}', 'hex'), 12, 'message/rfc822', 'internal'),
       ('${TENANT_B}', '${ARTIFACT_B}', decode('${SHA_B}', 'hex'), 24, 'message/rfc822', 'internal')
     ON CONFLICT (artifact_id) DO NOTHING;`,
    { paths, env: { ...process.env, ...env } },
  );
}

export function intakeInsertSql(
  overrides: {
    tenantId?: string;
    intakeId?: string;
    inboxId?: string | null;
    source?: string;
    externalEventId?: string;
    artifactId?: string;
    artifactSha256?: string;
    artifactByteLength?: number;
    artifactMediaType?: string;
    artifactClassification?: string;
    sourceType?: string;
    sourceMetadata?: string;
    lifecycle?: string;
    quarantineStatus?: string;
    quarantinedAt?: string | null;
    quarantineReasonCode?: string | null;
  } = {},
) {
  const tenantId = overrides.tenantId ?? TENANT_A;
  const intakeId = overrides.intakeId ?? INTAKE_A;
  const defaultInbox = tenantId === TENANT_B ? INBOX_B : INBOX_A;
  const defaultArtifact = tenantId === TENANT_B ? ARTIFACT_B : ARTIFACT_A;
  const defaultSha = tenantId === TENANT_B ? SHA_B : SHA_A;
  const defaultByteLength = tenantId === TENANT_B ? 24 : 12;
  const inboxId = overrides.inboxId === undefined ? `'${defaultInbox}'` : overrides.inboxId;
  const source = overrides.source ?? 'email';
  const externalEventId = overrides.externalEventId ?? 'evt-a-001';
  const artifactId = overrides.artifactId ?? defaultArtifact;
  const artifactSha256 = overrides.artifactSha256 ?? defaultSha;
  const artifactByteLength = overrides.artifactByteLength ?? defaultByteLength;
  const artifactMediaType = overrides.artifactMediaType ?? 'message/rfc822';
  const artifactClassification = overrides.artifactClassification ?? 'internal';
  const sourceType = overrides.sourceType ?? 'email.inbound';
  const sourceMetadata = overrides.sourceMetadata ?? `'{"channel":"inbound"}'::jsonb`;
  const lifecycle = overrides.lifecycle ?? 'accepted';
  const quarantineStatus = overrides.quarantineStatus ?? 'none';
  const quarantinedAt =
    overrides.quarantinedAt === undefined ? 'NULL' : `'${overrides.quarantinedAt}'::timestamptz`;
  const quarantineReasonCode =
    overrides.quarantineReasonCode === undefined
      ? 'NULL'
      : overrides.quarantineReasonCode === null
        ? 'NULL'
        : `'${overrides.quarantineReasonCode}'`;
  return `INSERT INTO core.case_intakes (
     tenant_id, intake_id, inbox_id, source, external_event_id,
     artifact_id, artifact_sha256, artifact_byte_length, artifact_media_type,
     artifact_classification, source_type, source_metadata, lifecycle,
     quarantine_status, quarantined_at, quarantine_reason_code
   ) VALUES (
     '${tenantId}', '${intakeId}', ${inboxId}, '${source}', '${externalEventId}',
     '${artifactId}', decode('${artifactSha256}', 'hex'), ${artifactByteLength},
     '${artifactMediaType}', '${artifactClassification}', '${sourceType}',
     ${sourceMetadata}, '${lifecycle}', '${quarantineStatus}',
     ${quarantinedAt}, ${quarantineReasonCode}
   );`;
}

export async function withTenantRequest<T>(
  fn: (client: pg.Client) => Promise<T>,
  tenantId = TENANT_A,
): Promise<T> {
  const client = apiClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    await beginRequest(client, {
      scope: 'tenant',
      tenantId,
      principalId: ACTOR,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

export async function tableExists(table: string): Promise<boolean> {
  const result = await composeQuery(
    `SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'core' AND table_name = '${table}';`,
    { paths, env: { ...process.env, ...env } },
  );
  return result.stdout.includes('(1 row)');
}

export async function countRows(
  table: string,
  tenantId?: string,
  envOverride: Record<string, string | undefined> = env,
): Promise<number> {
  const filter = tenantId ? ` WHERE tenant_id = '${tenantId}'::uuid` : '';
  const result = await composeQuery(`SELECT count(*)::int FROM core.${table}${filter};`, {
    paths,
    env: { ...process.env, ...envOverride },
  });
  const pipeMatch = result.stdout.match(/\|\s+(\d+)\s+\|/);
  if (pipeMatch) return Number(pipeMatch[1]);
  const plainMatch = result.stdout.match(/^\s+(\d+)\s*$/m);
  return plainMatch ? Number(plainMatch[1]) : 0;
}

export async function expectRejectedWrite(
  sql: string,
  countsBefore: { intakes: number; cases: number; inbox: number; artifacts: number },
) {
  await expect(composeQuery(sql, { paths, env: { ...process.env, ...env } })).rejects.toThrow();
  expect(await countRows('case_intakes')).toBe(countsBefore.intakes);
  expect(await countRows('cases')).toBe(countsBefore.cases);
  expect(await countRows('inbox_messages')).toBe(countsBefore.inbox);
  expect(await countRows('artifacts')).toBe(countsBefore.artifacts);
}

export async function snapshotCounts() {
  return {
    intakes: await countRows('case_intakes'),
    cases: await countRows('cases'),
    inbox: await countRows('inbox_messages'),
    artifacts: await countRows('artifacts'),
  };
}

export async function seedUpgradeBaseline(envOverride: Record<string, string | undefined> = env) {
  await composeQuery(
    `INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES ('${ACTOR}', 'user', 'active', 'Upgrade tester')
     ON CONFLICT (principal_id) DO NOTHING;
     INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
     VALUES ('${TENANT_A}', 'upgrade-a', 'Upgrade A', 'active', 1)
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES ('${TENANT_A}', '${WORKSPACE_A}', 'default', 'Default', true, 'active')
     ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
     INSERT INTO core.inbox_messages (tenant_id, inbox_id, source, message_key)
     VALUES ('${TENANT_A}', '${INBOX_UPGRADE}', 'api', 'upgrade-evt-001')
     ON CONFLICT (inbox_id) DO NOTHING;
     INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification
     ) VALUES (
       '${TENANT_A}', '${ARTIFACT_UPGRADE}', decode('${SHA_UPGRADE}', 'hex'),
       48, 'application/json', 'internal'
     ) ON CONFLICT (artifact_id) DO NOTHING;`,
    { paths, env: { ...process.env, ...envOverride } },
  );
}
