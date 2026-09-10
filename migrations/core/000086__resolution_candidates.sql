-- WS2-T05: immutable case resolution candidates and decisions.

CREATE TABLE core.case_resolution_candidates (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  candidate_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  sequence_no bigint NOT NULL,
  candidate_case_id uuid,
  disposition text NOT NULL,
  resolver_version text NOT NULL,
  confidence double precision,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  requires_attention boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, candidate_id),
  CONSTRAINT case_resolution_candidates_sequence_check CHECK (sequence_no >= 1),
  CONSTRAINT case_resolution_candidates_disposition_check
    CHECK (disposition IN ('attach', 'create', 'reject', 'unresolved')),
  CONSTRAINT case_resolution_candidates_resolver_check
    CHECK (char_length(btrim(resolver_version)) BETWEEN 1 AND 128),
  CONSTRAINT case_resolution_candidates_confidence_check
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  CONSTRAINT case_resolution_candidates_evidence_check
    CHECK (
      jsonb_typeof(evidence_refs) = 'array'
      AND jsonb_array_length(evidence_refs) <= 32
    ),
  FOREIGN KEY (tenant_id, intake_id)
    REFERENCES core.case_intakes (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, candidate_case_id)
    REFERENCES core.cases (tenant_id, case_id)
);
CREATE UNIQUE INDEX case_resolution_candidates_sequence_uidx
  ON core.case_resolution_candidates (tenant_id, intake_id, sequence_no);
CREATE INDEX case_resolution_candidates_intake_idx
  ON core.case_resolution_candidates (tenant_id, intake_id, created_at);

CREATE TABLE core.case_resolution_decisions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  decision_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  disposition text NOT NULL,
  resolved_case_id uuid,
  created_by uuid NOT NULL REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, decision_id),
  CONSTRAINT case_resolution_decisions_disposition_check
    CHECK (disposition IN ('attach', 'create', 'reject', 'unresolved')),
  CONSTRAINT case_resolution_decisions_case_check CHECK (
    (disposition IN ('attach', 'create') AND resolved_case_id IS NOT NULL)
    OR
    (disposition IN ('reject', 'unresolved') AND resolved_case_id IS NULL)
  ),
  FOREIGN KEY (tenant_id, intake_id)
    REFERENCES core.case_intakes (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, candidate_id)
    REFERENCES core.case_resolution_candidates (tenant_id, candidate_id),
  FOREIGN KEY (tenant_id, resolved_case_id)
    REFERENCES core.cases (tenant_id, case_id)
);
CREATE INDEX case_resolution_decisions_intake_idx
  ON core.case_resolution_decisions (tenant_id, intake_id, created_at);

ALTER TABLE core.case_resolution_candidates OWNER TO agentdb_owner;
ALTER TABLE core.case_resolution_decisions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.case_resolution_candidates FROM PUBLIC;
REVOKE ALL ON TABLE core.case_resolution_decisions FROM PUBLIC;
GRANT SELECT ON TABLE core.case_resolution_candidates TO agentdb_api, agentdb_coordinator;
GRANT SELECT ON TABLE core.case_resolution_decisions TO agentdb_api, agentdb_coordinator;

SELECT core.apply_forced_rls('core.case_resolution_candidates');
SELECT core.apply_forced_rls('core.case_resolution_decisions');
CREATE POLICY case_resolution_candidates_isolation ON core.case_resolution_candidates
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY case_resolution_decisions_isolation ON core.case_resolution_decisions
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE TRIGGER case_resolution_candidates_immutable
  BEFORE UPDATE OR DELETE ON core.case_resolution_candidates
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER case_resolution_decisions_immutable
  BEFORE UPDATE OR DELETE ON core.case_resolution_decisions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

ALTER TABLE core.case_intakes
  ADD COLUMN resolved_case_id uuid,
  ADD COLUMN current_decision_id uuid,
  ADD CONSTRAINT case_intakes_resolved_case_fk
    FOREIGN KEY (tenant_id, resolved_case_id)
      REFERENCES core.cases (tenant_id, case_id),
  ADD CONSTRAINT case_intakes_current_decision_fk
    FOREIGN KEY (tenant_id, current_decision_id)
      REFERENCES core.case_resolution_decisions (tenant_id, decision_id),
  ADD CONSTRAINT case_intakes_resolution_binding_check CHECK (
    (lifecycle IN ('attached', 'created_case', 'reattached')
      AND resolved_case_id IS NOT NULL AND current_decision_id IS NOT NULL)
    OR
    (lifecycle NOT IN ('attached', 'created_case', 'reattached')
      AND resolved_case_id IS NULL)
  );
CREATE INDEX case_intakes_resolved_case_idx
  ON core.case_intakes (tenant_id, resolved_case_id)
  WHERE resolved_case_id IS NOT NULL;

INSERT INTO core.event_types (type_key, display_name)
VALUES ('intake.resolution.proposed', 'Case intake resolution proposed')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'intake.resolution.proposed',
  1,
  '{"version":1,"typeKey":"intake.resolution.proposed"}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.case_resolution_candidate_json(
  p_row core.case_resolution_candidates
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'candidateId', p_row.candidate_id,
    'intakeId', p_row.intake_id,
    'sequence', p_row.sequence_no,
    'candidateCaseId', p_row.candidate_case_id,
    'disposition', p_row.disposition,
    'resolverVersion', p_row.resolver_version,
    'confidence', p_row.confidence,
    'evidenceRefs', p_row.evidence_refs,
    'requiresAttention', p_row.requires_attention,
    'createdAt', p_row.created_at
  ));
$$;
ALTER FUNCTION core.case_resolution_candidate_json(core.case_resolution_candidates)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.case_resolution_candidate_json(core.case_resolution_candidates)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION core.case_resolution_candidate_json(core.case_resolution_candidates)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_record_case_resolution_candidate(
  p_candidate_id uuid,
  p_intake_id uuid,
  p_expected_version bigint,
  p_candidate_case_id uuid,
  p_disposition text,
  p_resolver_version text,
  p_confidence double precision,
  p_evidence_refs jsonb,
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
  v_sequence bigint;
  v_requires_attention boolean;
  v_result jsonb;
  v_audit uuid;
  v_links jsonb;
  v_streams jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'intakes.propose_resolution', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_intake := core.lock_case_intake(p_intake_id);
  IF v_intake.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF v_intake.lifecycle NOT IN ('accepted', 'normalizing', 'resolving')
     OR v_intake.quarantine_status = 'quarantined' THEN
    PERFORM core.fail_closed('invalid_transition', v_intake.lifecycle);
  END IF;
  IF p_disposition NOT IN ('attach', 'create', 'reject', 'unresolved')
     OR p_resolver_version IS NULL
     OR char_length(btrim(p_resolver_version)) NOT BETWEEN 1 AND 128
     OR p_evidence_refs IS NULL
     OR (
       CASE WHEN jsonb_typeof(p_evidence_refs) = 'array' THEN
         jsonb_array_length(p_evidence_refs) > 32
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(p_evidence_refs) evidence(value)
            WHERE jsonb_typeof(evidence.value) <> 'string'
               OR char_length(evidence.value #>> '{}') NOT BETWEEN 1 AND 256
         )
       ELSE true END
     )
     OR (p_confidence IS NOT NULL AND (p_confidence < 0 OR p_confidence > 1)) THEN
    PERFORM core.fail_closed('validation_failed', 'resolution candidate');
  END IF;
  IF (p_disposition = 'attach') IS DISTINCT FROM (p_candidate_case_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'candidate case');
  END IF;
  IF p_candidate_case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(p_candidate_case_id);
  END IF;

  SELECT COALESCE(max(sequence_no), 0) + 1 INTO v_sequence
    FROM core.case_resolution_candidates
   WHERE tenant_id = v_tenant AND intake_id = p_intake_id;
  v_requires_attention := COALESCE(p_confidence < 0.5, false)
    OR (
      EXISTS (
        SELECT 1 FROM core.case_resolution_candidates
         WHERE tenant_id = v_tenant
           AND intake_id = p_intake_id
           AND (disposition, candidate_case_id)
                 IS DISTINCT FROM (p_disposition, p_candidate_case_id)
      )
    );
  INSERT INTO core.case_resolution_candidates (
    tenant_id, candidate_id, intake_id, sequence_no, candidate_case_id,
    disposition, resolver_version, confidence, evidence_refs,
    requires_attention, created_by
  ) VALUES (
    v_tenant, p_candidate_id, p_intake_id, v_sequence, p_candidate_case_id,
    p_disposition, btrim(p_resolver_version), p_confidence, p_evidence_refs,
    v_requires_attention, v_actor
  )
  RETURNING * INTO v_candidate;
  IF v_intake.lifecycle <> 'resolving' THEN
    UPDATE core.case_intakes
       SET lifecycle = 'resolving',
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_tenant AND intake_id = p_intake_id;
  END IF;

  v_audit := core.tenant_audit_stream_id(v_tenant);
  v_links := jsonb_build_array(
    jsonb_build_object('objectId', p_intake_id, 'roleName', 'subject')
  );
  v_streams := jsonb_build_array(
    jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
    jsonb_build_object(
      'streamId', p_intake_id, 'streamKey', 'intake:' || p_intake_id::text
    )
  );
  PERFORM core.append_event_attributed(
    v_tenant,
    gen_random_uuid(),
    'intake.resolution.proposed',
    1,
    jsonb_strip_nulls(jsonb_build_object(
      'intakeId', p_intake_id,
      'candidateId', p_candidate_id,
      'candidateCaseId', p_candidate_case_id,
      'disposition', p_disposition,
      'resolverVersion', btrim(p_resolver_version),
      'confidence', p_confidence,
      'requiresAttention', v_requires_attention
    )),
    v_links,
    v_streams,
    v_intake.artifact_classification,
    1, 1, 1,
    NULL,
    p_idempotency_key || ':event',
    'resolution-candidate:' || p_candidate_id::text,
    NULL,
    NULL
  );
  v_result := core.case_resolution_candidate_json(v_candidate);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'intakes.propose_resolution', p_idempotency_key,
    201, v_result, 'case_resolution_candidate', p_candidate_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_record_case_resolution_candidate(
  uuid, uuid, bigint, uuid, text, text, double precision, jsonb, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_case_resolution_candidate(
  uuid, uuid, bigint, uuid, text, text, double precision, jsonb, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_case_resolution_candidate(
  uuid, uuid, bigint, uuid, text, text, double precision, jsonb, text, bytea
) TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000086__resolution_candidates',
       recorded_at = now()
 WHERE component = 'schema';
