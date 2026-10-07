import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApplication } from '../../packages/deployment/src/index.ts';
import { grantExports } from '../../packages/deployment/src/modules/registry.ts';
import type { ModuleManifest } from '../../packages/module-kit/src/index.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const modules = [`test.scope-a-${suffix}`, `test.scope-b-${suffix}`] as const;
const sharedCapability = `records.read-${suffix}`;
const legacyCapability = `records.legacy-${suffix}`;
const platformPrincipal = '11111111-1111-1111-1111-111111111111';
const digest = 'a'.repeat(64);
const listInput = {
  type: 'object',
  properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } },
  required: ['limit'],
  additionalProperties: false,
};
const listOutput = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      maxItems: 100,
      items: {
        type: 'object',
        properties: { moduleKey: { type: 'string', maxLength: 96 } },
        required: ['moduleKey'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};
let stack: GovernanceStack;
let config: pg.ClientConfig;
let tenant: string;
let principal: string;

async function ownerTransaction<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    await client.query('BEGIN');
    await client.query("SELECT core.begin_request('platform',NULL,$1,$2,$3,NULL)", [
      platformPrincipal,
      randomUUID(),
      randomUUID(),
    ]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

async function tenantTransaction<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    await client.query('BEGIN');
    await client.query("SELECT core.begin_request('tenant',$1,$2,$3,$4,NULL)", [
      tenant,
      principal,
      randomUUID(),
      randomUUID(),
    ]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

async function publishFixture(key: string, capabilities: string[]): Promise<void> {
  const schema = `tenant_t_${tenant.replaceAll('-', '')}`;
  const functionName = `scope_list_${suffix}_${key === modules[0] ? 'a' : 'b'}`;
  await stack.ownerQuery(`CREATE FUNCTION ${schema}.${functionName}(ctx jsonb,p jsonb)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
    BEGIN
      PERFORM core.require_module_context(ctx,'${key}','${sharedCapability}',ARRAY['tenant_client']);
      RETURN jsonb_build_object('items',jsonb_build_array(jsonb_build_object('moduleKey','${key}')));
    END $$`);
  await stack.ownerQuery(
    `REVOKE ALL ON FUNCTION ${schema}.${functionName}(jsonb,jsonb) FROM PUBLIC`,
  );
  await stack.ownerQuery(
    "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party')",
    [key],
  );
  await stack.ownerQuery(
    'INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,$2,$3,$4,$5)',
    [key, '1.0.0', digest, { moduleKey: key }, platformPrincipal],
  );
  await stack.ownerQuery(
    "INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,'1.0.0',$3,1,'installed')",
    [tenant, key, digest],
  );
  for (const [index, capability] of capabilities.entries()) {
    const exportKey = index === 0 ? 'records.get' : `records.extra-${index}`;
    await stack.ownerQuery(
      "INSERT INTO core.module_exports(module_key,version,export_key,kind,export_version,contract_id,registration) VALUES($1,'1.0.0',$2,'query','1.0.0',$3,$4)",
      [
        key,
        exportKey,
        `${key}.${exportKey}`,
        {
          key: exportKey,
          kind: 'query',
          version: '1.0.0',
          contractId: `${key}.${exportKey}`,
          capability,
          callerKinds: ['tenant_client'],
          functionName: `test_scope_${suffix}`,
        },
      ],
    );
  }
  await stack.ownerQuery(
    "INSERT INTO core.module_exports(module_key,version,export_key,kind,export_version,contract_id,registration) VALUES($1,'1.0.0','records.list','query','1.0.0',$2,$3)",
    [
      key,
      `${key}.records.list`,
      {
        key: 'records.list',
        kind: 'query',
        version: '1.0.0',
        contractId: `${key}.records.list`,
        capability: sharedCapability,
        callerKinds: ['tenant_client'],
        functionName,
        inputSchema: listInput,
        outputSchema: listOutput,
      },
    ],
  );
  await stack.ownerQuery(
    "INSERT INTO core.module_resources(module_key,version,resource_key,registration) VALUES($1,'1.0.0',$2,$3)",
    [
      key,
      `${key}.resource`,
      {
        key: `${key}.resource`,
        objectType: `test_scope_${suffix}`,
        objectTypeVersion: 1,
        list: 'records.list',
        get: 'records.get',
        fields: {},
        filters: [],
        sorts: [],
        maxPageSize: 100,
      },
    ],
  );
}

async function grantShared(key: string): Promise<void> {
  const manifest = {
    moduleKey: key,
    exports: [
      {
        key: 'records.get',
        kind: 'query',
        capability: sharedCapability,
        callerKinds: ['tenant_client'],
      },
    ],
  } as unknown as ModuleManifest;
  await ownerTransaction((client) => grantExports(client, tenant, manifest, undefined, []));
}

async function scoped(key: string, capability = sharedCapability): Promise<boolean> {
  const rows = await stack.ownerQuery('SELECT core.module_has_capability($1,$2,$3,$4) AS allowed', [
    tenant,
    principal,
    key,
    capability,
  ]);
  return rows.rows[0]?.['allowed'] === true;
}

describe('module capability scopes', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('module_scope', 18898);
    config = { ...stack.apiConnection, user: 'agentdb_migrator' };
    tenant = stack.ids['tenantA']!;
    principal = stack.ids['ada']!;
    await initializeApplication(config, {
      applicationKey: `test.scope-binding-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: principal,
    });
    await publishFixture(modules[0], [sharedCapability, legacyCapability, 'action.execute']);
    await publishFixture(modules[1], [sharedCapability]);
  }, 120000);

  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('grants and revokes the same capability independently for two modules', async () => {
    await grantShared(modules[0]);
    expect(await scoped(modules[0])).toBe(true);
    expect(await scoped(modules[1])).toBe(false);
    const allowedA = await stack.get(`/v1/data/${modules[0]}.resource`, stack.ada(randomUUID()));
    expect(allowedA.status).toBe(200);
    expect(allowedA.body).toMatchObject({ items: [{ moduleKey: modules[0] }] });
    const deniedB = await stack.get(`/v1/data/${modules[1]}.resource`, stack.ada(randomUUID()));
    expect(deniedB.status).toBe(404);
    await grantShared(modules[1]);
    await grantShared(modules[1]);
    expect(await scoped(modules[1])).toBe(true);
    const count = await stack.ownerQuery(
      "SELECT count(*)::integer AS count FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability=$3 AND revoked_at IS NULL AND scope ? 'moduleKey'",
      [tenant, principal, sharedCapability],
    );
    expect(count.rows[0]?.['count']).toBe(2);
    await expect(
      stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,$5)',
        [tenant, randomUUID(), principal, sharedCapability, { moduleKey: modules[1] }],
      ),
    ).rejects.toThrow();
    const allowedB = await stack.get(`/v1/data/${modules[1]}.resource`, stack.ada(randomUUID()));
    expect(allowedB.status).toBe(200);
    expect(allowedB.body).toMatchObject({ items: [{ moduleKey: modules[1] }] });
    const before = await tenantTransaction((client) =>
      client.query('SELECT core.module_catalog() AS catalog'),
    );
    expect(
      (before.rows[0]?.['catalog'] as { resources: { moduleKey: string }[] }).resources.filter(
        (resource) => modules.includes(resource.moduleKey as (typeof modules)[number]),
      ),
    ).toHaveLength(2);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND principal_id=$2 AND capability=$3 AND scope=jsonb_build_object('moduleKey',$4::text) AND revoked_at IS NULL",
      [tenant, principal, sharedCapability, modules[0]],
    );
    expect(await scoped(modules[0])).toBe(false);
    expect(await scoped(modules[1])).toBe(true);
    const revokedA = await stack.get(`/v1/data/${modules[0]}.resource`, stack.ada(randomUUID()));
    expect(revokedA.status).toBe(404);
    const retainedB = await stack.get(`/v1/data/${modules[1]}.resource`, stack.ada(randomUUID()));
    expect(retainedB.status).toBe(200);
    const after = await tenantTransaction((client) =>
      client.query('SELECT core.module_catalog() AS catalog'),
    );
    expect(
      (after.rows[0]?.['catalog'] as { resources: { moduleKey: string }[] }).resources.filter(
        (resource) => modules.includes(resource.moduleKey as (typeof modules)[number]),
      ),
    ).toHaveLength(1);
  });

  it('keeps historical unscoped grants inert until explicit migrator conversion', async () => {
    const grantId = randomUUID();
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,'{}')",
      [tenant, grantId, principal, legacyCapability],
    );
    expect(await scoped(modules[0], legacyCapability)).toBe(false);
    const legacyWildcard = await stack.ownerQuery(
      'SELECT core.module_has_capability($1,$2,$3) AS allowed',
      [tenant, principal, legacyCapability],
    );
    expect(legacyWildcard.rows[0]?.['allowed']).toBe(false);
    const unauthorized = new pg.Client(stack.apiConnection);
    await unauthorized.connect();
    try {
      await expect(
        unauthorized.query('SELECT core.migrate_legacy_module_grant($1,$2,$3,$4,$5)', [
          tenant,
          grantId,
          modules[0],
          legacyCapability,
          1,
        ]),
      ).rejects.toThrow();
    } finally {
      await unauthorized.end();
    }
    const client = new pg.Client(config);
    await client.connect();
    try {
      await expect(
        client.query('SELECT core.migrate_legacy_module_grant($1,$2,$3,$4,$5)', [
          tenant,
          grantId,
          modules[1],
          legacyCapability,
          1,
        ]),
      ).rejects.toThrow();
      await client.query('SELECT core.migrate_legacy_module_grant($1,$2,$3,$4,$5)', [
        tenant,
        grantId,
        modules[0],
        legacyCapability,
        1,
      ]);
    } finally {
      await client.end();
    }
    expect(await scoped(modules[0], legacyCapability)).toBe(true);
    const collisionId = randomUUID();
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,'{}')",
      [tenant, collisionId, principal, sharedCapability],
    );
    const collisionClient = new pg.Client(config);
    await collisionClient.connect();
    try {
      await expect(
        collisionClient.query('SELECT core.migrate_legacy_module_grant($1,$2,$3,$4,$5)', [
          tenant,
          collisionId,
          modules[1],
          sharedCapability,
          1,
        ]),
      ).rejects.toThrow();
    } finally {
      await collisionClient.end();
    }
    const collision = await stack.ownerQuery(
      'SELECT scope,version FROM core.capability_grants WHERE tenant_id=$1 AND grant_id=$2',
      [tenant, collisionId],
    );
    expect(collision.rows).toEqual([{ scope: {}, version: '1' }]);
    const audit = await stack.ownerQuery(
      "SELECT count(*)::integer AS count FROM core.events WHERE tenant_id=$1 AND type_key='module.grant.changed' AND payload->>'grantId'=$2 AND payload->>'reason'='legacy_unscoped_grant_converted'",
      [tenant, grantId],
    );
    expect(audit.rows[0]?.['count']).toBe(1);
  });

  it('rejects malformed module scopes and never treats a module grant as core authority', async () => {
    await expect(
      stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,$5)',
        [
          tenant,
          randomUUID(),
          principal,
          sharedCapability,
          { moduleKey: modules[0], objectId: randomUUID() },
        ],
      ),
    ).rejects.toThrow();
    for (const scope of [
      { installationId: randomUUID() },
      { objectId: randomUUID(), purpose: 'review', maxClassification: 'internal' },
    ]) {
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,$5)',
        [tenant, randomUUID(), principal, 'object.read', scope],
      );
    }
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,$4,$5)',
      [tenant, randomUUID(), principal, 'action.execute', { moduleKey: modules[0] }],
    );
    expect(await scoped(modules[0], 'action.execute')).toBe(true);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1 WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.execute' AND NOT (scope ? 'moduleKey') AND revoked_at IS NULL",
      [tenant, principal],
    );
    const provider = await stack.ownerQuery(
      'SELECT provider,operation FROM core.provider_operations WHERE idempotent OR has_status_lookup LIMIT 1',
    );
    expect(provider.rowCount).toBe(1);
    await expect(
      tenantTransaction((client) =>
        client.query('SELECT core.require_action_capability($1,$2)', [
          provider.rows[0]?.['provider'],
          provider.rows[0]?.['operation'],
        ]),
      ),
    ).rejects.toThrow();
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,$2,$3,'action.execute','{}')",
      [tenant, randomUUID(), principal],
    );
    await expect(
      tenantTransaction((client) =>
        client.query('SELECT core.require_action_capability($1,$2)', [
          provider.rows[0]?.['provider'],
          provider.rows[0]?.['operation'],
        ]),
      ),
    ).resolves.toBeDefined();
  });
});
