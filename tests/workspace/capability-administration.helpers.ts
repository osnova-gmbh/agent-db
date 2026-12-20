import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { initializeApplication } from '../../packages/deployment/src/index.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { startFreshApplicationDeployment } from './application-initialization.helpers.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

/** Cold isolated Postgres/volume, API with real DB auth, synthetic test bearer only. */
export async function startCapabilityAdministration() {
  const deployment = await startFreshApplicationDeployment();
  let pool: pg.Pool | undefined;
  let server: ReturnType<typeof createAdminHttpServer> | undefined;
  try {
    const binding = await initializeApplication(deployment.config, deployment.request, {
      principalId: '11111111-1111-1111-1111-111111111111',
    });
    await deployment.observer.query(
      "INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject) VALUES($1,$2,'https://idp.example','ada')",
      [randomUUID(), binding.operatorPrincipalId],
    );
    pool = new pg.Pool({ ...deployment.config, user: 'agentdb_api' });
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool),
      auth: createIntegrationTestAuthPorts(pool),
      port: 0,
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await server.listen();
    return {
      ...deployment,
      tenantId: binding.tenantId,
      principalId: binding.operatorPrincipalId,
      endpoint: server.address()!,
      token: 'platform-admin',
      stop: async () => {
        await server?.close();
        await pool?.end();
        await deployment.stop();
      },
    };
  } catch (error) {
    await server?.close();
    await pool?.end();
    await deployment.stop();
    throw error;
  }
}

export async function seedClaimModule(
  fixture: Awaited<ReturnType<typeof startCapabilityAdministration>>,
  installationId: string,
) {
  const moduleKey = `fixture.grants-${randomUUID().slice(0, 8)}`,
    digest = 'a'.repeat(64);
  const db = fixture.observer;
  await db.query(
    "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party')",
    [moduleKey],
  );
  await db.query(
    "INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,'1.0.0',$2,'{}','11111111-1111-1111-1111-111111111111')",
    [moduleKey, digest],
  );
  await db.query(
    "INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,'1.0.0',$3,1,'installed')",
    [fixture.tenantId, moduleKey, digest],
  );
  await db.query(
    "INSERT INTO core.module_exports(module_key,version,export_key,kind,export_version,contract_id,registration) VALUES($1,'1.0.0','records.read','query','1.0.0','fixture.records.read',$2)",
    [moduleKey, { capability: 'records.read', internal: true, callerKinds: ['fenced_worker'] }],
  );
  await db.query(
    "INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,version,artifact_sha256,exports) VALUES($1,$2,$3,'1.0.0',$4,'[]')",
    [fixture.tenantId, installationId, moduleKey, digest],
  );
  return moduleKey;
}

export async function seedClaimInstallation(
  fixture: Awaited<ReturnType<typeof startCapabilityAdministration>>,
  existingPrincipalId?: string,
) {
  const principal = existingPrincipalId ?? randomUUID(),
    publisher = randomUUID(),
    definition = randomUUID();
  const version = randomUUID(),
    installation = randomUUID(),
    digest = Buffer.alloc(32, 1);
  const db = fixture.observer;
  // Test-only publication setup, never an alternate grant create/revoke path.
  if (!existingPrincipalId)
    await db.query(
      "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES($1,'agent','Grant fixture','active')",
      [principal],
    );
  await db.query(
    "INSERT INTO core.publishers(publisher_id,slug,display_name,status) VALUES($1,$2,'Grant fixture','active')",
    [publisher, `fixture-${publisher}`],
  );
  await db.query(
    "INSERT INTO core.agent_definitions(definition_id,publisher_id,stable_key,display_name,status) VALUES($1,$2,'grant-fixture','Grant fixture','active')",
    [definition, publisher],
  );
  await db.query(
    "INSERT INTO core.agent_versions(version_id,definition_id,version_label,executable_sha256,manifest_sha256,status) VALUES($1,$2,'1.0.0',$3,$3,'published')",
    [version, definition, digest],
  );
  await db.query(
    "INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,agent_principal_id,status,executable_sha256,manifest_sha256) VALUES($1,$2,$3,$4,$5,'active',$6,$6)",
    [fixture.tenantId, installation, definition, version, principal, digest],
  );
  return { principalId: principal, installationId: installation };
}

export async function readClaimCapabilities(
  fixture: Awaited<ReturnType<typeof startCapabilityAdministration>>,
  installationId: string,
  principalId: string,
): Promise<unknown> {
  await fixture.observer.query('BEGIN');
  try {
    await fixture.observer.query("SELECT core.begin_request('platform',NULL,$1,$2,$3,NULL)", [
      '11111111-1111-1111-1111-111111111111',
      randomUUID(),
      randomUUID(),
    ]);
    const result = await fixture.observer.query(
      'SELECT core.claim_effective_capabilities($1,$2,$3) AS permissions',
      [fixture.tenantId, installationId, principalId],
    );
    await fixture.observer.query('COMMIT');
    return result.rows[0].permissions;
  } catch (error) {
    await fixture.observer.query('ROLLBACK');
    throw error;
  }
}
