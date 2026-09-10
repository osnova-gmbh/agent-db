-- WS1-T07: declared, fenced projection rebuild from immutable event streams.

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('projection.rebuild.started', 'Projection rebuild started'),
  ('projection.rebuild.completed', 'Projection rebuild completed'),
  ('projection.rebuild.failed', 'Projection rebuild failed')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key LIKE 'projection.rebuild.%'
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.projection_rebuild_registry()
RETURNS TABLE (
  projection_key text,
  scope_kind text,
  reducer_version integer,
  minimum_event_version integer,
  commitment_version text
)
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT *
    FROM (VALUES
      ('case.lifecycle', 'case', 1, 1, 'agentdb-projection-v1'),
      ('task.lifecycle', 'task', 1, 1, 'agentdb-projection-v1'),
      ('run.lifecycle', 'run', 1, 1, 'agentdb-projection-v1')
    ) AS registry(
      projection_key, scope_kind, reducer_version, minimum_event_version, commitment_version
    );
$$;
ALTER FUNCTION core.projection_rebuild_registry() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_rebuild_registry() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.projection_rebuild_registry() TO agentdb_coordinator;

CREATE FUNCTION core.projection_commitment_v1(p_projection jsonb)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT sha256(
    convert_to('agentdb.projection.v1', 'UTF8')
      || decode('00', 'hex')
      || convert_to(core.rfc8785_jsonb(p_projection), 'UTF8')
  );
$$;
ALTER FUNCTION core.projection_commitment_v1(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_commitment_v1(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.projection_commitment_v1(jsonb) TO agentdb_coordinator;

CREATE FUNCTION core.projection_reducer_accepts_event_v1(
  p_projection_key text,
  p_type_key text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT CASE p_projection_key
    WHEN 'case.lifecycle' THEN p_type_key = ANY (ARRAY[
      'case.created', 'case.transitioned', 'case.completed', 'case.cancelled',
      'case.reopened', 'case.participant.added', 'case.participant.removed',
      'task.created', 'task.transitioned', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled', 'timer.fired',
      'attention.requested', 'attention.resolved', 'query.accepted', 'work.claimed',
      'execution.started', 'execution.evidence', 'execution.finished', 'work.settled',
      'run.succeeded', 'run.failed', 'work.parked', 'checkpoint.created', 'work.resumed',
      'attempt.expired', 'context.manifest.created', 'context.snapshot.compiled'
    ])
    WHEN 'task.lifecycle' THEN p_type_key = ANY (ARRAY[
      'task.created', 'task.transitioned', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled', 'timer.fired',
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed', 'work.parked',
      'checkpoint.created', 'work.resumed', 'attempt.expired', 'context.snapshot.compiled'
    ])
    WHEN 'run.lifecycle' THEN p_type_key = ANY (ARRAY[
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'run.cancelled', 'run.grant.created', 'run.grant.revoked', 'work.parked',
      'checkpoint.created', 'attempt.expired', 'context.snapshot.compiled'
    ])
    ELSE false
  END;
$$;
ALTER FUNCTION core.projection_reducer_accepts_event_v1(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_reducer_accepts_event_v1(text, text) FROM PUBLIC;

CREATE FUNCTION core.projection_rebuild_active(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM core.maintenance_claims claim
     WHERE claim.tenant_id = p_tenant_id
       AND claim.job_kind = 'projection.rebuild'
       AND claim.resource_type = 'tenant'
       AND claim.resource_id = p_tenant_id
       AND claim.status = 'claimed'
       AND claim.claim_expires_at > statement_timestamp()
  );
$$;
ALTER FUNCTION core.projection_rebuild_active(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_rebuild_active(uuid) FROM PUBLIC;

CREATE FUNCTION core.guard_projection_rebuild_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_tenant := OLD.tenant_id;
  ELSE
    v_tenant := NEW.tenant_id;
  END IF;
  IF v_tenant IS NOT NULL
     AND NOT (
       session_user = 'agentdb_coordinator'
       AND current_setting('agentdb.projection_rebuild_tenant', true) = v_tenant::text
     ) THEN
    PERFORM pg_advisory_xact_lock_shared(8742084, hashtext(v_tenant::text));
    IF core.projection_rebuild_active(v_tenant) THEN
      PERFORM core.fail_closed('conflict', 'projection rebuild active');
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_projection_rebuild_write() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_projection_rebuild_write() FROM PUBLIC;

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'objects', 'events', 'event_streams', 'event_stream_entries', 'event_objects',
    'cases', 'case_participants', 'tasks', 'task_assignments', 'task_dependencies',
    'runs', 'waits', 'attention_items', 'timers', 'work_items', 'queue_dispatches',
    'work_attempts', 'executions', 'actions', 'action_attempts', 'outbox_messages'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER projection_rebuild_write_guard
         BEFORE INSERT OR UPDATE OR DELETE ON core.%I
         FOR EACH ROW EXECUTE FUNCTION core.guard_projection_rebuild_write()',
      v_table
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_claim_maintenance(
  p_job_kind text,
  p_resource_type text,
  p_resource_id uuid,
  p_claimed_by text,
  p_token_hash bytea,
  p_lease_seconds integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_existing core.maintenance_claims%ROWTYPE;
  v_id uuid := gen_random_uuid();
  v_tenant uuid;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_job_kind IS NULL OR length(btrim(p_job_kind)) = 0 OR length(p_job_kind) > 64
     OR p_resource_type IS NULL OR length(btrim(p_resource_type)) = 0
     OR length(p_resource_type) > 64
     OR p_claimed_by IS NULL OR length(btrim(p_claimed_by)) = 0
     OR length(p_claimed_by) > 128
     OR p_resource_id IS NULL
     OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'maintenance claim');
  END IF;
  IF p_job_kind = 'projection.rebuild' THEN
    IF p_resource_type <> 'tenant' THEN
      PERFORM core.fail_closed('validation_failed', 'projection rebuild resource');
    END IF;
    v_tenant := p_resource_id;
    PERFORM pg_advisory_xact_lock(8742084, hashtext(v_tenant::text));
    IF EXISTS (
      SELECT 1
        FROM core.outbox_messages outbox
       WHERE outbox.tenant_id = v_tenant
         AND outbox.lifecycle = 'publishing'
         AND outbox.lease_expires_at > clock_timestamp()
    ) OR EXISTS (
      SELECT 1
        FROM core.action_attempts attempt
       WHERE attempt.tenant_id = v_tenant
         AND attempt.lifecycle = 'active'
    ) THEN
      PERFORM core.fail_closed('conflict', 'tenant dispatch in flight');
    END IF;
  END IF;
  SELECT * INTO v_existing
    FROM core.maintenance_claims
   WHERE job_kind = p_job_kind
     AND resource_type = p_resource_type
     AND resource_id = p_resource_id
     AND status = 'claimed'
   FOR UPDATE;
  IF v_existing.id IS NOT NULL THEN
    IF v_existing.claim_expires_at > clock_timestamp()
       AND v_existing.claimed_by = p_claimed_by
       AND v_existing.claim_token_hash = p_token_hash THEN
      RETURN jsonb_build_object(
        'claimId', v_existing.id, 'generation', v_existing.attempt_count, 'renewed', true
      );
    END IF;
    IF v_existing.claim_expires_at > clock_timestamp() THEN
      PERFORM core.fail_closed('conflict', 'maintenance claim');
    END IF;
    UPDATE core.maintenance_claims SET status = 'superseded' WHERE id = v_existing.id;
  END IF;
  INSERT INTO core.maintenance_claims (
    id, tenant_id, job_kind, resource_type, resource_id, claimed_by,
    claim_token_hash, claim_expires_at, status, attempt_count
  ) VALUES (
    v_id, v_tenant, p_job_kind, p_resource_type, p_resource_id, p_claimed_by,
    p_token_hash,
    clock_timestamp() + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 5), 3600)),
    'claimed', COALESCE(v_existing.attempt_count, 0) + 1
  );
  RETURN jsonb_build_object(
    'claimId', v_id,
    'generation', COALESCE(v_existing.attempt_count, 0) + 1,
    'renewed', false
  );
END;
$$;
ALTER FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer)
  FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer)
  TO agentdb_coordinator;

CREATE FUNCTION core.projection_live_state_v1(
  p_projection_key text,
  p_tenant_id uuid,
  p_scope_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_state jsonb;
BEGIN
  IF p_projection_key = 'case.lifecycle' THEN
    SELECT jsonb_build_object('lifecycle', lifecycle, 'version', version)
      INTO v_state
      FROM core.cases
     WHERE tenant_id = p_tenant_id AND case_id = p_scope_id;
  ELSIF p_projection_key = 'task.lifecycle' THEN
    SELECT jsonb_build_object('lifecycle', lifecycle, 'version', version)
      INTO v_state
      FROM core.tasks
     WHERE tenant_id = p_tenant_id AND task_id = p_scope_id;
  ELSIF p_projection_key = 'run.lifecycle' THEN
    SELECT jsonb_build_object(
      'lifecycle', lifecycle,
      'version', version,
      'resultArtifactId', result_artifact_id
    )
      INTO v_state
      FROM core.runs
     WHERE tenant_id = p_tenant_id AND run_id = p_scope_id;
  ELSE
    PERFORM core.fail_closed('capability_not_installed', 'projection key');
  END IF;
  IF v_state IS NULL THEN
    PERFORM core.fail_closed('not_found', 'live projection');
  END IF;
  RETURN v_state;
END;
$$;
ALTER FUNCTION core.projection_live_state_v1(text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_live_state_v1(text, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.projection_candidate_v1(
  p_projection_key text,
  p_tenant_id uuid,
  p_scope_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_scope_kind text;
  v_stream core.event_streams%ROWTYPE;
  v_event record;
  v_state jsonb;
  v_pending_waits jsonb := '{}'::jsonb;
  v_previous_hash bytea := decode(repeat('00', 32), 'hex');
  v_position bigint := 0;
  v_wait_id text;
BEGIN
  SELECT scope_kind INTO v_scope_kind
    FROM core.projection_rebuild_registry()
   WHERE projection_key = p_projection_key;
  IF v_scope_kind IS NULL THEN
    PERFORM core.fail_closed('capability_not_installed', 'projection key');
  END IF;
  SELECT * INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = p_tenant_id
     AND stream_id = p_scope_id
     AND stream_key = v_scope_kind || ':' || p_scope_id::text
   FOR UPDATE;
  IF v_stream.stream_id IS NULL OR v_stream.current_position < 1 THEN
    PERFORM core.fail_closed('capability_not_installed', 'projection history');
  END IF;
  FOR v_event IN
    SELECT entry.position, entry.stream_hash, event.*
      FROM core.event_stream_entries entry
      JOIN core.events event ON event.event_id = entry.event_id
     WHERE entry.tenant_id = p_tenant_id AND entry.stream_id = p_scope_id
     ORDER BY entry.position
  LOOP
    v_position := v_position + 1;
    IF v_event.position <> v_position
       OR v_event.stream_hash IS DISTINCT FROM core.event_stream_hash(
         v_previous_hash, v_event.record_hash, p_scope_id, v_position
       ) THEN
      PERFORM core.fail_closed('validation_failed', 'projection stream commitment');
    END IF;
    v_previous_hash := v_event.stream_hash;
    IF v_event.tenant_id IS DISTINCT FROM p_tenant_id
       OR v_event.type_version <> 1
       OR v_event.canonicalization_version <> 'agentdb-event-v1'
       OR v_event.classification_registry_version <> 1
       OR v_event.retention_registry_version <> 1
       OR v_event.append_fingerprint IS NULL
       OR NOT EXISTS (
         SELECT 1 FROM core.event_objects link
          WHERE link.tenant_id = p_tenant_id
            AND link.event_id = v_event.event_id
            AND link.object_id = p_scope_id
       ) THEN
      PERFORM core.fail_closed('capability_not_installed', 'unsupported projection history');
    END IF;
    IF NOT core.projection_reducer_accepts_event_v1(p_projection_key, v_event.type_key) THEN
      PERFORM core.fail_closed('capability_not_installed', 'unsupported projection event type');
    END IF;

    IF p_projection_key = 'case.lifecycle' THEN
      IF v_event.type_key = 'case.created' THEN
        IF v_state IS NOT NULL OR v_event.payload ->> 'caseId' <> p_scope_id::text THEN
          PERFORM core.fail_closed('validation_failed', 'case history');
        END IF;
        v_state := jsonb_build_object('lifecycle', 'open', 'version', 1);
      ELSIF v_event.type_key = 'case.transitioned' THEN
        v_state := jsonb_set(v_state, '{lifecycle}', to_jsonb(v_event.payload ->> 'lifecycle'));
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key IN ('case.completed', 'case.cancelled') THEN
        v_state := jsonb_set(
          v_state, '{lifecycle}',
          to_jsonb(CASE v_event.type_key WHEN 'case.completed' THEN 'completed' ELSE 'cancelled' END)
        );
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key = 'case.reopened' THEN
        v_state := jsonb_set(v_state, '{lifecycle}', '"open"'::jsonb);
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key = 'wait.created' THEN
        v_wait_id := v_event.payload ->> 'waitId';
        IF v_wait_id IS NULL THEN
          PERFORM core.fail_closed('validation_failed', 'wait history');
        END IF;
        v_pending_waits := v_pending_waits || jsonb_build_object(v_wait_id, true);
        IF v_state ->> 'lifecycle' = 'open' THEN
          v_state := jsonb_set(v_state, '{lifecycle}', '"waiting"'::jsonb);
          v_state := jsonb_set(
            v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
          );
        END IF;
      ELSIF v_event.type_key IN ('wait.satisfied', 'wait.expired', 'wait.cancelled') THEN
        v_wait_id := v_event.payload ->> 'waitId';
        v_pending_waits := v_pending_waits - v_wait_id;
        IF v_state ->> 'lifecycle' = 'waiting'
           AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(v_pending_waits)) THEN
          v_state := jsonb_set(v_state, '{lifecycle}', '"open"'::jsonb);
          v_state := jsonb_set(
            v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
          );
        END IF;
      END IF;
    ELSIF p_projection_key = 'task.lifecycle' THEN
      IF v_event.type_key = 'task.created' THEN
        IF v_state IS NOT NULL OR v_event.payload ->> 'taskId' <> p_scope_id::text THEN
          PERFORM core.fail_closed('validation_failed', 'task history');
        END IF;
        v_state := jsonb_build_object('lifecycle', 'ready', 'version', 1);
      ELSIF v_event.type_key = 'task.transitioned' THEN
        v_state := jsonb_set(v_state, '{lifecycle}', to_jsonb(v_event.payload ->> 'lifecycle'));
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key = 'wait.created' AND v_state ->> 'lifecycle' = 'in_progress' THEN
        v_state := jsonb_set(v_state, '{lifecycle}', '"waiting"'::jsonb);
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key = 'task.dependency.added'
            AND v_event.payload ->> 'successorId' = p_scope_id::text
            AND v_state ->> 'lifecycle' = 'ready' THEN
        PERFORM core.fail_closed('capability_not_installed', 'ambiguous dependency history');
      END IF;
    ELSE
      IF v_event.type_key IN ('query.accepted', 'intake.triage.admitted') THEN
        IF v_state IS NOT NULL OR v_event.payload ->> 'runId' <> p_scope_id::text THEN
          PERFORM core.fail_closed('validation_failed', 'run history');
        END IF;
        v_state := jsonb_build_object(
          'lifecycle', 'queued', 'version', 1, 'resultArtifactId', NULL
        );
      ELSIF v_event.type_key = 'work.claimed'
            AND v_state ->> 'lifecycle' IN ('accepted', 'queued') THEN
        v_state := jsonb_set(v_state, '{lifecycle}', '"running"'::jsonb);
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      ELSIF v_event.type_key = 'work.settled'
            AND v_event.payload ->> 'settlementKind' = 'succeeded' THEN
        v_state := jsonb_set(
          v_state, '{resultArtifactId}', to_jsonb(v_event.payload ->> 'resultArtifactId')
        );
      ELSIF v_event.type_key IN ('run.succeeded', 'run.failed', 'run.cancelled') THEN
        v_state := jsonb_set(
          v_state, '{lifecycle}', to_jsonb(split_part(v_event.type_key, '.', 2))
        );
        v_state := jsonb_set(
          v_state, '{version}', to_jsonb((v_state ->> 'version')::bigint + 1)
        );
      END IF;
    END IF;
  END LOOP;
  IF v_state IS NULL
     OR v_position <> v_stream.current_position
     OR v_previous_hash IS DISTINCT FROM v_stream.current_hash THEN
    PERFORM core.fail_closed('validation_failed', 'incomplete projection history');
  END IF;
  RETURN jsonb_build_object(
    'projectionKey', p_projection_key,
    'reducerVersion', 1,
    'tenantId', p_tenant_id,
    'scopeId', p_scope_id,
    'sourcePosition', v_position,
    'sourceStreamHash', encode(v_previous_hash, 'hex'),
    'state', v_state
  );
END;
$$;
ALTER FUNCTION core.projection_candidate_v1(text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_candidate_v1(text, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.require_projection_rebuild_claim(
  p_tenant_id uuid,
  p_claim_id uuid,
  p_token_hash bytea,
  p_generation integer
)
RETURNS core.maintenance_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claim core.maintenance_claims%ROWTYPE;
BEGIN
  SELECT * INTO v_claim FROM core.maintenance_claims WHERE id = p_claim_id FOR UPDATE;
  IF v_claim.id IS NULL
     OR v_claim.tenant_id IS DISTINCT FROM p_tenant_id
     OR v_claim.job_kind <> 'projection.rebuild'
     OR v_claim.resource_type <> 'tenant'
     OR v_claim.resource_id IS DISTINCT FROM p_tenant_id
     OR v_claim.status <> 'claimed'
     OR v_claim.claim_expires_at <= clock_timestamp()
     OR v_claim.claim_token_hash IS DISTINCT FROM p_token_hash
     OR v_claim.attempt_count IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'projection rebuild claim');
  END IF;
  RETURN v_claim;
END;
$$;
ALTER FUNCTION core.require_projection_rebuild_claim(uuid, uuid, bytea, integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_projection_rebuild_claim(uuid, uuid, bytea, integer)
  FROM PUBLIC;

CREATE FUNCTION core.append_projection_rebuild_event(
  p_tenant_id uuid,
  p_scope_id uuid,
  p_claim_id uuid,
  p_type_key text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  PERFORM core.append_event_attributed(
    p_tenant_id, gen_random_uuid(), p_type_key, 1, p_payload,
    jsonb_build_array(jsonb_build_object('objectId', p_scope_id, 'roleName', 'subject')),
    jsonb_build_array(jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit')),
    'internal', 1, 1, 1, NULL, NULL,
    'projection-rebuild:' || p_claim_id::text || ':' || split_part(p_type_key, '.', 3),
    NULL, NULL
  );
END;
$$;
ALTER FUNCTION core.append_projection_rebuild_event(uuid, uuid, uuid, text, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_projection_rebuild_event(uuid, uuid, uuid, text, jsonb)
  FROM PUBLIC;

CREATE FUNCTION core.cmd_rebuild_projection(
  p_projection_key text,
  p_tenant_id uuid,
  p_scope_id uuid,
  p_claim_id uuid,
  p_token_hash bytea,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_candidate jsonb;
  v_candidate_state jsonb;
  v_live_state jsonb;
  v_candidate_commitment bytea;
  v_live_commitment bytea;
  v_after_commitment bytea;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_projection_key IS NULL OR p_tenant_id IS NULL OR p_scope_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'projection rebuild input');
  END IF;
  PERFORM pg_advisory_xact_lock(8742084, hashtext(p_tenant_id::text));
  PERFORM core.require_projection_rebuild_claim(
    p_tenant_id, p_claim_id, p_token_hash, p_generation
  );
  PERFORM set_config('agentdb.projection_rebuild_tenant', p_tenant_id::text, true);

  IF p_projection_key = 'case.lifecycle' THEN
    PERFORM 1 FROM core.cases
     WHERE tenant_id = p_tenant_id AND case_id = p_scope_id FOR UPDATE;
  ELSIF p_projection_key = 'task.lifecycle' THEN
    PERFORM 1 FROM core.tasks
     WHERE tenant_id = p_tenant_id AND task_id = p_scope_id FOR UPDATE;
  ELSIF p_projection_key = 'run.lifecycle' THEN
    PERFORM 1 FROM core.runs
     WHERE tenant_id = p_tenant_id AND run_id = p_scope_id FOR UPDATE;
  ELSE
    PERFORM core.fail_closed('capability_not_installed', 'projection key');
  END IF;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'projection scope');
  END IF;

  PERFORM core.append_projection_rebuild_event(
    p_tenant_id, p_scope_id, p_claim_id, 'projection.rebuild.started',
    jsonb_build_object(
      'projectionKey', p_projection_key, 'scopeId', p_scope_id,
      'reducerVersion', 1, 'claimId', p_claim_id, 'generation', p_generation
    )
  );
  v_candidate := core.projection_candidate_v1(p_projection_key, p_tenant_id, p_scope_id);
  v_candidate_state := v_candidate -> 'state';
  v_live_state := core.projection_live_state_v1(p_projection_key, p_tenant_id, p_scope_id);
  v_candidate_commitment := core.projection_commitment_v1(v_candidate_state);
  v_live_commitment := core.projection_commitment_v1(v_live_state);

  PERFORM core.maybe_failpoint('before_projection_shadow_swap');
  IF p_projection_key = 'case.lifecycle' THEN
    UPDATE core.cases
       SET lifecycle = v_candidate_state ->> 'lifecycle',
           version = (v_candidate_state ->> 'version')::bigint,
           updated_at = CASE
             WHEN lifecycle IS DISTINCT FROM v_candidate_state ->> 'lifecycle'
               OR version IS DISTINCT FROM (v_candidate_state ->> 'version')::bigint
             THEN core.now() ELSE updated_at END
     WHERE tenant_id = p_tenant_id AND case_id = p_scope_id;
  ELSIF p_projection_key = 'task.lifecycle' THEN
    UPDATE core.tasks
       SET lifecycle = v_candidate_state ->> 'lifecycle',
           version = (v_candidate_state ->> 'version')::bigint,
           updated_at = CASE
             WHEN lifecycle IS DISTINCT FROM v_candidate_state ->> 'lifecycle'
               OR version IS DISTINCT FROM (v_candidate_state ->> 'version')::bigint
             THEN core.now() ELSE updated_at END
     WHERE tenant_id = p_tenant_id AND task_id = p_scope_id;
  ELSE
    UPDATE core.runs
       SET lifecycle = v_candidate_state ->> 'lifecycle',
           version = (v_candidate_state ->> 'version')::bigint,
           result_artifact_id = (v_candidate_state ->> 'resultArtifactId')::uuid,
           updated_at = CASE
             WHEN lifecycle IS DISTINCT FROM v_candidate_state ->> 'lifecycle'
               OR version IS DISTINCT FROM (v_candidate_state ->> 'version')::bigint
               OR result_artifact_id IS DISTINCT FROM
                    (v_candidate_state ->> 'resultArtifactId')::uuid
             THEN core.now() ELSE updated_at END
     WHERE tenant_id = p_tenant_id AND run_id = p_scope_id;
  END IF;
  PERFORM core.maybe_failpoint('after_projection_shadow_swap');

  v_after_commitment := core.projection_commitment_v1(
    core.projection_live_state_v1(p_projection_key, p_tenant_id, p_scope_id)
  );
  IF v_after_commitment IS DISTINCT FROM v_candidate_commitment THEN
    PERFORM core.fail_closed('validation_failed', 'projection commitment mismatch');
  END IF;
  PERFORM core.append_projection_rebuild_event(
    p_tenant_id, p_scope_id, p_claim_id, 'projection.rebuild.completed',
    jsonb_build_object(
      'projectionKey', p_projection_key,
      'scopeId', p_scope_id,
      'reducerVersion', 1,
      'claimId', p_claim_id,
      'generation', p_generation,
      'sourcePosition', (v_candidate ->> 'sourcePosition')::bigint,
      'sourceStreamHash', v_candidate ->> 'sourceStreamHash',
      'projectionCommitment', encode(v_candidate_commitment, 'hex'),
      'matchedBeforeSwap', v_live_commitment = v_candidate_commitment
    )
  );
  RETURN jsonb_build_object(
    'projectionKey', p_projection_key,
    'scopeId', p_scope_id,
    'reducerVersion', 1,
    'sourcePosition', (v_candidate ->> 'sourcePosition')::bigint,
    'sourceStreamHash', v_candidate ->> 'sourceStreamHash',
    'projectionCommitment', encode(v_candidate_commitment, 'hex'),
    'matchedBeforeSwap', v_live_commitment = v_candidate_commitment,
    'replaced', v_live_commitment <> v_candidate_commitment
  );
END;
$$;
ALTER FUNCTION core.cmd_rebuild_projection(text, uuid, uuid, uuid, bytea, integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_rebuild_projection(text, uuid, uuid, uuid, bytea, integer)
  FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_rebuild_projection(text, uuid, uuid, uuid, bytea, integer)
  TO agentdb_coordinator;

CREATE FUNCTION core.cmd_record_projection_rebuild_failure(
  p_projection_key text,
  p_tenant_id uuid,
  p_scope_id uuid,
  p_claim_id uuid,
  p_token_hash bytea,
  p_generation integer,
  p_error_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_tenant_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'projection rebuild input');
  END IF;
  PERFORM pg_advisory_xact_lock(8742084, hashtext(p_tenant_id::text));
  PERFORM core.require_projection_rebuild_claim(
    p_tenant_id, p_claim_id, p_token_hash, p_generation
  );
  PERFORM set_config('agentdb.projection_rebuild_tenant', p_tenant_id::text, true);
  PERFORM core.append_projection_rebuild_event(
    p_tenant_id, p_scope_id, p_claim_id, 'projection.rebuild.failed',
    jsonb_build_object(
      'projectionKey', p_projection_key, 'scopeId', p_scope_id,
      'reducerVersion', 1, 'claimId', p_claim_id, 'generation', p_generation,
      'errorCode', CASE
        WHEN btrim(COALESCE(p_error_code, '')) = ANY (ARRAY[
          'capability_not_installed', 'validation_failed', 'conflict', 'not_found',
          'forbidden', 'unavailable', 'failpoint'
        ]) THEN btrim(p_error_code)
        ELSE 'validation_failed'
      END
    )
  );
  RETURN jsonb_build_object('claimId', p_claim_id, 'recorded', true);
END;
$$;
ALTER FUNCTION core.cmd_record_projection_rebuild_failure(
  text, uuid, uuid, uuid, bytea, integer, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_projection_rebuild_failure(
  text, uuid, uuid, uuid, bytea, integer, text
) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_record_projection_rebuild_failure(
  text, uuid, uuid, uuid, bytea, integer, text
) TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000084__projection_rebuild',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;

UPDATE core.component_versions
   SET version = '000084__projection_rebuild', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '88b0ce2e2f97215fd6bf62a1767737bdcce3067097cf66db20c192cfe2342ae5',
       recorded_at = now()
 WHERE component = 'openapi';
