-- Versioned context items, immutable manifests, and compiled snapshots.

CREATE TABLE core.context_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  item_id uuid NOT NULL,
  item_version integer NOT NULL,
  authority_class text NOT NULL,
  slot text,
  provenance text NOT NULL,
  classification text NOT NULL,
  classification_registry_version integer NOT NULL DEFAULT 1,
  purpose text,
  content text,
  artifact_id uuid,
  content_sha256 bytea NOT NULL,
  byte_length bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, item_id, item_version),
  CONSTRAINT context_items_version_check CHECK (item_version >= 1),
  CONSTRAINT context_items_authority_check CHECK (authority_class IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  )),
  CONSTRAINT context_items_class_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT context_items_registry_check CHECK (classification_registry_version >= 1),
  CONSTRAINT context_items_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT context_items_length_check CHECK (byte_length >= 0),
  CONSTRAINT context_items_inline_check
    CHECK (content IS NULL OR octet_length(convert_to(content, 'UTF8')) <= 65536),
  CONSTRAINT context_items_body_check
    CHECK ((content IS NULL) <> (artifact_id IS NULL)),
  CONSTRAINT context_items_provenance_check CHECK (char_length(provenance) BETWEEN 1 AND 256),
  CONSTRAINT context_items_slot_check
    CHECK (slot IS NULL OR char_length(slot) BETWEEN 1 AND 128),
  FOREIGN KEY (artifact_id) REFERENCES core.artifacts (artifact_id)
);
CREATE INDEX context_items_tenant_id_idx ON core.context_items (tenant_id);
ALTER TABLE core.context_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.context_items FROM PUBLIC;
GRANT SELECT ON TABLE core.context_items TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.context_manifests (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  manifest_id uuid NOT NULL,
  case_id uuid,
  max_classification text NOT NULL,
  classification_registry_version integer NOT NULL DEFAULT 1,
  purpose text,
  budget_bytes bigint NOT NULL,
  budget_items integer NOT NULL,
  budget_tokens integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, manifest_id),
  CONSTRAINT context_manifests_class_check
    CHECK (max_classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT context_manifests_registry_check CHECK (classification_registry_version >= 1),
  CONSTRAINT context_manifests_budget_bytes_check CHECK (budget_bytes >= 0),
  CONSTRAINT context_manifests_budget_items_check CHECK (budget_items >= 0),
  CONSTRAINT context_manifests_budget_tokens_check CHECK (budget_tokens >= 0),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE INDEX context_manifests_tenant_id_idx ON core.context_manifests (tenant_id);
ALTER TABLE core.context_manifests OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.context_manifests FROM PUBLIC;
GRANT SELECT ON TABLE core.context_manifests TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.context_manifest_items (
  tenant_id uuid NOT NULL,
  manifest_id uuid NOT NULL,
  position integer NOT NULL,
  item_id uuid NOT NULL,
  item_version integer NOT NULL,
  authority_class text NOT NULL,
  PRIMARY KEY (tenant_id, manifest_id, position),
  CONSTRAINT context_manifest_items_position_check CHECK (position >= 1),
  FOREIGN KEY (tenant_id, manifest_id)
    REFERENCES core.context_manifests (tenant_id, manifest_id),
  FOREIGN KEY (tenant_id, item_id, item_version)
    REFERENCES core.context_items (tenant_id, item_id, item_version)
);
CREATE INDEX context_manifest_items_tenant_id_idx ON core.context_manifest_items (tenant_id);
ALTER TABLE core.context_manifest_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.context_manifest_items FROM PUBLIC;
GRANT SELECT ON TABLE core.context_manifest_items TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.compiled_context_snapshots (
  tenant_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  manifest_id uuid NOT NULL,
  rendered_sha256 bytea NOT NULL,
  rendered_byte_length bigint NOT NULL,
  item_versions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, snapshot_id),
  CONSTRAINT compiled_context_snapshots_sha256_check CHECK (octet_length(rendered_sha256) = 32),
  CONSTRAINT compiled_context_snapshots_length_check CHECK (rendered_byte_length >= 0),
  FOREIGN KEY (tenant_id, manifest_id)
    REFERENCES core.context_manifests (tenant_id, manifest_id)
);
CREATE INDEX compiled_context_snapshots_tenant_id_idx ON core.compiled_context_snapshots (tenant_id);
ALTER TABLE core.compiled_context_snapshots OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.compiled_context_snapshots FROM PUBLIC;
GRANT SELECT ON TABLE core.compiled_context_snapshots TO agentdb_api, agentdb_coordinator;
