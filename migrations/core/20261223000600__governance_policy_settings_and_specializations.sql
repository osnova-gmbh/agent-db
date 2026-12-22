-- Restores the governance, policy, settings, specialization and module settings functions
-- the API still calls (POST /v1/agent-settings/lookup answered 500: function
-- core.get_agent_settings does not exist). Ported from the final pre-baseline definitions
-- (000148, 000150, 000151, 000153, 000157, 000160, 000167, 000175, 000176, 000207, 000208,
-- 000213) onto the timestamp baseline:
--   * agent settings are the baseline's immutable core.agent_settings_versions; the current
--     revision of a settings key is its highest version (the baseline keeps no pointer table,
--     and core.cmd_put_agent_settings appends version max+1 under the request lock);
--   * installations carry principal_id and lifecycle; settings authority is tenant-level
--     tenant_admin membership (as core.cmd_put_agent_settings requires), the installation's
--     own principal for reads, or an agent.settings.read/write grant scoped to the exact
--     installationId;
--   * worker reads bind the request attempt through the GUC request context
--     (core.live_worker_attempt / core.live_worker_execution) instead of core.request_contexts;
--     artifacts belong to their run through core.artifacts.run_id instead of artifact links;
--   * the final policy, snapshot, evaluation, specialization and module settings commands
--     resolve their evaluator, validator or domain module through the legacy module hook
--     registry (000176 module_legacy_registration: manifest hooks, module_exports kind and
--     registration, tenant_modules, tenant_domain_schemas, module_dispatch_contexts). The
--     baseline replaced that registry with platform contract 2 manifests, whose
--     core.module_dispatch refuses exports with required policies, so no installed module
--     can satisfy a hook. These commands keep their authorization and input validation and
--     then fail closed with the error the final definitions raise when no hook module is
--     installed; reads of the snapshot and specialization stores those commands alone wrote
--     answer not_found;
--   * universal-policy.v1 delegation, evidence, evaluation and review read the 000206-000213
--     catalogue tables. Organization policies are now business rules in the reserved
--     cogit.universal-policy. namespace evaluated by the cogit.universal-policy 2.0 module
--     (protected-policy.ts), which supports deny.v1 only. Evaluating the empty legacy
--     catalogue would answer allow while organization deny rules are bound, so these
--     commands authorize their caller and fail closed.

-- Settings authority (000148 require_settings_authority) ------------------------------------

CREATE FUNCTION core.require_settings_authority(p_installation uuid, p_write boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); agent uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  SELECT principal_id INTO agent FROM core.agent_installations
   WHERE tenant_id = t AND installation_id = p_installation AND lifecycle = 'active';
  IF agent IS NULL THEN PERFORM core.fail_closed('not_found', 'agent installation'); END IF;
  IF EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
      AND m.role_name = 'tenant_admin' AND m.workspace_id IS NULL AND m.revoked_at IS NULL
      AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    RETURN t;
  END IF;
  IF (NOT p_write AND agent = actor) OR EXISTS (SELECT FROM core.capability_grants g
      WHERE g.tenant_id = t AND g.principal_id = actor AND g.revoked_at IS NULL
        AND g.capability = CASE WHEN p_write THEN 'agent.settings.write' ELSE 'agent.settings.read' END
        AND g.scope->>'installationId' = p_installation::text) THEN
    RETURN t;
  END IF;
  PERFORM core.fail_closed('permission_denied', 'agent settings authority');
  RETURN NULL;
END $$;
ALTER FUNCTION core.require_settings_authority(uuid, boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_settings_authority(uuid, boolean) FROM PUBLIC;

-- The response shape of core.cmd_put_agent_settings (000148 agent_settings_version_json).
CREATE FUNCTION core.agent_settings_version_json(v core.agent_settings_versions) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('tenantId', v.tenant_id, 'installationId', v.installation_id,
    'settingsKey', v.settings_key, 'settingsVersionId', v.settings_version_id, 'version', v.version,
    'schemaKey', v.schema_key, 'values', v.values, 'contentSha256', encode(v.content_sha256, 'hex'),
    'actorPrincipalId', v.actor_principal_id, 'createdAt', v.created_at);
$$;
ALTER FUNCTION core.agent_settings_version_json(core.agent_settings_versions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.agent_settings_version_json(core.agent_settings_versions) FROM PUBLIC;

-- Current revision of one settings key (000148).
CREATE FUNCTION core.get_agent_settings(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid; v core.agent_settings_versions;
BEGIN
  t := core.require_settings_authority((p->>'installationId')::uuid);
  SELECT * INTO v FROM core.agent_settings_versions
   WHERE tenant_id = t AND installation_id = (p->>'installationId')::uuid
     AND settings_key = p->>'settingsKey'
   ORDER BY version DESC LIMIT 1;
  IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found', 'agent settings'); END IF;
  RETURN core.agent_settings_version_json(v);
END $$;
ALTER FUNCTION core.get_agent_settings(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_settings(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_settings(jsonb) TO agentdb_api;

-- One immutable revision; authority is checked against the revision's installation (000148).
CREATE FUNCTION core.get_agent_settings_version(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.agent_settings_versions;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v FROM core.agent_settings_versions
   WHERE tenant_id = core.current_tenant_id()
     AND settings_version_id = (p->>'settingsVersionId')::uuid;
  IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found', 'settings version'); END IF;
  PERFORM core.require_settings_authority(v.installation_id);
  RETURN core.agent_settings_version_json(v);
END $$;
ALTER FUNCTION core.get_agent_settings_version(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_settings_version(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_settings_version(jsonb) TO agentdb_api;

-- Policy catalogue (000176 cmd_publish_policy, cmd_bind_policy) -----------------------------

CREATE FUNCTION core.cmd_publish_policy(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_settings_authority((p->>'installationId')::uuid, true);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['installationId','policyKey','evaluatorKey',
    'evaluatorVersion','enforcementPoint','parameters']);
  IF p->>'policyKey' IS NULL OR p->>'policyKey' !~ '^[a-z][a-z0-9._-]{0,127}$'
     OR jsonb_typeof(p->'evaluatorVersion') IS DISTINCT FROM 'number' THEN
    PERFORM core.fail_closed('validation_failed', 'policy identity');
  END IF;
  -- module_legacy_registration(..., 'policy.evaluate', ...) finds no hook module.
  PERFORM core.fail_closed('capability_not_installed', 'policy evaluator module');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_publish_policy(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_publish_policy(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_publish_policy(jsonb, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_bind_policy(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_settings_authority((p->>'installationId')::uuid, true);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['installationId','policyVersionId','expectedVersion',
    'required','active']);
  IF p->'expectedVersion' IS NULL OR jsonb_typeof(p->'required') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN
    PERFORM core.fail_closed('validation_failed', 'binding fields');
  END IF;
  PERFORM core.assert_jsonb_int_range(p->'expectedVersion', 0, 2147483646, 'expectedVersion');
  -- Only cmd_publish_policy creates policy versions, so none can be found.
  PERFORM core.fail_closed('not_found', 'policy version');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_bind_policy(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_bind_policy(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_bind_policy(jsonb, text, bytea) TO agentdb_api;

-- Governance snapshots (000176 create, 000150 reads, 000153 action read) ---------------------

CREATE FUNCTION core.cmd_create_governance_snapshot(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid; v core.agent_settings_versions;
BEGIN
  t := core.require_settings_authority((p->>'installationId')::uuid);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['installationId','settingsKey','expectedSettingsVersion']);
  IF p->'expectedSettingsVersion' IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'settings version required');
  END IF;
  PERFORM core.assert_jsonb_int_range(p->'expectedSettingsVersion', 1, 2147483647, 'settings version');
  SELECT * INTO v FROM core.agent_settings_versions
   WHERE tenant_id = t AND installation_id = (p->>'installationId')::uuid
     AND settings_key = p->>'settingsKey'
   ORDER BY version DESC LIMIT 1;
  IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found', 'settings'); END IF;
  IF v.version IS DISTINCT FROM (p->>'expectedSettingsVersion')::integer THEN
    PERFORM core.fail_closed('version_conflict', 'settings snapshot');
  END IF;
  -- module_legacy_registration(..., 'settings.validate', ...) finds no hook module.
  PERFORM core.fail_closed('capability_not_installed', 'settings snapshot module');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_create_governance_snapshot(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_governance_snapshot(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_governance_snapshot(jsonb, text, bytea) TO agentdb_api;

CREATE FUNCTION core.get_governance_snapshot(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.fail_closed('not_found', 'governance snapshot');
  RETURN NULL;
END $$;
ALTER FUNCTION core.get_governance_snapshot(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_governance_snapshot(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_governance_snapshot(jsonb) TO agentdb_api;

-- The worker reads the snapshot of its own live attempt's run.
CREATE FUNCTION core.get_worker_governance_snapshot(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE g integer;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT generation INTO g FROM core.work_attempts
   WHERE tenant_id = core.current_tenant_id() AND attempt_id = (p->>'attemptId')::uuid;
  PERFORM core.live_worker_attempt((p->>'attemptId')::uuid, g);
  PERFORM core.fail_closed('not_found', 'governance snapshot');
  RETURN NULL;
END $$;
ALTER FUNCTION core.get_worker_governance_snapshot(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_worker_governance_snapshot(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_worker_governance_snapshot(jsonb) TO agentdb_api;

-- Approvers learn whether an action is governed (000153). No run carries a snapshot, so an
-- action is ungoverned unless its installation has settings, which then fails closed.
CREATE FUNCTION core.get_action_governance_snapshot(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  ac core.actions; install uuid;
BEGIN
  -- 000182 require_action_approver: an active member holding an unscoped action.approve grant.
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.principals pr
      JOIN core.memberships m ON m.principal_id = pr.principal_id AND m.tenant_id = t
      JOIN core.capability_grants g ON g.principal_id = pr.principal_id AND g.tenant_id = t
      WHERE pr.principal_id = actor AND pr.status = 'active' AND m.revoked_at IS NULL
        AND m.valid_from <= clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
        AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability = 'action.approve') THEN
    PERFORM core.fail_closed('permission_denied', 'action approver');
  END IF;
  SELECT * INTO ac FROM core.actions WHERE tenant_id = t AND action_id = (p->>'actionId')::uuid;
  IF ac.action_id IS NULL THEN PERFORM core.fail_closed('not_found', 'action'); END IF;
  SELECT installation_id INTO install FROM core.runs WHERE tenant_id = t AND run_id = ac.run_id;
  IF EXISTS (SELECT FROM core.agent_settings_versions WHERE tenant_id = t AND installation_id = install) THEN
    PERFORM core.fail_closed('validation_failed', 'governed action snapshot missing');
  END IF;
  RETURN jsonb_build_object('governed', false);
END $$;
ALTER FUNCTION core.get_action_governance_snapshot(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_action_governance_snapshot(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_action_governance_snapshot(jsonb) TO agentdb_api;

-- Worker governance evaluation (000151, 000167) --------------------------------------------

-- Committed JSON input and evidence of the live execution's run (000167).
CREATE FUNCTION core.get_governance_material(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE e core.executions; a core.artifacts; material jsonb := '{}'; selector text;
BEGIN
  e := core.live_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer);
  FOREACH selector IN ARRAY ARRAY['input','evidence'] LOOP
    SELECT * INTO a FROM core.artifacts
     WHERE tenant_id = e.tenant_id AND artifact_id = (p->>(selector || 'ArtifactId'))::uuid
       AND run_id = e.run_id AND status = 'finalized'
     FOR SHARE;
    IF a.artifact_id IS NULL OR a.media_type <> 'application/json' OR a.byte_size > 65536
       OR a.content_sha256 IS DISTINCT FROM core.require_sha256(p->>(selector || 'Sha256')) THEN
      PERFORM core.fail_closed('validation_failed', 'governance evidence commitment');
    END IF;
    material := material || jsonb_build_object(
      CASE WHEN selector = 'input' THEN 'manifest' ELSE 'evidence' END,
      jsonb_build_object('artifactId', a.artifact_id, 'sha256', encode(a.content_sha256, 'hex'),
        'byteLength', a.byte_size, 'mediaType', a.media_type, 'handle', a.storage_handle));
  END LOOP;
  RETURN material;
END $$;
ALTER FUNCTION core.get_governance_material(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_governance_material(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_governance_material(jsonb) TO agentdb_api;

CREATE FUNCTION core.cmd_evaluate_governance(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.live_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['executionId','generation','enforcementPoint',
    'inputArtifactId','inputSha256','evidenceArtifactId','evidenceSha256','facts','manifestJson',
    'evidenceJson']);
  -- assert_governance_material resolves the 'governance.validate' hook of the pinned run.
  PERFORM core.fail_closed('capability_not_installed', 'governance evidence module');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_evaluate_governance(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_evaluate_governance(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_evaluate_governance(jsonb, text, bytea) TO agentdb_api;

-- inspect_governance_coverage reads the run's pinned snapshot, which no run carries.
CREATE FUNCTION core.get_worker_governance_coverage(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.live_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer);
  PERFORM core.fail_closed('not_found', 'governance snapshot');
  RETURN NULL;
END $$;
ALTER FUNCTION core.get_worker_governance_coverage(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_worker_governance_coverage(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_worker_governance_coverage(jsonb) TO agentdb_api;

-- Agent specializations (000176 put, 000157 reads, 000160 catalog) --------------------------

-- 000157 domain_assert_request, require_specialization_admin: tenant admins of an active
-- installation; anything else is indistinguishable from a missing installation.
CREATE FUNCTION core.require_specialization_admin(p_installation uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.agent_installations i WHERE i.tenant_id = t
       AND i.installation_id = p_installation AND i.lifecycle = 'active')
     OR NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t
       AND m.principal_id = core.current_principal_id() AND m.role_name = 'tenant_admin'
       AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('not_found', 'agent installation');
  END IF;
END $$;
ALTER FUNCTION core.require_specialization_admin(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_specialization_admin(uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_put_agent_specialization(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE keys text[] := ARRAY['installationId','specializationKey','moduleKey','expectedVersion','extensionFields'];
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' OR NOT p ?& keys OR octet_length(p::text) > 65536
     OR EXISTS (SELECT FROM jsonb_object_keys(p) k WHERE NOT k = ANY(keys))
     OR EXISTS (SELECT FROM unnest(keys) k WHERE jsonb_typeof(p->k) = 'null') THEN
    PERFORM core.fail_closed('validation_failed', 'domain request');
  END IF;
  PERFORM core.require_specialization_admin((p->>'installationId')::uuid);
  IF p->>'moduleKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'specializationKey' !~ '^[a-z][a-z0-9._-]{1,95}$'
     OR jsonb_typeof(p->'expectedVersion') <> 'number' OR p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,8})$'
     OR jsonb_typeof(p->'extensionFields') <> 'array' OR jsonb_array_length(p->'extensionFields') > 32 THEN
    PERFORM core.fail_closed('validation_failed', 'specialization contract');
  END IF;
  -- module_legacy_registration(..., 'specialization', ...) finds no hook module.
  PERFORM core.fail_closed('capability_not_installed', 'installed specialization module');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_put_agent_specialization(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_agent_specialization(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_agent_specialization(jsonb, text, bytea) TO agentdb_api;

-- 000157 get_agent_specialization; 000160 get_agent_specialization_catalog reads it first.
CREATE FUNCTION core.get_agent_specialization(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.fail_closed('not_found', 'specialization');
  RETURN NULL;
END $$;
ALTER FUNCTION core.get_agent_specialization(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_specialization(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_specialization(jsonb) TO agentdb_api;

CREATE FUNCTION core.get_agent_specialization_catalog(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN core.get_agent_specialization(p);
END $$;
ALTER FUNCTION core.get_agent_specialization_catalog(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_specialization_catalog(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_specialization_catalog(jsonb) TO agentdb_api;

CREATE FUNCTION core.get_agent_specialization_version(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.fail_closed('not_found', 'specialization');
  RETURN NULL;
END $$;
ALTER FUNCTION core.get_agent_specialization_version(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_specialization_version(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_specialization_version(jsonb) TO agentdb_api;

-- Module settings (000175) ------------------------------------------------------------------

CREATE FUNCTION core.put_module_settings(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  required text[] := ARRAY['moduleKey','expectedRevision','values'];
  allowed text[] := ARRAY['moduleKey','expectedRevision','values','installationId'];
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF p IS NULL OR jsonb_typeof(p) <> 'object' OR NOT p ?& required OR octet_length(p::text) > 65536
     OR EXISTS (SELECT FROM jsonb_object_keys(p) k WHERE NOT k = ANY(allowed))
     OR EXISTS (SELECT FROM unnest(required) k WHERE jsonb_typeof(p->k) = 'null') THEN
    PERFORM core.fail_closed('validation_failed', 'domain request');
  END IF;
  IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
      AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied', 'module settings administrator');
  END IF;
  PERFORM core.assert_jsonb_int_range(p->'expectedRevision', 0, 2147483646, 'expectedRevision');
  IF jsonb_typeof(p->'values') IS DISTINCT FROM 'object' OR NOT EXISTS (
      SELECT FROM core.tenant_module_installations i JOIN core.module_versions v
        ON v.module_key = i.module_key AND v.version = i.module_version
       WHERE i.tenant_id = t AND i.module_key = p->>'moduleKey' AND i.status = 'active'
         AND v.manifest ? 'settings') THEN
    PERFORM core.fail_closed('not_found', 'module settings');
  END IF;
  -- The baseline keeps no tenant or module settings store and pins no settings into the
  -- module dispatch context, so a declared settings contract cannot be installed.
  PERFORM core.fail_closed('capability_not_installed', 'module settings store');
  RETURN NULL;
END $$;
ALTER FUNCTION core.put_module_settings(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.put_module_settings(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.put_module_settings(jsonb, text, bytea) TO agentdb_api;

-- universal-policy.v1 legacy commands (000207, 000208, 000213) -----------------------------

CREATE FUNCTION core.cmd_delegate_universal_policy(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['contractVersion','executionId',
    'representedUserPrincipalId','expiresAt','active','expectedVersion']);
  IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1'
     OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN
    PERFORM core.fail_closed('validation_failed', 'delegation contract');
  END IF;
  IF NOT EXISTS (SELECT FROM core.executions WHERE tenant_id = t
      AND execution_id = (p->>'executionId')::uuid) THEN
    PERFORM core.fail_closed('not_found', 'delegated execution');
  END IF;
  PERFORM core.fail_closed('capability_not_installed', 'universal policy v1 catalogue');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_delegate_universal_policy(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_delegate_universal_policy(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_delegate_universal_policy(jsonb, text, bytea) TO agentdb_api;

-- Only an active service member holding an unscoped universal.policy.evidence grant.
CREATE FUNCTION core.cmd_accept_universal_policy_evidence(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['contractVersion','actionId','policyVersionId',
    'criteriaSha256','modelId','modelVersion','inputSha256','factsRevision','labels','probabilities',
    'confidence','observedAt','expiresAt']);
  IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1'
     OR NOT EXISTS (SELECT FROM core.principals pr JOIN core.memberships m USING (principal_id)
       WHERE pr.principal_id = actor AND pr.kind = 'service' AND pr.status = 'active'
         AND m.tenant_id = t AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp()))
     OR NOT EXISTS (SELECT FROM core.capability_grants g WHERE g.tenant_id = t
       AND g.principal_id = actor AND g.capability = 'universal.policy.evidence'
       AND g.scope = '{}'::jsonb AND g.revoked_at IS NULL) THEN
    PERFORM core.fail_closed('permission_denied', 'trusted classifier producer');
  END IF;
  IF NOT EXISTS (SELECT FROM core.actions WHERE tenant_id = t AND action_id = (p->>'actionId')::uuid) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  PERFORM core.fail_closed('capability_not_installed', 'universal policy v1 catalogue');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_accept_universal_policy_evidence(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_universal_policy_evidence(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_universal_policy_evidence(jsonb, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_evaluate_universal_policy(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id();
BEGIN
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['contractVersion','actionId']);
  IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'policy contract');
  END IF;
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.actions WHERE tenant_id = t AND action_id = (p->>'actionId')::uuid) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  PERFORM core.fail_closed('capability_not_installed', 'universal policy v1 catalogue');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_evaluate_universal_policy(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_evaluate_universal_policy(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_evaluate_universal_policy(jsonb, text, bytea) TO agentdb_api;

-- Only a designated reviewer: an active member holding an unscoped human.decide grant.
CREATE FUNCTION core.cmd_review_universal_policy(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); a core.actions;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['contractVersion','actionId','requirementKey','decision']);
  IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR p->>'decision' IS NULL
     OR p->>'decision' NOT IN ('approve','reject')
     OR NOT EXISTS (SELECT FROM core.principals pr
       JOIN core.memberships m ON m.principal_id = pr.principal_id AND m.tenant_id = t
       JOIN core.capability_grants g ON g.principal_id = pr.principal_id AND g.tenant_id = t
       WHERE pr.principal_id = actor AND pr.status = 'active' AND m.revoked_at IS NULL
         AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
         AND g.revoked_at IS NULL AND g.capability = 'human.decide' AND g.scope = '{}'::jsonb) THEN
    PERFORM core.fail_closed('permission_denied', 'designated policy reviewer');
  END IF;
  SELECT * INTO a FROM core.actions WHERE tenant_id = t AND action_id = (p->>'actionId')::uuid;
  IF a.action_id IS NULL OR a.intent->>'actorPrincipalId' = actor::text THEN
    PERFORM core.fail_closed('permission_denied', 'direct action review subject');
  END IF;
  PERFORM core.fail_closed('capability_not_installed', 'universal policy v1 catalogue');
  RETURN NULL;
END $$;
ALTER FUNCTION core.cmd_review_universal_policy(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_review_universal_policy(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_review_universal_policy(jsonb, text, bytea) TO agentdb_api;
