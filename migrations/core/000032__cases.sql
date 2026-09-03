-- Object-backed cases and current authorized participants.

CREATE TABLE core.cases (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  case_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  title text NOT NULL,
  lifecycle text NOT NULL,
  completion_policy_version integer NOT NULL DEFAULT 1,
  outcome jsonb,
  prior_outcome jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, case_id),
  CONSTRAINT cases_title_check CHECK (char_length(title) BETWEEN 1 AND 256),
  CONSTRAINT cases_lifecycle_check
    CHECK (lifecycle IN ('open', 'waiting', 'completed', 'cancelled')),
  CONSTRAINT cases_policy_check CHECK (completion_policy_version >= 1),
  CONSTRAINT cases_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.objects (tenant_id, object_id),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id)
);
CREATE INDEX cases_tenant_id_idx ON core.cases (tenant_id);
ALTER TABLE core.cases OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.cases FROM PUBLIC;
GRANT SELECT ON TABLE core.cases TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.case_participants (
  tenant_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  case_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  role text NOT NULL,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, participant_id),
  CONSTRAINT case_participants_role_check CHECK (role IN ('owner', 'member', 'completer')),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE UNIQUE INDEX case_participants_active_uidx
  ON core.case_participants (tenant_id, case_id, principal_id)
  WHERE removed_at IS NULL;
CREATE INDEX case_participants_tenant_id_idx ON core.case_participants (tenant_id);
ALTER TABLE core.case_participants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.case_participants FROM PUBLIC;
GRANT SELECT ON TABLE core.case_participants TO agentdb_api, agentdb_coordinator;
