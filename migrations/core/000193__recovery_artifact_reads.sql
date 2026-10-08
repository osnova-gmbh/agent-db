-- A replacement may recover only output bytes committed by its lineage and
-- named with their exact commitment in its published, pinned Runtime checkpoint.
-- Older finalizations cannot prove execution provenance and remain unreadable
-- through this new grant. Do not infer provenance from evidence or upload rows.

CREATE UNIQUE INDEX artifact_links_execution_output_uidx
  ON core.artifact_links (tenant_id, object_id, artifact_id)
  WHERE rel = 'execution_output';

ALTER FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text)
  RENAME TO finalize_execution_artifact_without_recovery_link;
REVOKE ALL ON FUNCTION core.finalize_execution_artifact_without_recovery_link(uuid, integer, uuid, text, bigint, text, bytea, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finalize_execution_artifact(
  p_execution_id uuid, p_generation integer, p_upload_id uuid, p_sha256 text,
  p_byte_length bigint, p_idempotency_key text, p_request_hash bytea, p_token text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_result jsonb;
  v_exec core.executions%ROWTYPE;
  v_artifact_id uuid;
BEGIN
  -- The original command checks the live execution and verified bytes, including
  -- deduplication and idempotent replay. The link shares its transaction.
  v_result := core.finalize_execution_artifact_without_recovery_link(
    p_execution_id, p_generation, p_upload_id, p_sha256, p_byte_length,
    p_idempotency_key, p_request_hash, p_token
  );
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  SELECT a.artifact_id INTO v_artifact_id
    FROM core.artifacts a
   WHERE a.tenant_id = v_exec.tenant_id
     AND a.artifact_id = (v_result ->> 'artifactId')::uuid
     AND a.sha256 = core.require_sha256(p_sha256)
     AND a.byte_length = p_byte_length
     AND a.classification = 'restricted';
  IF v_artifact_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'execution output commitment');
  END IF;
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_exec.tenant_id, gen_random_uuid(), v_artifact_id, p_execution_id, 'execution_output')
    ON CONFLICT DO NOTHING;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text)
  TO agentdb_api;

-- Enumerate only the six artifact positions in cogit.runtime.continuation.v1.
-- AgentDb's v2 checkpoint validator intentionally validates only its envelope;
-- an arbitrary nested object is never an artifact read grant.
CREATE FUNCTION core.runtime_checkpoint_artifact_refs(p_payload jsonb)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
  v_slot jsonb;
  v_pipeline jsonb;
  v_step jsonb;
BEGIN
  IF p_payload ->> 'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
     OR p_payload #>> '{runtime,format}' IS DISTINCT FROM 'cogit.runtime.continuation.v1' THEN
    RETURN;
  END IF;
  IF jsonb_typeof(p_payload #> '{runtime,model_slots}') = 'object' THEN
    FOR v_slot IN SELECT value FROM jsonb_each(p_payload #> '{runtime,model_slots}') LOOP
      IF v_slot ->> 'phase' = 'completed' AND jsonb_typeof(v_slot -> 'response') = 'object' THEN
        RETURN NEXT v_slot -> 'response';
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(p_payload #> '{runtime,pipelines}') = 'object' THEN
    FOR v_pipeline IN SELECT value FROM jsonb_each(p_payload #> '{runtime,pipelines}') LOOP
      IF jsonb_typeof(v_pipeline -> 'steps') = 'object' THEN
        FOR v_step IN SELECT value FROM jsonb_each(v_pipeline -> 'steps') LOOP
          IF v_step ->> 'phase' IN ('completed', 'failed', 'skipped', 'cancelled', 'escalated')
             AND jsonb_typeof(v_step -> 'result') = 'object' THEN
            RETURN NEXT v_step -> 'result';
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(p_payload #> '{runtime,loops}') = 'object' THEN
    FOR v_slot IN SELECT value FROM jsonb_each(p_payload #> '{runtime,loops}') LOOP
      IF jsonb_typeof(v_slot -> 'initial') = 'object' THEN
        RETURN NEXT v_slot -> 'initial';
      END IF;
      IF jsonb_typeof(v_slot -> 'snapshot') = 'object' THEN
        RETURN NEXT v_slot -> 'snapshot';
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(p_payload #> '{runtime,loop_tools}') = 'object' THEN
    FOR v_slot IN SELECT value FROM jsonb_each(p_payload #> '{runtime,loop_tools}') LOOP
      IF v_slot ->> 'phase' IN ('intent', 'completed')
         AND jsonb_typeof(v_slot -> 'request') = 'object' THEN
        RETURN NEXT v_slot -> 'request';
      END IF;
      IF v_slot ->> 'phase' = 'completed'
         AND jsonb_typeof(v_slot -> 'result') = 'object' THEN
        RETURN NEXT v_slot -> 'result';
      END IF;
    END LOOP;
  END IF;
END;
$$;
ALTER FUNCTION core.runtime_checkpoint_artifact_refs(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.runtime_checkpoint_artifact_refs(jsonb)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.worker_recovery_artifact_allowed(
  p_tenant uuid, p_work core.work_items, p_artifact uuid
) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
  v_cp core.checkpoints%ROWTYPE;
  v_prior core.executions%ROWTYPE;
  v_art core.artifacts%ROWTYPE;
BEGIN
  IF p_work.resume_checkpoint_id IS NULL OR p_work.prior_execution_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT * INTO v_cp FROM core.checkpoints
   WHERE tenant_id = p_tenant
     AND checkpoint_id = p_work.resume_checkpoint_id
     AND execution_id = p_work.prior_execution_id
     AND format_version = 2;
  IF v_cp.checkpoint_id IS NULL
     OR v_cp.payload #>> '{runtime,execution_id}' IS DISTINCT FROM v_cp.execution_id::text
     OR v_cp.payload #>> '{runtime,original_work_id}' IS DISTINCT FROM p_work.root_work_item_id::text THEN
    RETURN false;
  END IF;
  SELECT * INTO v_prior FROM core.executions
   WHERE tenant_id = p_tenant AND execution_id = v_cp.execution_id
     AND attempt_id = v_cp.attempt_id;
  IF v_prior.execution_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_art FROM core.artifacts
   WHERE tenant_id = p_tenant AND artifact_id = p_artifact
     AND classification = 'restricted';
  IF v_art.artifact_id IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.runtime_checkpoint_artifact_refs(v_cp.payload) AS checkpoint_refs(ref)
     WHERE jsonb_typeof(checkpoint_refs.ref -> 'id') = 'string'
       AND checkpoint_refs.ref ->> 'id' = v_art.artifact_id::text
       AND jsonb_typeof(checkpoint_refs.ref -> 'metadata') = 'object'
       AND checkpoint_refs.ref #>> '{metadata,hash}' = encode(v_art.sha256, 'hex')
       AND jsonb_typeof(checkpoint_refs.ref -> 'size') = 'number'
       AND checkpoint_refs.ref ->> 'size' = v_art.byte_length::text
       AND checkpoint_refs.ref ->> 'mime_type' = v_art.media_type
       AND v_art.media_type = 'application/json'
  ) THEN RETURN false; END IF;
  RETURN EXISTS (
    WITH RECURSIVE ancestors AS (
      SELECT w.work_item_id, w.supersedes_work_item_id, 0 AS depth,
             ARRAY[w.work_item_id] AS visited
        FROM core.work_items w
       WHERE w.tenant_id = p_tenant AND w.work_item_id = p_work.work_item_id
      UNION ALL
      SELECT w.work_item_id, w.supersedes_work_item_id, a.depth + 1,
             a.visited || w.work_item_id
        FROM ancestors a
        JOIN core.work_items w ON w.tenant_id = p_tenant
                              AND w.work_item_id = a.supersedes_work_item_id
       WHERE a.depth < 128 AND w.work_item_id <> ALL (a.visited)
         AND w.root_work_item_id = p_work.root_work_item_id
         AND w.run_id IS NOT DISTINCT FROM p_work.run_id
         AND w.case_id IS NOT DISTINCT FROM p_work.case_id
         AND w.task_id IS NOT DISTINCT FROM p_work.task_id
    )
    SELECT 1 FROM ancestors prior_work
     WHERE prior_work.work_item_id = v_prior.work_item_id
       AND EXISTS (
         SELECT 1 FROM ancestors output_work
           JOIN core.executions output_exec
             ON output_exec.tenant_id = p_tenant
            AND output_exec.work_item_id = output_work.work_item_id
           JOIN core.artifact_links output_link
             ON output_link.tenant_id = p_tenant
            AND output_link.object_id = output_exec.execution_id
            AND output_link.artifact_id = p_artifact
            AND output_link.rel = 'execution_output'
       )
  );
END;
$$;
ALTER FUNCTION core.worker_recovery_artifact_allowed(uuid, core.work_items, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_recovery_artifact_allowed(uuid, core.work_items, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_get_claim_artifact(p_attempt_id uuid, p_artifact_id uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_art core.artifacts%ROWTYPE; v_work core.work_items%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id = p_attempt_id;
  v_attempt := core.require_current_attempt(p_attempt_id, v_attempt.generation);
  PERFORM core.verify_attempt_credential(core.current_principal_id(), p_token, p_attempt_id, NULL);
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS (
    SELECT 1 FROM core.request_contexts WHERE backend_pid = pg_backend_pid()
      AND xact_id = pg_current_xact_id() AND attempt_id = p_attempt_id
  ) THEN PERFORM core.fail_closed('stale_attempt', 'claim authority'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  IF core.claim_resolve_input_artifact(v_attempt.tenant_id, v_work) IS DISTINCT FROM p_artifact_id AND NOT EXISTS (
    SELECT 1 FROM core.artifact_links l JOIN core.runs r
      ON r.tenant_id = l.tenant_id AND r.run_id = l.object_id
    WHERE l.tenant_id = v_attempt.tenant_id AND l.object_id = v_work.run_id
      AND l.rel = 'input_attachment' AND l.artifact_id = p_artifact_id
      AND r.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId', p_artifact_id))
  ) AND NOT core.worker_action_artifact_allowed(v_attempt.tenant_id,v_attempt.work_item_id,p_artifact_id)
    AND NOT core.worker_recovery_artifact_allowed(v_attempt.tenant_id,v_work,p_artifact_id)
  THEN PERFORM core.fail_closed('not_found', 'claim artifact'); END IF;
  PERFORM core.lock_finalized_artifact(v_attempt.tenant_id, p_artifact_id);
  SELECT * INTO v_art FROM core.artifacts WHERE tenant_id = v_attempt.tenant_id AND artifact_id = p_artifact_id;
  RETURN jsonb_build_object('artifactId', v_art.artifact_id, 'sha256', encode(v_art.sha256, 'hex'),
    'byteLength', v_art.byte_length, 'mediaType', v_art.media_type,
    'classification', v_art.classification, 'classificationRegistryVersion', v_art.classification_registry_version,
    'handle', v_art.storage_uri);
END; $$;
ALTER FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) TO agentdb_api;

UPDATE core.component_versions
   SET version = '000193__recovery_artifact_reads', recorded_at = clock_timestamp()
 WHERE component = 'schema';
