import { fixtureConnection, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { composePaths } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const port = 55448;
export const CANARY = 'CANARY_event_multi_attr_do_not_print';
export const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const OTHER_TENANT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const WORKSPACE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const OTHER_WORKSPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const OBJECT_A = '11111111-1111-4111-8111-111111111111';
export const OBJECT_B = '22222222-2222-4222-8222-222222222222';
export const OTHER_OBJECT = '33333333-3333-4333-8333-333333333333';
export const STREAM_A = '44444444-4444-4444-8444-444444444444';
export const STREAM_B = '55555555-5555-4555-8555-555555555556';
export const OTHER_STREAM = '66666666-6666-4666-8666-666666666666';
export const STREAM_KEY_A = `case:${OBJECT_A}`;
export const STREAM_KEY_B = `case:${OBJECT_B}`;
export const OTHER_STREAM_KEY = `case:${OTHER_OBJECT}`;

export const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-event-multi-attr',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_event_multi_pg',
  AGENTDB_PG_NETWORK: 'agentdb_event_multi_net',
};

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

export async function seedFixtures() {
  await composeQuery(
    `INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES ('${ACTOR}', 'user', 'active', 'Event tester')
     ON CONFLICT (principal_id) DO NOTHING;
     INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
     VALUES
       ('${TENANT}', 'event-multi', 'Event Multi', 'active', 1),
       ('${OTHER_TENANT}', 'event-other', 'Event Other', 'active', 1)
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES
       ('${TENANT}', '${WORKSPACE}', 'default', 'Default', true, 'active'),
       ('${OTHER_TENANT}', '${OTHER_WORKSPACE}', 'default', 'Default', true, 'active')
     ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
     INSERT INTO core.memberships (
       tenant_id, membership_id, principal_id, workspace_id, role_name, valid_from
     ) VALUES
       ('${TENANT}', '99999999-9999-4999-8999-999999999999', '${ACTOR}', '${WORKSPACE}',
        'tenant_admin', clock_timestamp()),
       ('${OTHER_TENANT}', '88888888-8888-4888-8888-888888888888', '${ACTOR}', '${OTHER_WORKSPACE}',
        'tenant_admin', clock_timestamp())
     ON CONFLICT (tenant_id, membership_id) DO NOTHING;
     INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES
       ('${TENANT}', '${OBJECT_A}', 'case', 1, '${WORKSPACE}'),
       ('${TENANT}', '${OBJECT_B}', 'case', 1, '${WORKSPACE}'),
       ('${OTHER_TENANT}', '${OTHER_OBJECT}', 'case', 1, '${OTHER_WORKSPACE}')
     ON CONFLICT (tenant_id, object_id) DO NOTHING;
     INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
     VALUES
       ('${TENANT}', '${STREAM_A}', '${STREAM_KEY_A}', 0, decode(repeat('00', 32), 'hex')),
       ('${TENANT}', '${STREAM_B}', '${STREAM_KEY_B}', 0, decode(repeat('00', 32), 'hex')),
       ('${OTHER_TENANT}', '${OTHER_STREAM}', '${OTHER_STREAM_KEY}', 0, decode(repeat('00', 32), 'hex'))
     ON CONFLICT (stream_id) DO NOTHING;`,
    { paths, env: { ...process.env, ...env } },
  );
}

export async function withRequest<T>(
  fn: (client: pg.Client) => Promise<T>,
  options?: {
    failpoint?: string;
    principalId?: string;
    correlationId?: string;
    tenantId?: string;
  },
): Promise<T> {
  const client = apiClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    if (options?.failpoint) {
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [options.failpoint]);
    }
    await beginRequest(client, {
      scope: 'tenant',
      tenantId: options?.tenantId ?? TENANT,
      principalId: options?.principalId ?? ACTOR,
      requestId: randomUUID(),
      correlationId: options?.correlationId ?? randomUUID(),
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

export async function counts(tenantId = TENANT) {
  const out = await composeQuery(
    `SELECT
       (SELECT count(*)::int FROM core.events WHERE tenant_id = '${tenantId}') AS events,
       (SELECT count(*)::int FROM core.event_objects WHERE tenant_id = '${tenantId}') AS links,
       (SELECT count(*)::int FROM core.event_stream_entries WHERE tenant_id = '${tenantId}') AS positions;`,
    { paths, env: { ...process.env, ...env } },
  );
  const match = out.stdout.match(/(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)/);
  return {
    events: Number(match?.[1] ?? 0),
    links: Number(match?.[2] ?? 0),
    positions: Number(match?.[3] ?? 0),
  };
}

export function membership(streamId: string, streamKey: string) {
  return { streamId, streamKey };
}

export function eventCommitments() {
  return {
    classification: {
      classification: 'internal' as const,
      classificationRegistryVersion: 1,
    },
    retention: {
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
    },
  };
}

export function baseAppendInput(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT,
    typeKey: 'object.created',
    payload: { marker: 'base' },
    objectLinks: [{ objectId: OBJECT_A, roleName: 'subject' }],
    streamMemberships: [membership(STREAM_A, STREAM_KEY_A)],
    ...eventCommitments(),
    ...overrides,
  };
}

export const ARTIFACT_ID = '77777777-7777-4777-8777-777777777777';
export const ARTIFACT_SHA = 'a'.repeat(64);

export async function seedArtifact(options?: {
  tenantId?: string;
  artifactId?: string;
  sha256?: string;
  storageUri?: string | null;
  mediaType?: string;
}) {
  const tenantId = options?.tenantId ?? TENANT;
  const artifactId = options?.artifactId ?? ARTIFACT_ID;
  const sha256 = options?.sha256 ?? ARTIFACT_SHA;
  const storageUri = options?.storageUri === undefined ? 's3://bucket/key' : options?.storageUri;
  const mediaType = options?.mediaType ?? 'application/json';
  const uploadId = '88888888-8888-4888-8888-888888888888';
  if (storageUri !== null) {
    await composeQuery(
      `INSERT INTO core.artifact_uploads (
         tenant_id, upload_id, artifact_id, handle, sha256, byte_length, media_type, classification,
         classification_registry_version, generation, lifecycle, expires_at, finalized_at
       ) VALUES (
         '${tenantId}', '${uploadId}', '${artifactId}', '${storageUri}', decode('${sha256}', 'hex'), 12,
         '${mediaType}', 'internal', 1, 1, 'finalized', now() + interval '1 hour', now()
       ) ON CONFLICT (tenant_id, upload_id) DO NOTHING;`,
      { paths, env: { ...process.env, ...env } },
    );
  }
  await composeQuery(
    `INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification, storage_uri
     ) VALUES (
       '${tenantId}', '${artifactId}', decode('${sha256}', 'hex'), 12,
       '${mediaType}', 'internal', ${storageUri === null ? 'NULL' : `'${storageUri}'`}
     ) ON CONFLICT (artifact_id) DO NOTHING;
     INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES ('${tenantId}', '${artifactId}', 'artifact', 1, NULL)
     ON CONFLICT (tenant_id, object_id) DO NOTHING;`,
    { paths, env: { ...process.env, ...env } },
  );
}
