-- D07: the claim carries a bounded snapshot of live AgentDb invocation authority.
-- Effects continue to use their own current grant checks; this snapshot is preflight only.
CREATE INDEX capability_grants_claim_active_idx
  ON core.capability_grants (tenant_id, principal_id)
  WHERE revoked_at IS NULL;

CREATE FUNCTION core.claim_effective_capabilities(
  p_tenant uuid, p_installation uuid, p_principal uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_capabilities jsonb;
  v_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM core.agent_installations i
    JOIN core.principals p ON p.principal_id = i.agent_principal_id
    WHERE i.tenant_id = p_tenant AND i.installation_id = p_installation
      AND i.agent_principal_id = p_principal AND i.status = 'active'
      AND p.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'claim agent principal');
  END IF;

  WITH effective AS (
    SELECT DISTINCT g.capability AS name, g.scope
    FROM core.capability_grants g
    WHERE g.tenant_id = p_tenant AND g.principal_id = p_principal
      AND g.revoked_at IS NULL
      AND (
        g.scope = '{}'::jsonb
        OR (
          g.scope ? 'moduleKey'
          AND EXISTS (
            SELECT 1 FROM core.agent_installation_modules attached
            JOIN core.modules m ON m.module_key = attached.module_key
              AND m.publication_authority = 'approved_first_party'
            JOIN core.tenant_modules installed
              ON installed.tenant_id = attached.tenant_id
              AND installed.module_key = attached.module_key
              AND installed.status = 'installed'
            WHERE attached.tenant_id = p_tenant
              AND attached.installation_id = p_installation
              AND attached.module_key = g.scope->>'moduleKey'
          )
        )
      )
    ORDER BY name, scope
    LIMIT 129
  )
  SELECT count(*)::integer,
    COALESCE(jsonb_agg(jsonb_build_object('name', name, 'scope', scope)
      ORDER BY name, scope), '[]'::jsonb)
  INTO v_count, v_capabilities FROM effective;

  IF v_count > 128 OR octet_length(v_capabilities::text) > 32768 THEN
    PERFORM core.fail_closed('validation_failed', 'claim capabilities exceed bound');
  END IF;
  RETURN v_capabilities;
END;
$$;
ALTER FUNCTION core.claim_effective_capabilities(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_effective_capabilities(uuid,uuid,uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) RENAME TO claim_assemble_without_permissions;
CREATE FUNCTION core.claim_assemble_resource(
  p_tenant uuid, p_work core.work_items, p_dispatch core.queue_dispatches,
  p_attempt_id uuid, p_generation integer, p_token_hex text, p_lease timestamptz
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_result jsonb;
  v_installation uuid;
  v_principal uuid;
BEGIN
  v_result := core.claim_assemble_without_permissions(
    p_tenant,p_work,p_dispatch,p_attempt_id,p_generation,p_token_hex,p_lease
  );
  v_installation := (v_result->'route'->>'installationId')::uuid;
  v_principal := (v_result->'route'->>'agentPrincipalId')::uuid;
  RETURN v_result || jsonb_build_object(
    'contractVersion', 'agentdb.claim-resource.v2',
    'principalId', v_principal,
    'effectiveCapabilities', core.claim_effective_capabilities(
      p_tenant,v_installation,v_principal
    )
  );
END;
$$;
ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.3',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
UPDATE core.component_versions SET version='000183__claim_invocation_permissions',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.3',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='bdc5cb60ad64e8be69610e784ca19f4fe10aa7b8018dd1529b968ade7fb2fd0f',
      recorded_at=clock_timestamp() WHERE component='openapi';
