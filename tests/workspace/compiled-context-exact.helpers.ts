import { fixtureConnection, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { composePaths } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const TENANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const TENANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const WORKSPACE_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const WORKSPACE_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const CONFIG_DIGEST = 'd'.repeat(64);
export const REDACTION_DIGEST = 'e'.repeat(64);

export type CompiledContextExactEnv = Record<string, string | undefined> & {
  [ROLE_CANARY_ENV]: string;
  AGENTDB_COMPOSE_PROJECT: string;
  POSTGRES_HOST_PORT: string;
};

export function createCompiledContextExactEnv(
  suffix: string,
  port: number,
): CompiledContextExactEnv {
  const canary = `CANARY_compiled_context_exact_${suffix}_do_not_print`;
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: canary,
    AGENTDB_COMPOSE_PROJECT: `agentdb-ws5-compiled-context-exact-${suffix}`,
    POSTGRES_HOST_PORT: String(port),
    AGENTDB_PG_VOLUME: `agentdb_ws5_compiled_context_exact_${suffix}_pg`,
    AGENTDB_PG_NETWORK: `agentdb_ws5_compiled_context_exact_${suffix}_net`,
  };
}

export const env = createCompiledContextExactEnv('core', 55486);

export function migratorConfig(stackEnv: CompiledContextExactEnv = env): pg.ClientConfig {
  return fixtureConnection(stackEnv, {
    host: '127.0.0.1',
    port: Number(stackEnv.POSTGRES_HOST_PORT),
    user: 'agentdb_migrator',
    password: stackEnv[ROLE_CANARY_ENV],
    database: 'agentdb',
  });
}

export function apiClient(stackEnv: CompiledContextExactEnv = env): pg.Client {
  return new pg.Client(
    fixtureConnection(stackEnv, {
      host: '127.0.0.1',
      port: Number(stackEnv.POSTGRES_HOST_PORT),
      user: 'agentdb_api',
      password: stackEnv[ROLE_CANARY_ENV],
      database: 'agentdb',
    }),
  );
}

export function migratorClient(stackEnv: CompiledContextExactEnv = env): pg.Client {
  return new pg.Client(
    fixtureConnection(stackEnv, {
      host: '127.0.0.1',
      port: Number(stackEnv.POSTGRES_HOST_PORT),
      user: 'agentdb_migrator',
      password: stackEnv[ROLE_CANARY_ENV],
      database: 'agentdb',
    }),
  );
}

export async function ownerQuery(
  text: string,
  values?: unknown[],
  stackEnv: CompiledContextExactEnv = env,
) {
  const client = migratorClient(stackEnv);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

export async function withTenantRequest<T>(
  tenantId: string,
  fn: (client: pg.Client) => Promise<T>,
  stackEnv: CompiledContextExactEnv = env,
): Promise<T> {
  const client = apiClient(stackEnv);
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

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function compileCanonicalUtf8(
  items: Array<{ authorityClass: string; provenance: string; content?: string; sha256?: string }>,
): string {
  return items
    .map((item) => {
      if (item.sha256) {
        return `${item.authorityClass}\n${item.provenance}\nartifact:${item.sha256}`;
      }
      return `${item.authorityClass}\n${item.provenance}\n${item.content ?? ''}`;
    })
    .join('\n\n');
}

export async function createContextItem(
  tenantId: string,
  input: {
    itemId?: string;
    authorityClass: string;
    provenance: string;
    classification: string;
    content: string;
    slot?: string;
  },
  stackEnv: CompiledContextExactEnv = env,
) {
  const itemId = input.itemId ?? randomUUID();
  return withTenantRequest(
    tenantId,
    async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_item(
           $1::uuid, $2, $3, $4, NULL, $5, $6, NULL, $7, $8
         ) AS body`,
        [
          itemId,
          input.authorityClass,
          input.provenance,
          input.classification,
          input.slot ?? null,
          input.content,
          `item-${itemId}`,
          createHash('sha256').update(`item-${itemId}`, 'utf8').digest(),
        ],
      );
      return { itemId, body: row.rows[0]?.['body'] as Record<string, unknown> };
    },
    stackEnv,
  );
}

export async function createManifest(
  tenantId: string,
  itemIds: string[],
  manifestId = randomUUID(),
  stackEnv: CompiledContextExactEnv = env,
) {
  return withTenantRequest(
    tenantId,
    async (client) => {
      const row = await client.query(
        `SELECT core.cmd_create_context_manifest(
           $1::uuid, NULL, 'internal', NULL, 65536, 32, 8192, $2::uuid[], $3, $4
         ) AS body`,
        [
          manifestId,
          itemIds,
          `manifest-${manifestId}`,
          createHash('sha256').update(`manifest-${manifestId}`, 'utf8').digest(),
        ],
      );
      return { manifestId, body: row.rows[0]?.['body'] as Record<string, unknown> };
    },
    stackEnv,
  );
}

export async function compileManifest(
  tenantId: string,
  manifestId: string,
  snapshotId = randomUUID(),
  stackEnv: CompiledContextExactEnv = env,
) {
  return withTenantRequest(
    tenantId,
    async (client) => {
      const row = await client.query(
        `SELECT core.cmd_compile_context_manifest($1::uuid, $2::uuid, $3, $4) AS body`,
        [
          manifestId,
          snapshotId,
          `compile-${snapshotId}`,
          createHash('sha256').update(`compile-${snapshotId}`, 'utf8').digest(),
        ],
      );
      return { snapshotId, body: row.rows[0]?.['body'] as Record<string, unknown> };
    },
    stackEnv,
  );
}

export async function recordCompiledContextExact(
  tenantId: string,
  input: {
    manifestId: string;
    snapshotId?: string;
    renderedArtifactId: string;
    renderedSha256: string;
    itemVersions: unknown[];
    executionId?: string;
    templateVersion?: number;
    compilerVersion?: number;
    configurationDigest?: string;
    redactionPolicyVersion?: number;
    redactionResult?: Record<string, unknown>;
    policyBindingVersions?: unknown[];
    modelId?: string;
    tokenizerId?: string;
    tokenCount?: number;
    idempotencyKey?: string;
    requestHash?: Buffer;
  },
  stackEnv: CompiledContextExactEnv = env,
) {
  return withTenantRequest(
    tenantId,
    async (client) => {
      const snapshotId = input.snapshotId ?? randomUUID();
      const idempotencyKey = input.idempotencyKey ?? `record-${snapshotId}`;
      const requestHash =
        input.requestHash ?? createHash('sha256').update(idempotencyKey, 'utf8').digest();
      const row = await client.query(
        `SELECT core.cmd_record_compiled_context(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb,
           $12, $13, $14, $15::jsonb, $16, $17
         ) AS body`,
        [
          input.manifestId,
          snapshotId,
          input.executionId ?? null,
          input.renderedArtifactId,
          input.renderedSha256,
          input.templateVersion ?? 1,
          input.compilerVersion ?? 1,
          input.configurationDigest ?? CONFIG_DIGEST,
          input.redactionPolicyVersion ?? 1,
          JSON.stringify(
            input.redactionResult ?? { redactedFieldCount: 0, digest: REDACTION_DIGEST },
          ),
          JSON.stringify(
            input.policyBindingVersions ?? [{ policyKey: 'default', policyVersion: 1 }],
          ),
          input.modelId ?? null,
          input.tokenizerId ?? null,
          input.tokenCount ?? 12,
          JSON.stringify(input.itemVersions),
          idempotencyKey,
          requestHash,
        ],
      );
      return { snapshotId, body: row.rows[0]?.['body'] as Record<string, unknown> };
    },
    stackEnv,
  );
}

export async function expectRejectedWrite(sql: string, stackEnv: CompiledContextExactEnv = env) {
  await expect(
    composeQuery(`SET ROLE agentdb_owner; ${sql}`, { paths, env: stackEnv }),
  ).rejects.toThrow();
}
