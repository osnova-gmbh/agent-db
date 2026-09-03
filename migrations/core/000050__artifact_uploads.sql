-- Fenced artifact upload leases. Bytes live in object storage, not business rows.

CREATE TABLE core.artifact_uploads (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  upload_id uuid NOT NULL,
  artifact_id uuid,
  handle text NOT NULL,
  sha256 bytea,
  byte_length bigint,
  media_type text NOT NULL,
  classification text NOT NULL,
  classification_registry_version integer NOT NULL DEFAULT 1,
  generation integer NOT NULL DEFAULT 1,
  lifecycle text NOT NULL,
  expires_at timestamptz NOT NULL,
  replaced_by_upload_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finalized_at timestamptz,
  PRIMARY KEY (tenant_id, upload_id),
  CONSTRAINT artifact_uploads_handle_check CHECK (char_length(handle) BETWEEN 1 AND 512),
  CONSTRAINT artifact_uploads_media_check CHECK (char_length(media_type) BETWEEN 1 AND 128),
  CONSTRAINT artifact_uploads_class_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT artifact_uploads_registry_check CHECK (classification_registry_version >= 1),
  CONSTRAINT artifact_uploads_generation_check CHECK (generation >= 1),
  CONSTRAINT artifact_uploads_lifecycle_check
    CHECK (lifecycle IN ('allocated', 'finalized', 'expired', 'replaced')),
  CONSTRAINT artifact_uploads_sha256_check
    CHECK (sha256 IS NULL OR octet_length(sha256) = 32),
  CONSTRAINT artifact_uploads_length_check
    CHECK (byte_length IS NULL OR byte_length >= 0)
);
CREATE INDEX artifact_uploads_tenant_id_idx ON core.artifact_uploads (tenant_id);
CREATE INDEX artifact_uploads_handle_idx ON core.artifact_uploads (handle);
CREATE INDEX artifact_uploads_lifecycle_idx
  ON core.artifact_uploads (lifecycle, expires_at)
  WHERE lifecycle IN ('allocated', 'replaced', 'expired');
ALTER TABLE core.artifact_uploads OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.artifact_uploads FROM PUBLIC;
GRANT SELECT ON TABLE core.artifact_uploads TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.artifact_retention_claims (
  tenant_id uuid,
  claim_id uuid NOT NULL,
  handle text NOT NULL,
  upload_id uuid,
  generation integer NOT NULL,
  audit_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (claim_id),
  CONSTRAINT artifact_retention_claims_handle_check CHECK (char_length(handle) BETWEEN 1 AND 512),
  CONSTRAINT artifact_retention_claims_generation_check CHECK (generation >= 1)
);
CREATE INDEX artifact_retention_claims_handle_idx ON core.artifact_retention_claims (handle);
ALTER TABLE core.artifact_retention_claims OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.artifact_retention_claims FROM PUBLIC;
GRANT SELECT ON TABLE core.artifact_retention_claims TO agentdb_api, agentdb_coordinator;
