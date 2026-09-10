-- WS4-T02: durable normalized signals with deterministic dedupe and supersession.

INSERT INTO core.signal_types (type_key, display_name)
VALUES ('work.exhausted', 'Work retry budget exhausted')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.signal_type_versions (type_key, type_version, contract)
VALUES (
  'work.exhausted',
  1,
  '{
    "contractVersion":"agentdb.signal-type.v1",
    "defaultSeverity":"high",
    "defaultRecoverability":"requires_operator",
    "normalizerKey":"agentdb.work.exhaustion",
    "normalizerVersion":1
  }'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

INSERT INTO core.event_types (type_key, display_name)
VALUES ('signal.ingested', 'Normalized signal ingested')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'signal.ingested',
  1,
  '{"version":1,"typeKey":"signal.ingested","contractVersion":"agentdb.signal-instance.v1"}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE TABLE core.signals (
  tenant_id uuid NOT NULL,
  signal_id uuid NOT NULL,
  source_identity text NOT NULL,
  signal_type_key text NOT NULL,
  type_version integer NOT NULL,
  severity text NOT NULL,
  recoverability text NOT NULL,
  related_objects jsonb NOT NULL,
  scope_refs jsonb NOT NULL,
  source_evidence jsonb NOT NULL,
  normalized_code text NOT NULL,
  details jsonb NOT NULL,
  provenance jsonb NOT NULL,
  output_hash bytea NOT NULL,
  classification text NOT NULL,
  retention jsonb NOT NULL,
  status text NOT NULL DEFAULT 'active',
  resolution_event_id uuid,
  superseded_signal_id uuid,
  superseded_by_signal_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, signal_id),
  CONSTRAINT signals_source_identity_check
    CHECK (
      char_length(source_identity) BETWEEN 1 AND 256
      AND source_identity = btrim(source_identity)
    ),
  CONSTRAINT signals_type_version_check CHECK (type_version >= 1),
  CONSTRAINT signals_severity_check
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT signals_recoverability_check
    CHECK (recoverability IN (
      'automatic_retry', 'agent_replan', 'requires_user_input',
      'requires_operator', 'nonrecoverable'
    )),
  CONSTRAINT signals_related_objects_check
    CHECK (
      jsonb_typeof(related_objects) = 'array'
      AND jsonb_array_length(related_objects) BETWEEN 1 AND 32
    ),
  CONSTRAINT signals_scope_refs_check CHECK (jsonb_typeof(scope_refs) = 'object'),
  CONSTRAINT signals_source_evidence_check CHECK (jsonb_typeof(source_evidence) = 'object'),
  CONSTRAINT signals_normalized_code_check
    CHECK (
      char_length(normalized_code) BETWEEN 1 AND 128
      AND normalized_code ~ '^[A-Z][A-Z0-9_]{0,127}$'
    ),
  CONSTRAINT signals_details_check CHECK (jsonb_typeof(details) = 'object'),
  CONSTRAINT signals_provenance_check CHECK (jsonb_typeof(provenance) = 'object'),
  CONSTRAINT signals_output_hash_check CHECK (octet_length(output_hash) = 32),
  CONSTRAINT signals_classification_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT signals_retention_check CHECK (jsonb_typeof(retention) = 'object'),
  CONSTRAINT signals_status_check CHECK (status IN ('active', 'resolved', 'superseded')),
  CONSTRAINT signals_resolution_check CHECK (
    (status = 'resolved' AND resolution_event_id IS NOT NULL)
    OR (status <> 'resolved' AND resolution_event_id IS NULL)
  ),
  CONSTRAINT signals_superseded_check CHECK (
    (status = 'superseded' AND superseded_by_signal_id IS NOT NULL)
    OR (status <> 'superseded' AND superseded_by_signal_id IS NULL)
  ),
  FOREIGN KEY (signal_type_key, type_version)
    REFERENCES core.signal_type_versions (type_key, type_version),
  FOREIGN KEY (tenant_id, superseded_signal_id)
    REFERENCES core.signals (tenant_id, signal_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id, superseded_by_signal_id)
    REFERENCES core.signals (tenant_id, signal_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX signals_source_output_uidx
  ON core.signals (tenant_id, source_identity, output_hash);
CREATE UNIQUE INDEX signals_active_source_uidx
  ON core.signals (tenant_id, source_identity)
  WHERE status = 'active';
CREATE INDEX signals_tenant_status_idx
  ON core.signals (tenant_id, status, recorded_at DESC);
ALTER TABLE core.signals OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signals FROM PUBLIC;
GRANT SELECT ON TABLE core.signals TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.signals');
CREATE POLICY signals_isolation ON core.signals
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE FUNCTION core.signal_json(p_signal core.signals)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'contractVersion', 'agentdb.signal-instance.v1',
    'signalId', p_signal.signal_id,
    'tenantId', p_signal.tenant_id,
    'sourceIdentity', p_signal.source_identity,
    'signalTypeKey', p_signal.signal_type_key,
    'typeVersion', p_signal.type_version,
    'severity', p_signal.severity,
    'recoverability', p_signal.recoverability,
    'relatedObjects', p_signal.related_objects,
    'scopeRefs', p_signal.scope_refs,
    'sourceEvidence', p_signal.source_evidence,
    'normalizedCode', p_signal.normalized_code,
    'details', p_signal.details,
    'provenance', p_signal.provenance,
    'classification', p_signal.classification,
    'retention', p_signal.retention,
    'status', p_signal.status,
    'resolutionEventId', p_signal.resolution_event_id,
    'supersededSignalId', p_signal.superseded_signal_id,
    'supersededBySignalId', p_signal.superseded_by_signal_id,
    'occurredAt', core.rfc3339_millis(p_signal.occurred_at),
    'recordedAt', core.rfc3339_millis(p_signal.recorded_at)
  ));
$$;
ALTER FUNCTION core.signal_json(core.signals) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.signal_json(core.signals)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.record_normalized_signal(
  p_tenant_id uuid,
  p_signal_id uuid,
  p_source_identity text,
  p_signal_type_key text,
  p_type_version integer,
  p_severity text,
  p_recoverability text,
  p_related_objects jsonb,
  p_scope_refs jsonb,
  p_source_evidence jsonb,
  p_normalized_code text,
  p_details jsonb,
  p_provenance jsonb,
  p_classification text,
  p_retention jsonb,
  p_occurred_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_output_hash bytea;
  v_prior core.signals%ROWTYPE;
  v_existing core.signals%ROWTYPE;
  v_created core.signals%ROWTYPE;
  v_case_id uuid;
  v_task_id uuid;
  v_source_event_id uuid;
  v_event_source_identity text;
BEGIN
  IF p_tenant_id IS NULL OR p_signal_id IS NULL
     OR p_source_identity IS NULL OR btrim(p_source_identity) = ''
     OR char_length(p_source_identity) > 256
     OR p_source_identity <> btrim(p_source_identity)
     OR p_signal_type_key IS NULL
     OR p_type_version IS NULL OR p_type_version < 1
     OR p_severity NOT IN ('low', 'medium', 'high', 'critical')
     OR p_recoverability NOT IN (
       'automatic_retry', 'agent_replan', 'requires_user_input',
       'requires_operator', 'nonrecoverable'
     )
     OR p_normalized_code IS NULL
     OR p_normalized_code !~ '^[A-Z][A-Z0-9_]{0,127}$'
     OR p_classification NOT IN ('public', 'internal', 'confidential', 'restricted')
     OR p_occurred_at IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'normalized signal');
  END IF;
  IF jsonb_typeof(p_related_objects) <> 'array'
     OR jsonb_array_length(p_related_objects) < 1
     OR jsonb_array_length(p_related_objects) > 32
     OR jsonb_typeof(p_scope_refs) <> 'object'
     OR jsonb_typeof(p_source_evidence) <> 'object'
     OR jsonb_typeof(p_details) <> 'object'
     OR jsonb_typeof(p_provenance) <> 'object'
     OR jsonb_typeof(p_retention) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'normalized signal shape');
  END IF;
  IF octet_length(convert_to(core.rfc8785_jsonb(p_details), 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'signal details size');
  END IF;
  IF COALESCE(p_provenance ->> 'outputHash', '') !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('validation_failed', 'signal output hash');
  END IF;
  v_output_hash := decode(p_provenance ->> 'outputHash', 'hex');
  SELECT * INTO v_existing
    FROM core.signals
   WHERE tenant_id = p_tenant_id
     AND source_identity = p_source_identity
     AND output_hash = v_output_hash;
  IF v_existing.signal_id IS NOT NULL THEN
    RETURN core.signal_json(v_existing) || jsonb_build_object('deduplicated', true);
  END IF;
  SELECT * INTO v_prior
    FROM core.signals
   WHERE tenant_id = p_tenant_id
     AND source_identity = p_source_identity
     AND status = 'active'
   FOR UPDATE;
  IF v_prior.signal_id IS NOT NULL THEN
    UPDATE core.signals
       SET status = 'superseded',
           superseded_by_signal_id = p_signal_id
     WHERE tenant_id = p_tenant_id
       AND signal_id = v_prior.signal_id;
  END IF;
  INSERT INTO core.signals (
    tenant_id, signal_id, source_identity, signal_type_key, type_version,
    severity, recoverability, related_objects, scope_refs, source_evidence,
    normalized_code, details, provenance, output_hash, classification, retention,
    status, superseded_signal_id, occurred_at
  ) VALUES (
    p_tenant_id, p_signal_id, p_source_identity, p_signal_type_key, p_type_version,
    p_severity, p_recoverability, p_related_objects, p_scope_refs, p_source_evidence,
    p_normalized_code, p_details, p_provenance, v_output_hash, p_classification,
    p_retention, 'active', v_prior.signal_id, p_occurred_at
  )
  RETURNING * INTO v_created;
  BEGIN
    v_case_id := NULLIF(p_scope_refs ->> 'caseId', '')::uuid;
    v_task_id := NULLIF(p_scope_refs ->> 'taskId', '')::uuid;
    v_source_event_id := NULLIF(p_source_evidence ->> 'eventId', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    PERFORM core.fail_closed('validation_failed', 'signal scope');
  END;
  v_event_source_identity :=
    'signal:normalized:'
    || encode(sha256(convert_to(
      p_source_identity || ':' || encode(v_output_hash, 'hex'),
      'UTF8'
    )), 'hex');
  IF v_task_id IS NOT NULL AND v_case_id IS NOT NULL THEN
    PERFORM core.append_task_attributed_event(
      p_tenant_id, gen_random_uuid(), 'signal.ingested',
      jsonb_build_object(
        'signalId', p_signal_id,
        'signalTypeKey', p_signal_type_key,
        'recoverability', p_recoverability,
        'sourceIdentity', p_source_identity
      ),
      v_task_id, v_case_id, NULL, v_event_source_identity, v_source_event_id
    );
  ELSIF v_case_id IS NOT NULL THEN
    PERFORM core.append_case_attributed_event(
      p_tenant_id, gen_random_uuid(), 'signal.ingested',
      jsonb_build_object(
        'signalId', p_signal_id,
        'signalTypeKey', p_signal_type_key,
        'recoverability', p_recoverability,
        'sourceIdentity', p_source_identity
      ),
      v_case_id, NULL, v_event_source_identity, v_source_event_id
    );
  END IF;
  RETURN core.signal_json(v_created) || jsonb_build_object('deduplicated', false);
END;
$$;
ALTER FUNCTION core.record_normalized_signal(
  uuid, uuid, text, text, integer, text, text, jsonb, jsonb, jsonb,
  text, jsonb, jsonb, text, jsonb, timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_normalized_signal(
  uuid, uuid, text, text, integer, text, text, jsonb, jsonb, jsonb,
  text, jsonb, jsonb, text, jsonb, timestamptz
) FROM PUBLIC, agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000106__signal_ingestion',
       recorded_at = now()
 WHERE component = 'schema';
