import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { startCapabilityAdministration } from './capability-administration.helpers.ts';
import { httpJson, platformHeaders } from './publication-stack.helpers.ts';

type Fixture = Awaited<ReturnType<typeof startCapabilityAdministration>>;

/** Test publication of a real, bounded settings validator, not an authority substitute. */
export async function seedEffectSettingsModule(f: Fixture, installationId: string): Promise<void> {
  const db = f.observer,
    moduleKey = 'fixture.effect-settings',
    digest = 'd'.repeat(64);
  const schemaName = `tenant_t_${f.tenantId.replaceAll('-', '')}`;
  const values = {
    type: 'object',
    properties: { enabled: { type: 'boolean' } },
    required: ['enabled'],
    additionalProperties: false,
  };
  const registration = {
    functionName: 'effect_settings_validate',
    capability: 'fixture.settings.validate',
    callerKinds: ['tenant_client'],
    internal: true,
    inputSchema: {
      type: 'object',
      properties: { values, previousValues: values },
      required: ['values'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        outcome: { type: 'string', enum: ['allow', 'deny'], maxLength: 8 },
        reason: { type: 'string', maxLength: 128 },
      },
      required: ['outcome', 'reason'],
      additionalProperties: false,
    },
  };
  await db.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}" AUTHORIZATION agentdb_owner`);
  await db.query(
    'INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
    [f.tenantId, schemaName],
  );
  await db.query(`CREATE FUNCTION "${schemaName}".effect_settings_validate(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
    BEGIN
      PERFORM core.require_module_context(ctx,'fixture.effect-settings','fixture.settings.validate',ARRAY['tenant_client']);
      RETURN jsonb_build_object('outcome','allow','reason','effect-grant-test');
    END $$;
    ALTER FUNCTION "${schemaName}".effect_settings_validate(jsonb,jsonb) OWNER TO agentdb_owner;
    REVOKE ALL ON FUNCTION "${schemaName}".effect_settings_validate(jsonb,jsonb) FROM PUBLIC;`);
  await db.query(
    "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party')",
    [moduleKey],
  );
  await db.query(
    "INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,'1.0.0',$2,$3,$4)",
    [
      moduleKey,
      digest,
      {
        hooks: {
          settings: {
            schemaKey: 'fixture.effect-settings.v1',
            key: 'effect-settings',
            validate: 'settings.validate',
          },
        },
      },
      f.principalId,
    ],
  );
  await db.query(
    "INSERT INTO core.module_exports(module_key,version,export_key,kind,export_version,contract_id,registration) VALUES($1,'1.0.0','settings.validate','validator','1.0.0','fixture.effect-settings.v1',$2)",
    [moduleKey, registration],
  );
  await db.query(
    "INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,'1.0.0',$3,1,'installed')",
    [f.tenantId, moduleKey, digest],
  );
  await db.query(
    "INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,version,artifact_sha256,exports) VALUES($1,$2,$3,'1.0.0',$4,'[]')",
    [f.tenantId, installationId, moduleKey, digest],
  );
  await db.query(
    'INSERT INTO core.agent_settings_contracts(schema_key,value_schema) VALUES($1,$2)',
    ['fixture.effect-settings.v1', values],
  );
  const grant = await httpJson(
    f.endpoint,
    'POST',
    `/v1/admin/tenants/${f.tenantId}/capability-grants`,
    {
      installationId,
      capability: 'fixture.settings.validate',
      scope: { moduleKey },
    },
    platformHeaders(randomUUID()),
  );
  expect(grant.status, JSON.stringify(grant.body)).toBe(201);
}

export async function seedEffectArtifact(f: Fixture, tenantId = f.tenantId): Promise<string> {
  const id = randomUUID();
  await f.observer.query(
    "INSERT INTO core.artifacts(tenant_id,artifact_id,sha256,byte_length,media_type,classification,classification_registry_version) VALUES($1,$2,$3,1,'application/octet-stream','internal',1)",
    [tenantId, id, createHash('sha256').update(id).digest()],
  );
  await f.observer.query(
    "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'artifact',1)",
    [tenantId, id],
  );
  return id;
}

export async function seedEffectReader(f: Fixture): Promise<string> {
  const id = randomUUID();
  await f.observer.query(
    "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES($1,'user','Effect grant reader','active')",
    [id],
  );
  await f.observer.query(
    "INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject) VALUES($1,$2,'https://idp.example','cam')",
    [randomUUID(), id],
  );
  await f.observer.query(
    "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,$2,$3,'viewer')",
    [f.tenantId, randomUUID(), id],
  );
  return id;
}

/** Attributed events make authorization assertions inspect actual domain content. */
export async function seedEffectEvent(
  f: Fixture,
  objectId: string,
  classification: string,
): Promise<string> {
  const id = randomUUID();
  await f.observer.query('BEGIN');
  try {
    await f.observer.query("SELECT core.begin_request('tenant',$1,$2,$3,$4,NULL)", [
      f.tenantId,
      f.principalId,
      randomUUID(),
      randomUUID(),
    ]);
    await f.observer.query(
      `SELECT core.append_event_attributed(
      $1,$2,'artifact.finalized',1,$3::jsonb,$4::jsonb,
      jsonb_build_array(jsonb_build_object('streamId',core.tenant_audit_stream_id($1),'streamKey','tenant-audit')),
      $5,1,1,1,NULL,$6,NULL,NULL,clock_timestamp())`,
      [
        f.tenantId,
        id,
        { artifactId: objectId, marker: `${classification}-effect-proof` },
        JSON.stringify([{ objectId, roleName: 'subject' }]),
        classification,
        `effect-event-${id}`,
      ],
    );
    await f.observer.query('COMMIT');
    return id;
  } catch (error) {
    await f.observer.query('ROLLBACK');
    throw error;
  }
}

export async function assertInvalidDatabaseEffectScopes(
  f: Fixture,
  principalId: string,
  objectId: string,
  installationId: string,
): Promise<void> {
  for (const [capability, scope] of [
    ['action.execute', { objectId }],
    ['action.execute', { installationId }],
    ['object.read', { objectId, moduleKey: 'fixture.test' }],
    ['object.read', { objectId, unknown: true }],
    ['object.read', { objectId, validUntil: '2099-01-01T00:00:00Z' }],
    ['agent.settings.read', { installationId, purpose: 'audit' }],
  ]) {
    await expect(
      f.observer.query('SELECT core.validate_grant_scope($1,$2,$3,$4)', [
        f.tenantId,
        principalId,
        capability,
        scope,
      ]),
    ).rejects.toThrow('validation_failed');
  }
}
