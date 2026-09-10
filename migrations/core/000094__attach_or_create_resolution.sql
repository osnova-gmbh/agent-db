-- WS2-T06: atomic attach-or-create intake resolution.

INSERT INTO core.event_types (type_key, display_name)
VALUES ('intake.resolved', 'Case intake resolved')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES ('intake.resolved', 1, '{"version":1,"typeKey":"intake.resolved"}'::jsonb)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE OR REPLACE FUNCTION core.case_intake_json(p_row core.case_intakes)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'intakeId', p_row.intake_id,
    'inboxId', p_row.inbox_id,
    'source', p_row.source,
    'externalEventId', p_row.external_event_id,
    'artifactId', p_row.artifact_id,
    'artifact', jsonb_build_object(
      'sha256', encode(p_row.artifact_sha256, 'hex'),
      'byteLength', p_row.artifact_byte_length,
      'mediaType', p_row.artifact_media_type,
      'classification', p_row.artifact_classification
    ),
    'sourceType', p_row.source_type,
    'sourceMetadata', p_row.source_metadata,
    'fingerprint', CASE
      WHEN p_row.fingerprint IS NULL THEN NULL
      ELSE encode(p_row.fingerprint, 'hex')
    END,
    'lifecycle', p_row.lifecycle,
    'quarantineStatus', p_row.quarantine_status,
    'quarantinedAt', p_row.quarantined_at,
    'quarantineReasonCode', p_row.quarantine_reason_code,
    'triageRunId', p_row.triage_run_id,
    'triageWorkItemId', p_row.triage_work_item_id,
    'triageDispatchId', p_row.triage_dispatch_id,
    'resolvedCaseId', p_row.resolved_case_id,
    'currentDecisionId', p_row.current_decision_id,
    'version', p_row.version,
    'receivedAt', p_row.received_at,
    'updatedAt', p_row.updated_at
  ));
$$;

CREATE FUNCTION core.create_case_from_intake(
  p_tenant_id uuid,
  p_case_id uuid,
  p_title text,
  p_actor_id uuid,
  p_source_identity text
)
RETURNS core.cases
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_workspace uuid;
  v_row core.cases%ROWTYPE;
BEGIN
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'case title');
  END IF;
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = p_tenant_id AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  PERFORM core.register_resource_object(p_tenant_id, p_case_id, 'case', 1, v_workspace);
  INSERT INTO core.cases (
    tenant_id, case_id, workspace_id, title, lifecycle, completion_policy_version
  ) VALUES (
    p_tenant_id, p_case_id, v_workspace, btrim(p_title), 'open', 1
  );
  INSERT INTO core.case_participants (
    tenant_id, participant_id, case_id, principal_id, role
  ) VALUES (
    p_tenant_id, gen_random_uuid(), p_case_id, p_actor_id, 'owner'
  );
  INSERT INTO core.event_streams (
    tenant_id, stream_id, stream_key, current_position, current_hash
  ) VALUES (
    p_tenant_id, p_case_id, 'case:' || p_case_id::text,
    0, decode(repeat('00', 32), 'hex')
  );
  PERFORM core.append_case_attributed_event(
    p_tenant_id,
    gen_random_uuid(),
    'case.created',
    jsonb_build_object('caseId', p_case_id, 'title', btrim(p_title)),
    p_case_id,
    NULL,
    p_source_identity,
    NULL
  );
  SELECT * INTO v_row
    FROM core.cases
   WHERE tenant_id = p_tenant_id AND case_id = p_case_id;
  RETURN v_row;
END;
$$;
ALTER FUNCTION core.create_case_from_intake(uuid, uuid, text, uuid, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.create_case_from_intake(uuid, uuid, text, uuid, text)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION core.create_case_from_intake(uuid, uuid, text, uuid, text)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.apply_case_start_template(
  p_tenant_id uuid,
  p_case_id uuid,
  p_input_artifact_id uuid,
  p_template_key text,
  p_template_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_template_key IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM core.fail_closed('invalid_transition', 'case start templates unavailable');
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_resolve_case_intake(
  p_decision_id uuid,
  p_intake_id uuid,
  p_expected_version bigint,
  p_candidate_id uuid,
  p_disposition text,
  p_case_id uuid,
  p_case_title text,
  p_start_template_key text,
  p_start_template_version integer,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_replay jsonb;
  v_intake core.case_intakes%ROWTYPE;
  v_candidate core.case_resolution_candidates%ROWTYPE;
  v_case core.cases%ROWTYPE;
  v_lifecycle text;
  v_event_id uuid := gen_random_uuid();
  v_audit uuid;
  v_links jsonb;
  v_streams jsonb;
  v_start jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'intakes.resolve', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_intake := core.lock_case_intake(p_intake_id);
  IF v_intake.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF v_intake.lifecycle NOT IN ('accepted', 'normalizing', 'resolving')
     OR v_intake.quarantine_status = 'quarantined'
     OR v_intake.resolved_case_id IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', v_intake.lifecycle);
  END IF;
  SELECT * INTO v_candidate
    FROM core.case_resolution_candidates
   WHERE tenant_id = v_tenant
     AND candidate_id = p_candidate_id
     AND intake_id = p_intake_id
   FOR UPDATE;
  IF v_candidate.candidate_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'resolution candidate');
  END IF;
  IF p_disposition NOT IN ('attach', 'create', 'reject', 'unresolved')
     OR v_candidate.disposition IS DISTINCT FROM p_disposition THEN
    PERFORM core.fail_closed('validation_failed', 'resolution disposition');
  END IF;
  IF v_candidate.requires_attention OR EXISTS (
    SELECT 1
      FROM core.case_resolution_candidates other
     WHERE other.tenant_id = v_tenant
       AND other.intake_id = p_intake_id
       AND other.candidate_id <> v_candidate.candidate_id
       AND (other.disposition, other.candidate_case_id)
             IS DISTINCT FROM (v_candidate.disposition, v_candidate.candidate_case_id)
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'resolution requires attention');
  END IF;

  IF p_disposition = 'attach' THEN
    IF p_case_id IS NULL
       OR v_candidate.candidate_case_id IS DISTINCT FROM p_case_id
       OR p_case_title IS NOT NULL
       OR p_start_template_key IS NOT NULL
       OR p_start_template_version IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'candidate case');
    END IF;
    PERFORM core.require_case_participant(p_case_id);
    v_case := core.lock_case(p_case_id);
    v_lifecycle := 'attached';
  ELSIF p_disposition = 'create' THEN
    IF p_case_id IS NULL OR p_case_title IS NULL
       OR v_candidate.candidate_case_id IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'create case');
    END IF;
    v_case := core.create_case_from_intake(
      v_tenant,
      p_case_id,
      p_case_title,
      v_actor,
      'intake:' || p_intake_id::text || ':case-created'
    );
    v_lifecycle := 'created_case';
  ELSE
    IF p_case_id IS NOT NULL
       OR p_case_title IS NOT NULL
       OR p_start_template_key IS NOT NULL
       OR p_start_template_version IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'non-case resolution');
    END IF;
    v_lifecycle := CASE WHEN p_disposition = 'reject' THEN 'rejected' ELSE 'unresolved' END;
  END IF;

  INSERT INTO core.case_resolution_decisions (
    tenant_id, decision_id, intake_id, candidate_id, disposition,
    resolved_case_id, created_by
  ) VALUES (
    v_tenant, p_decision_id, p_intake_id, p_candidate_id, p_disposition,
    p_case_id, v_actor
  );
  IF p_case_id IS NOT NULL THEN
    INSERT INTO core.artifact_links (
      tenant_id, link_id, artifact_id, object_id, rel
    ) VALUES (
      v_tenant, gen_random_uuid(), v_intake.artifact_id, p_case_id, 'intake_source'
    );
  END IF;
  UPDATE core.case_intakes
     SET lifecycle = v_lifecycle,
         resolved_case_id = p_case_id,
         current_decision_id = p_decision_id,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND intake_id = p_intake_id
   RETURNING * INTO v_intake;
  PERFORM core.maybe_failpoint('after_resolution_case_link');

  v_audit := core.tenant_audit_stream_id(v_tenant);
  v_links := jsonb_build_array(
    jsonb_build_object('objectId', p_intake_id, 'roleName', 'subject'),
    jsonb_build_object('objectId', v_intake.artifact_id, 'roleName', 'evidence')
  );
  v_streams := jsonb_build_array(
    jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
    jsonb_build_object(
      'streamId', p_intake_id, 'streamKey', 'intake:' || p_intake_id::text
    )
  );
  IF p_case_id IS NOT NULL THEN
    v_links := v_links || jsonb_build_array(
      jsonb_build_object('objectId', p_case_id, 'roleName', 'resolved_case')
    );
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text)
    );
  END IF;
  PERFORM core.append_event_attributed(
    v_tenant,
    v_event_id,
    'intake.resolved',
    1,
    jsonb_build_object(
      'intakeId', p_intake_id,
      'caseId', p_case_id,
      'candidateId', p_candidate_id,
      'decisionId', p_decision_id,
      'disposition', p_disposition
    ),
    v_links,
    v_streams,
    v_intake.artifact_classification,
    1, 1, 1,
    NULL,
    p_idempotency_key || ':event',
    'intake:' || p_intake_id::text || ':resolved',
    NULL,
    NULL
  );
  IF p_disposition = 'create' THEN
    v_start := core.apply_case_start_template(
      v_tenant, p_case_id, v_intake.artifact_id,
      p_start_template_key, p_start_template_version
    );
  ELSE
    v_start := '[]'::jsonb;
  END IF;
  v_result := jsonb_strip_nulls(jsonb_build_object(
    'intake', core.case_intake_json(v_intake),
    'case', CASE WHEN p_case_id IS NULL THEN NULL ELSE core.case_json(v_case) END,
    'decisionId', p_decision_id,
    'resolutionEventId', v_event_id,
    'startTemplateKey', p_start_template_key,
    'startTemplateVersion', p_start_template_version,
    'startedWork', v_start
  ));
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'intakes.resolve', p_idempotency_key,
    200, v_result, 'case_intake', p_intake_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_resolve_case_intake(
  uuid, uuid, bigint, uuid, text, uuid, text, text, integer, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resolve_case_intake(
  uuid, uuid, bigint, uuid, text, uuid, text, text, integer, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resolve_case_intake(
  uuid, uuid, bigint, uuid, text, uuid, text, text, integer, text, bytea
) TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000094__attach_or_create_resolution',
       recorded_at = now()
 WHERE component = 'schema';
