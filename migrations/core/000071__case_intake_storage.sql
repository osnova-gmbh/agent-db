-- Durable typed case intake storage separate from inbox transport receipt.

CREATE UNIQUE INDEX IF NOT EXISTS inbox_messages_tenant_inbox_uidx
  ON core.inbox_messages (tenant_id, inbox_id);

CREATE UNIQUE INDEX IF NOT EXISTS artifacts_exact_commitment_uidx
  ON core.artifacts (
    tenant_id,
    artifact_id,
    sha256,
    byte_length,
    media_type,
    classification
  );

CREATE TABLE core.case_intakes (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  intake_id uuid NOT NULL,
  inbox_id uuid,
  source text NOT NULL,
  external_event_id text NOT NULL,
  artifact_id uuid NOT NULL,
  artifact_sha256 bytea NOT NULL,
  artifact_byte_length bigint NOT NULL,
  artifact_media_type text NOT NULL,
  artifact_classification text NOT NULL,
  source_type text NOT NULL,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  fingerprint bytea,
  lifecycle text NOT NULL DEFAULT 'accepted',
  quarantine_status text NOT NULL DEFAULT 'none',
  quarantined_at timestamptz,
  quarantine_reason_code text,
  version bigint NOT NULL DEFAULT 1,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, intake_id),
  CONSTRAINT case_intakes_source_check CHECK (char_length(source) BETWEEN 1 AND 128),
  CONSTRAINT case_intakes_external_event_check
    CHECK (char_length(external_event_id) BETWEEN 1 AND 256),
  CONSTRAINT case_intakes_source_type_check
    CHECK (source_type ~ '^[a-z][a-z0-9._]{1,63}$'),
  CONSTRAINT case_intakes_metadata_check CHECK (jsonb_typeof(source_metadata) = 'object'),
  CONSTRAINT case_intakes_fingerprint_check
    CHECK (fingerprint IS NULL OR octet_length(fingerprint) = 32),
  CONSTRAINT case_intakes_artifact_sha256_check CHECK (octet_length(artifact_sha256) = 32),
  CONSTRAINT case_intakes_artifact_length_check CHECK (artifact_byte_length >= 0),
  CONSTRAINT case_intakes_artifact_media_check
    CHECK (char_length(artifact_media_type) BETWEEN 1 AND 128),
  CONSTRAINT case_intakes_artifact_class_check
    CHECK (artifact_classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT case_intakes_lifecycle_check CHECK (lifecycle IN (
    'accepted', 'normalizing', 'resolving', 'attached', 'created_case',
    'unresolved', 'rejected', 'reattached'
  )),
  CONSTRAINT case_intakes_quarantine_status_check
    CHECK (quarantine_status IN ('none', 'quarantined', 'released')),
  CONSTRAINT case_intakes_quarantine_reason_check
    CHECK (
      quarantine_reason_code IS NULL
      OR (
        quarantine_reason_code = btrim(quarantine_reason_code)
        AND char_length(quarantine_reason_code) BETWEEN 1 AND 128
      )
    ),
  CONSTRAINT case_intakes_quarantine_consistency_check CHECK (
    (
      quarantine_status = 'none'
      AND quarantined_at IS NULL
      AND quarantine_reason_code IS NULL
    )
    OR (
      quarantine_status IN ('quarantined', 'released')
      AND quarantined_at IS NOT NULL
      AND quarantine_reason_code IS NOT NULL
      AND char_length(btrim(quarantine_reason_code)) >= 1
    )
  ),
  CONSTRAINT case_intakes_version_check CHECK (version >= 1),
  CONSTRAINT case_intakes_updated_at_check CHECK (updated_at >= received_at),
  FOREIGN KEY (
    tenant_id,
    artifact_id,
    artifact_sha256,
    artifact_byte_length,
    artifact_media_type,
    artifact_classification
  ) REFERENCES core.artifacts (
    tenant_id,
    artifact_id,
    sha256,
    byte_length,
    media_type,
    classification
  ),
  FOREIGN KEY (tenant_id, inbox_id)
    REFERENCES core.inbox_messages (tenant_id, inbox_id)
);

CREATE UNIQUE INDEX case_intakes_dedup_uidx
  ON core.case_intakes (tenant_id, source, external_event_id);
CREATE UNIQUE INDEX case_intakes_inbox_receipt_uidx
  ON core.case_intakes (tenant_id, inbox_id)
  WHERE inbox_id IS NOT NULL;
CREATE INDEX case_intakes_tenant_id_idx ON core.case_intakes (tenant_id);
CREATE INDEX case_intakes_lifecycle_idx
  ON core.case_intakes (tenant_id, lifecycle, received_at DESC);
CREATE INDEX case_intakes_fingerprint_idx
  ON core.case_intakes (tenant_id, fingerprint)
  WHERE fingerprint IS NOT NULL;
CREATE INDEX case_intakes_quarantine_idx
  ON core.case_intakes (tenant_id, quarantine_status, received_at DESC)
  WHERE quarantine_status = 'quarantined';

CREATE FUNCTION core.reject_case_intake_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.intake_id IS DISTINCT FROM OLD.intake_id
     OR NEW.inbox_id IS DISTINCT FROM OLD.inbox_id
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.external_event_id IS DISTINCT FROM OLD.external_event_id
     OR NEW.artifact_id IS DISTINCT FROM OLD.artifact_id
     OR NEW.artifact_sha256 IS DISTINCT FROM OLD.artifact_sha256
     OR NEW.artifact_byte_length IS DISTINCT FROM OLD.artifact_byte_length
     OR NEW.artifact_media_type IS DISTINCT FROM OLD.artifact_media_type
     OR NEW.artifact_classification IS DISTINCT FROM OLD.artifact_classification
     OR NEW.source_type IS DISTINCT FROM OLD.source_type
     OR NEW.source_metadata IS DISTINCT FROM OLD.source_metadata
     OR (
       OLD.fingerprint IS NOT NULL
       AND NEW.fingerprint IS DISTINCT FROM OLD.fingerprint
     )
  THEN
    PERFORM core.fail_closed('invalid_transition', 'case_intake_receipt');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.reject_case_intake_receipt_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_case_intake_receipt_mutation() FROM PUBLIC;

CREATE TRIGGER case_intakes_receipt_immutable
  BEFORE UPDATE ON core.case_intakes
  FOR EACH ROW EXECUTE FUNCTION core.reject_case_intake_receipt_mutation();

ALTER TABLE core.case_intakes OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.case_intakes FROM PUBLIC;
GRANT SELECT ON TABLE core.case_intakes TO agentdb_api, agentdb_coordinator;

SELECT core.apply_forced_rls('core.case_intakes');

CREATE POLICY case_intakes_isolation ON core.case_intakes
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

UPDATE core.component_versions
   SET version = '000071__case_intake_storage',
       recorded_at = now()
 WHERE component = 'schema';
