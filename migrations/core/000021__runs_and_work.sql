-- Object-backed runs, exclusive grants, and the work/dispatch/attempt/execution chain.

CREATE TABLE core.runs (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  run_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  deployment_id uuid NOT NULL,
  pool_id uuid NOT NULL,
  lifecycle text NOT NULL,
  input_artifact_id uuid REFERENCES core.artifacts (artifact_id),
  result_artifact_id uuid REFERENCES core.artifacts (artifact_id),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, run_id),
  CONSTRAINT runs_lifecycle_check
    CHECK (lifecycle IN (
      'accepted', 'queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled'
    )),
  CONSTRAINT runs_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.objects (tenant_id, object_id),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, deployment_id)
    REFERENCES core.agent_deployments (tenant_id, deployment_id)
);
CREATE INDEX runs_tenant_id_idx ON core.runs (tenant_id);
ALTER TABLE core.runs OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.runs FROM PUBLIC;
GRANT SELECT ON TABLE core.runs TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.run_access_grants (
  tenant_id uuid NOT NULL,
  grant_id uuid NOT NULL,
  run_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  permissions text[] NOT NULL,
  revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT run_access_grants_version_check CHECK (version >= 1),
  CONSTRAINT run_access_grants_permissions_check CHECK (
    permissions <@ ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']::text[]
    AND cardinality(permissions) >= 1
  ),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id)
);
CREATE UNIQUE INDEX run_access_grants_active_uidx
  ON core.run_access_grants (tenant_id, run_id, principal_id)
  WHERE revoked_at IS NULL;
CREATE INDEX run_access_grants_tenant_id_idx ON core.run_access_grants (tenant_id);
ALTER TABLE core.run_access_grants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.run_access_grants FROM PUBLIC;
GRANT SELECT ON TABLE core.run_access_grants TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.work_items (
  tenant_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  parent_shape text NOT NULL,
  run_id uuid NOT NULL,
  lifecycle text NOT NULL,
  generation integer NOT NULL DEFAULT 1,
  current_attempt_id uuid,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, work_item_id),
  CONSTRAINT work_items_parent_check CHECK (parent_shape = 'run'),
  CONSTRAINT work_items_lifecycle_check
    CHECK (lifecycle IN ('ready', 'queued', 'claimed', 'parked', 'settled', 'dead')),
  CONSTRAINT work_items_generation_check CHECK (generation >= 1),
  CONSTRAINT work_items_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id)
);
CREATE INDEX work_items_tenant_id_idx ON core.work_items (tenant_id);
CREATE INDEX work_items_run_idx ON core.work_items (tenant_id, run_id);
ALTER TABLE core.work_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.work_items FROM PUBLIC;
GRANT SELECT ON TABLE core.work_items TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.queue_dispatches (
  tenant_id uuid NOT NULL,
  dispatch_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  queue_name text NOT NULL,
  job_id text NOT NULL,
  generation integer NOT NULL,
  lifecycle text NOT NULL,
  supersedes_dispatch_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, dispatch_id),
  CONSTRAINT queue_dispatches_queue_check CHECK (char_length(queue_name) BETWEEN 1 AND 128),
  CONSTRAINT queue_dispatches_generation_check CHECK (generation >= 1),
  CONSTRAINT queue_dispatches_lifecycle_check
    CHECK (lifecycle IN ('pending', 'published', 'obsolete', 'settled')),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id)
);
CREATE UNIQUE INDEX queue_dispatches_job_uidx ON core.queue_dispatches (job_id);
CREATE INDEX queue_dispatches_tenant_id_idx ON core.queue_dispatches (tenant_id);
ALTER TABLE core.queue_dispatches OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.queue_dispatches FROM PUBLIC;
GRANT SELECT ON TABLE core.queue_dispatches TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.work_attempts (
  tenant_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  dispatch_id uuid NOT NULL,
  worker_principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  generation integer NOT NULL,
  token_hash bytea NOT NULL,
  lease_expires_at timestamptz NOT NULL,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, attempt_id),
  CONSTRAINT work_attempts_generation_check CHECK (generation >= 1),
  CONSTRAINT work_attempts_token_check CHECK (octet_length(token_hash) = 32),
  CONSTRAINT work_attempts_lifecycle_check
    CHECK (lifecycle IN ('active', 'parked', 'succeeded', 'failed', 'expired', 'superseded')),
  CONSTRAINT work_attempts_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, dispatch_id) REFERENCES core.queue_dispatches (tenant_id, dispatch_id)
);
CREATE INDEX work_attempts_tenant_id_idx ON core.work_attempts (tenant_id);
ALTER TABLE core.work_attempts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.work_attempts FROM PUBLIC;
GRANT SELECT ON TABLE core.work_attempts TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.executions (
  tenant_id uuid NOT NULL,
  execution_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  run_id uuid NOT NULL,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, execution_id),
  CONSTRAINT executions_lifecycle_check
    CHECK (lifecycle IN ('running', 'succeeded', 'failed', 'interrupted')),
  CONSTRAINT executions_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id)
);
CREATE INDEX executions_tenant_id_idx ON core.executions (tenant_id);
ALTER TABLE core.executions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.executions FROM PUBLIC;
GRANT SELECT ON TABLE core.executions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.checkpoints (
  tenant_id uuid NOT NULL,
  checkpoint_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, checkpoint_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id)
);
CREATE INDEX checkpoints_tenant_id_idx ON core.checkpoints (tenant_id);
ALTER TABLE core.checkpoints OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.checkpoints FROM PUBLIC;
GRANT SELECT ON TABLE core.checkpoints TO agentdb_api, agentdb_coordinator;

CREATE TRIGGER checkpoints_immutable
  BEFORE UPDATE OR DELETE ON core.checkpoints
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
