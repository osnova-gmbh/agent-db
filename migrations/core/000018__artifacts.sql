-- Minimal artifacts for version commitments, query input, evidence, and results.

CREATE TABLE core.artifacts (
  tenant_id uuid,
  artifact_id uuid NOT NULL,
  sha256 bytea NOT NULL,
  byte_length bigint NOT NULL,
  media_type text NOT NULL,
  classification text NOT NULL,
  storage_uri text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (artifact_id),
  CONSTRAINT artifacts_sha256_check CHECK (octet_length(sha256) = 32),
  CONSTRAINT artifacts_length_check CHECK (byte_length >= 0),
  CONSTRAINT artifacts_media_check CHECK (char_length(media_type) BETWEEN 1 AND 128),
  CONSTRAINT artifacts_class_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  FOREIGN KEY (tenant_id) REFERENCES core.tenants (tenant_id)
);
CREATE INDEX artifacts_tenant_id_idx ON core.artifacts (tenant_id);
CREATE UNIQUE INDEX artifacts_digest_uidx
  ON core.artifacts (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'), sha256);
ALTER TABLE core.artifacts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.artifacts FROM PUBLIC;
GRANT SELECT ON TABLE core.artifacts TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.artifact_links (
  tenant_id uuid,
  link_id uuid NOT NULL,
  artifact_id uuid NOT NULL REFERENCES core.artifacts (artifact_id),
  object_id uuid,
  rel text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (link_id),
  CONSTRAINT artifact_links_rel_check CHECK (rel ~ '^[a-z][a-z0-9_]{1,63}$'),
  FOREIGN KEY (tenant_id) REFERENCES core.tenants (tenant_id)
);
CREATE INDEX artifact_links_tenant_id_idx ON core.artifact_links (tenant_id);
CREATE INDEX artifact_links_artifact_idx ON core.artifact_links (artifact_id);
ALTER TABLE core.artifact_links OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.artifact_links FROM PUBLIC;
GRANT SELECT ON TABLE core.artifact_links TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_sha256(p_hex text)
RETURNS bytea
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_hex IS NULL OR p_hex !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('validation_failed', 'sha256');
  END IF;
  RETURN decode(p_hex, 'hex');
END;
$$;
ALTER FUNCTION core.require_sha256(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_sha256(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_sha256(text) TO agentdb_api, agentdb_coordinator;
