-- Follow-up 4: worker-prepared protected actions run through one definer command.
-- The worker action route read core.pool_workers, executions, work_attempts, runs and
-- capability_grants as agentdb_api and row-locked them, which the runtime roles may not do
-- (SELECT only on the authority tables), so every worker prepare failed with 42501.
-- cmd_prepare_worker_action checks the live worker credential, attempt and generation, the
-- attempt's queue item, the installation, the module authority and its action.execute grant
-- and the run-bound input artifact, then lands the action in review_required, whose release
-- the approval trigger gates through core.governance_may_release_action. A governance
-- snapshot is never bound: cmd_prepare_governed_action checks the live execution and refuses.
-- Released files stay unchanged (append-only).
SET LOCAL check_function_bodies = off;
CREATE FUNCTION core.cmd_prepare_worker_action(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := core.current_tenant_id(); e core.executions; a core.work_attempts;
  v_module text := 'cogit.universal-policy'; v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_inst uuid; v_actor uuid; v_artifact uuid; v_digest bytea; v_intent jsonb; v_row core.actions; v_result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN PERFORM core.fail_closed('validation_failed', 'worker action'); END IF;
  IF p ? 'governanceSnapshotId' THEN RETURN core.cmd_prepare_governed_action(p, p_key, p_hash); END IF;
  IF COALESCE(p ->> 'executionId', '') !~ v_uuid OR jsonb_typeof(p -> 'generation') IS DISTINCT FROM 'number'
     OR (p ->> 'generation') !~ '^[0-9]{1,9}$' OR NULLIF(p ->> 'caseId', '') IS NOT NULL
     OR COALESCE(p -> 'inputAttachments', 'null') NOT IN ('null', '[]')
     OR p ? 'inputArtifactId' AND COALESCE(p ->> 'inputArtifactId', '') !~ v_uuid
     OR char_length(COALESCE(p ->> 'provider', '')) NOT BETWEEN 1 AND 64
     OR char_length(COALESCE(p ->> 'credentialAccount', '')) NOT BETWEEN 1 AND 128
     OR char_length(COALESCE(p ->> 'operation', '')) NOT BETWEEN 1 AND 64
     OR char_length(btrim(COALESCE(p ->> 'actionKey', ''))) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'worker action'); END IF;
  v_digest := core.require_sha256(p ->> 'inputSha256');
  v_artifact := (p ->> 'inputArtifactId')::uuid;
  -- Live credential, attempt and generation (lease, worker principal, bound attempt and worker).
  e := core.live_worker_execution((p ->> 'executionId')::uuid, (p ->> 'generation')::integer);
  a := core.live_worker_attempt(e.attempt_id, e.generation);
  IF e.run_id IS DISTINCT FROM a.run_id OR e.work_item_id IS DISTINCT FROM a.work_item_id THEN
    PERFORM core.fail_closed('stale_attempt', 'execution attempt'); END IF;
  IF NOT EXISTS (SELECT FROM core.queue q WHERE q.tenant_id = t AND q.item_id = a.work_item_id
      AND q.run_id = a.run_id AND q.state = 'claimed' AND q.generation = a.generation) THEN
    PERFORM core.fail_closed('stale_attempt', 'queue item'); END IF;
  SELECT i.installation_id, i.principal_id INTO v_inst, v_actor FROM core.runs r
    JOIN core.agent_installations i ON i.tenant_id = r.tenant_id AND i.installation_id = r.installation_id
   WHERE r.tenant_id = t AND r.run_id = e.run_id AND i.lifecycle IN ('active', 'draining', 'retained');
  IF v_actor IS NULL THEN PERFORM core.fail_closed('stale_attempt', 'installation'); END IF;
  PERFORM core.require_active_tenant(t);
  -- The agent's action.execute grant and the installation's approved module binding are
  -- independent; neither conveys permission to dispatch.
  IF NOT core.tenant_export_allowed(t, v_actor, v_module, 'action.execute') THEN
    PERFORM core.fail_closed('permission_denied', 'action capability'); END IF;
  PERFORM 1 FROM core.agent_installation_modules b
    JOIN core.tenant_module_installations m ON m.tenant_id = b.tenant_id AND m.module_key = b.module_key
    JOIN core.modules c ON c.module_key = m.module_key
    JOIN core.module_versions v ON v.module_key = m.module_key AND v.version = m.module_version
     AND v.artifact_sha256 = m.artifact_sha256
   WHERE b.tenant_id = t AND b.installation_id = v_inst AND b.module_key = v_module AND m.status = 'active'
     AND c.publication_authority = 'approved_first_party' AND v.manifest #>> '{platform,contract,major}' = '2'
     AND b.approved_exports @> '[{"kind":"command","key":"action.evaluate","contractId":"universal-policy.v1"}]'
   FOR KEY SHARE OF m;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied', 'action module binding'); END IF;
  PERFORM 1 FROM core.artifacts WHERE tenant_id = t AND run_id = e.run_id AND artifact_id = v_artifact
    AND content_sha256 = v_digest AND status = 'finalized' AND byte_size <= 1000000 FOR KEY SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied', 'action input artifact'); END IF;
  v_result := core.claim_idempotency(t, core.current_principal_id(), 'actions.prepare', p_key, p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  v_intent := jsonb_build_object('provider', p ->> 'provider', 'credentialAccount', p ->> 'credentialAccount',
    'operation', p ->> 'operation', 'idempotencyKey', p ->> 'actionKey', 'inputSha256', encode(v_digest, 'hex'),
    'inputArtifactId', v_artifact, 'executionId', e.execution_id, 'actorPrincipalId', v_actor);
  INSERT INTO core.actions AS x (tenant_id, run_id, work_item_id, execution_id, action_type, idempotency_key,
      intent, intent_sha256, lifecycle)
  VALUES (t, e.run_id, e.work_item_id, e.execution_id, 'provider.approve', p ->> 'actionKey', v_intent,
      sha256(convert_to(v_intent::text, 'UTF8')), 'review_required')
  ON CONFLICT (tenant_id, run_id, idempotency_key) DO UPDATE SET updated_at = clock_timestamp()
   WHERE x.intent = excluded.intent AND x.execution_id = excluded.execution_id AND x.lifecycle = 'review_required'
  RETURNING * INTO v_row;
  IF NOT FOUND THEN PERFORM core.fail_closed('idempotency_conflict', 'worker action'); END IF;
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(t, core.current_principal_id(), 'actions.prepare', p_key, 201, v_result,
    'action', v_row.action_id);
  RETURN v_result;
END $$;
ALTER FUNCTION core.cmd_prepare_worker_action(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_worker_action(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_worker_action(jsonb, text, bytea) TO agentdb_api;
