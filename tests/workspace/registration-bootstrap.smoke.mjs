// Run only with an explicitly provided disposable database. Does not start Docker.
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import {
  provisionRoleStatements,
  databaseHardenStatements,
  runCoreMigrations,
} from '../../packages/db-core/dist/index.js';
import { readRegistration } from '../../packages/database/dist/commands/registration-readback.js';

export async function verifyRegistrationBootstrap(root, port) {
  const config = {
    host: '127.0.0.1',
    port,
    database: 'agentdb',
    user: 'postgres',
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  };
  const admin = new pg.Client(config);
  await admin.connect();
  let checks = 0;
  let stage = 'role provisioning';
  const binding = ['https://identity.invalid', 'test-operator'];
  const tenant = '00000000-0000-4000-8000-000000000001';
  const principal = '00000000-0000-4000-8000-000000000002';
  const otherTenant = '00000000-0000-4000-8000-000000000003';
  const api = new pg.Client({ ...config, user: 'agentdb_api' });
  const migrator = new pg.Client({ ...config, user: 'agentdb_migrator' });
  try {
    const canary = randomBytes(32).toString('hex');
    for (const sql of provisionRoleStatements({ AGENTDB_ROLE_CANARY: canary }))
      await admin.query(sql);
    for (const sql of databaseHardenStatements()) await admin.query(sql);
    stage = 'migrations';
    await runCoreMigrations(root, config);
    stage = 'bootstrap';
    await api.connect();
    await migrator.connect();
    await assert.rejects(api.query('SELECT core.bootstrap_operator($1,$2)', binding));
    checks++;
    await admin.query('BEGIN');
    await admin.query(
      "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES(gen_random_uuid(),'agent','Existing','active')",
    );
    await assert.rejects(admin.query('SELECT core.bootstrap_operator($1,$2)', binding));
    checks++;
    await admin.query('ROLLBACK');
    const first = await migrator.query('SELECT core.bootstrap_operator($1,$2) AS result', binding);
    const retry = await migrator.query('SELECT core.bootstrap_operator($1,$2) AS result', binding);
    assert.deepEqual(retry.rows, first.rows);
    checks++;
    await assert.rejects(
      migrator.query('SELECT core.bootstrap_operator($1,$2)', [binding[0], 'other']),
    );
    checks++;
    assert.equal(
      (await admin.query('SELECT count(*)::int AS n FROM core.operator_bootstrap')).rows[0].n,
      1,
    );
    checks++;
    assert.equal(
      (
        await admin.query(
          "SELECT count(*)::int AS n FROM core.principal_identities WHERE issuer='agentdb.local' AND revoked_at IS NULL",
        )
      ).rows[0].n,
      0,
    );
    checks++;
    await admin.query(
      "INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle) VALUES($1,'test-one','Test','active'),($2,'test-two','Other','active')",
      [tenant, otherTenant],
    );
    await admin.query(
      "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES($1,'agent','Test agent','active')",
      [principal],
    );
    await admin.query(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,gen_random_uuid(),$2,'member')",
      [tenant, principal],
    );
    const ids = Object.fromEntries(
      ['publisher', 'definition', 'version', 'installation', 'pool', 'worker', 'deployment'].map(
        (name, i) => [name, `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`],
      ),
    );
    await admin.query(
      "INSERT INTO core.publishers(publisher_id,slug,display_name,status) VALUES($1,'test-publisher','Test','active')",
      [ids.publisher],
    );
    await admin.query(
      "INSERT INTO core.agent_definitions(definition_id,publisher_id,stable_key,display_name,status) VALUES($1,$2,'test-agent','Test','active')",
      [ids.definition, ids.publisher],
    );
    await admin.query(
      "INSERT INTO core.agent_versions(version_id,definition_id,version_label,executable_sha256,manifest_sha256,status) VALUES($1,$2,'v1',decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'),'published')",
      [ids.version, ids.definition],
    );
    await admin.query(
      "INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,agent_principal_id,status,executable_sha256,manifest_sha256) VALUES($1,$2,$3,$4,$5,'active',decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'))",
      [tenant, ids.installation, ids.definition, ids.version, principal],
    );
    await admin.query(
      "INSERT INTO core.deployment_pools(pool_id,definition_id,version_id,name,status,executable_sha256,manifest_sha256) VALUES($1,$2,$3,'test-pool','active',decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'))",
      [ids.pool, ids.definition, ids.version],
    );
    await admin.query(
      "INSERT INTO core.pool_workers(pool_id,worker_id,principal_id,status) VALUES($1,$2,$3,'active')",
      [ids.pool, ids.worker, principal],
    );
    await admin.query(
      "INSERT INTO core.agent_deployments(tenant_id,deployment_id,installation_id,pool_id,definition_id,version_id,status) VALUES($1,$2,$3,$4,$5,$6,'active')",
      [tenant, ids.deployment, ids.installation, ids.pool, ids.definition, ids.version],
    );
    stage = 'resource readback';
    const read = async (target = tenant, resources = {}, who = principal) => {
      await api.query('BEGIN');
      try {
        await api.query(
          "SELECT core.begin_request('platform',NULL,'11111111-1111-1111-1111-111111111111',gen_random_uuid(),gen_random_uuid(),NULL)",
        );
        return await readRegistration(api, {
          tenantId: target,
          principalId: who,
          resources,
        });
      } finally {
        await api.query('ROLLBACK');
      }
    };
    const result = await read();
    assert.equal(result.authority.tenantId, tenant);
    assert.equal(result.authority.principalId, principal);
    assert.deepEqual(result.resources, {});
    checks++;
    stage = 'complete resource readback';
    const full = await read(tenant, ids);
    assert.equal(Object.keys(full.resources).length, 7);
    assert.equal(full.resources.installation.tenantId, tenant);
    assert.equal(full.resources.installation.agentPrincipalId, principal);
    assert.equal(full.resources.version.executableSha256, 'ab'.repeat(32));
    checks++;
    await admin.query(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,gen_random_uuid(),$2,'member')",
      [otherTenant, principal],
    );
    stage = 'wrong tenant readback';
    const wrongTenant = await read(otherTenant, ids);
    assert.equal(wrongTenant.resources.installation, undefined);
    assert.equal(wrongTenant.resources.deployment, undefined);
    checks++;
    await admin.query('DELETE FROM core.memberships WHERE tenant_id=$1', [otherTenant]);
    await admin.query(
      "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES($1,'agent','Other agent','active')",
      [otherTenant],
    );
    await admin.query(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,gen_random_uuid(),$2,'member')",
      [tenant, otherTenant],
    );
    stage = 'wrong principal readback';
    const wrongPrincipal = await read(tenant, ids, otherTenant);
    assert.equal(wrongPrincipal.resources.installation, undefined);
    assert.equal(wrongPrincipal.resources.deployment, undefined);
    assert.equal(wrongPrincipal.resources.worker, undefined);
    checks++;
    await admin.query("UPDATE core.deployment_pools SET status='disabled' WHERE pool_id=$1", [
      ids.pool,
    ]);
    assert.equal((await read(tenant, ids)).resources.pool.status, 'disabled');
    checks++;
    await admin.query('DELETE FROM core.agent_deployments WHERE deployment_id=$1', [
      ids.deployment,
    ]);
    assert.equal((await read(tenant, ids)).resources.deployment, undefined);
    checks++;
    await admin.query(
      "UPDATE core.memberships SET valid_until=clock_timestamp()-interval '1 second', valid_from=clock_timestamp()-interval '2 seconds' WHERE principal_id=$1",
      [principal],
    );
    await assert.rejects(read());
    checks++;
    await admin.query('UPDATE core.memberships SET valid_until=NULL WHERE principal_id=$1', [
      principal,
    ]);
    await assert.rejects(read(otherTenant));
    checks++;
    await admin.query("UPDATE core.tenants SET lifecycle='suspended' WHERE tenant_id=$1", [tenant]);
    await assert.rejects(read());
    checks++;
    await admin.query("UPDATE core.tenants SET lifecycle='active' WHERE tenant_id=$1", [tenant]);
    await admin.query("UPDATE core.principals SET status='revoked' WHERE principal_id=$1", [
      principal,
    ]);
    await assert.rejects(read());
    checks++;
    await admin.query("UPDATE core.principals SET status='active' WHERE principal_id=$1", [
      principal,
    ]);
    await admin.query(
      'UPDATE core.memberships SET revoked_at=clock_timestamp() WHERE principal_id=$1',
      [principal],
    );
    await assert.rejects(read());
    checks++;
    await assert.rejects(
      readRegistration(api, { tenantId: tenant, principalId: principal, resources: {} }),
    );
    checks++;
    return {
      checks,
      migration: '000217__operator_bootstrap',
      evidence: 'real disposable PostgreSQL; no HTTP/model workflow acceptance',
    };
  } catch (error) {
    throw new Error(stage + ': ' + error.message);
  } finally {
    await api.end();
    await migrator.end();
    await admin.end();
  }
}
