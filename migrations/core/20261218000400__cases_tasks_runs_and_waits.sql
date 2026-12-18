-- Baseline 4: Abstract object-backed cases, case intakes, tasks, attributed runs,
-- lineage-tracked work items, generation-fenced work attempts, executions,
-- predicate-capable waits, attention items, and checkpoints.

CREATE TABLE core.cases (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  case_id uuid NOT NULL DEFAULT gen_random_uuid(),
  workspace_id uuid,
  object_type text NOT NULL DEFAULT 'generic',
  object_id text,
  external_key text,
  title text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'open',
  priority integer NOT NULL DEFAULT 100,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  PRIMARY KEY (tenant_id, case_id),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id),
  CONSTRAINT cases_object_type_check
    CHECK (object_type = lower(btrim(object_type)) AND object_type ~ '^[a-z][a-z0-9._-]{0,127}$'),
  CONSTRAINT cases_title_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 512),
  CONSTRAINT cases_lifecycle_check
    CHECK (lifecycle IN ('open', 'in_progress', 'waiting', 'resolved', 'closed', 'cancelled')),
  CONSTRAINT cases_metadata_check CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT cases_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX cases_external_key_uidx
  ON core.cases (tenant_id, external_key)
  WHERE external_key IS NOT NULL;
CREATE INDEX cases_object_ref_idx
  ON core.cases (tenant_id, object_type, object_id)
  WHERE object_id IS NOT NULL;
CREATE INDEX cases_lifecycle_idx
  ON core.cases (tenant_id, lifecycle, updated_at DESC);
ALTER TABLE core.cases OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.cases FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.cases TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.cases');
CREATE POLICY cases_isolation ON core.cases
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.case_intakes (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  intake_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  source_kind text NOT NULL,
  source_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload_sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'received',
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  accepted_at timestamptz,
  PRIMARY KEY (tenant_id, intake_id),
  UNIQUE (tenant_id, source_kind, source_key),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  CONSTRAINT case_intakes_source_kind_check
    CHECK (char_length(btrim(source_kind)) BETWEEN 1 AND 128),
  CONSTRAINT case_intakes_source_key_check
    CHECK (char_length(btrim(source_key)) BETWEEN 1 AND 256),
  CONSTRAINT case_intakes_payload_check CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT case_intakes_sha256_check CHECK (octet_length(payload_sha256) = 32),
  CONSTRAINT case_intakes_status_check
    CHECK (status IN ('received', 'accepted', 'rejected', 'deduplicated'))
);
ALTER TABLE core.case_intakes OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.case_intakes FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.case_intakes TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.case_intakes');
CREATE POLICY case_intakes_isolation ON core.case_intakes
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.tasks (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  task_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  parent_task_id uuid,
  title text NOT NULL,
  task_type text NOT NULL DEFAULT 'work',
  lifecycle text NOT NULL DEFAULT 'pending',
  dependency_condition jsonb NOT NULL DEFAULT '{}'::jsonb,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, task_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, parent_task_id) REFERENCES core.tasks (tenant_id, task_id),
  CONSTRAINT tasks_title_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 512),
  CONSTRAINT tasks_lifecycle_check
    CHECK (lifecycle IN ('pending', 'ready', 'running', 'waiting', 'succeeded', 'failed', 'cancelled')),
  CONSTRAINT tasks_dependency_check CHECK (jsonb_typeof(dependency_condition) = 'object'),
  CONSTRAINT tasks_input_check CHECK (jsonb_typeof(input) = 'object'),
  CONSTRAINT tasks_output_check CHECK (output IS NULL OR jsonb_typeof(output) = 'object'),
  CONSTRAINT tasks_version_check CHECK (version >= 1)
);
CREATE INDEX tasks_case_lifecycle_idx ON core.tasks (tenant_id, case_id, lifecycle);
ALTER TABLE core.tasks OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tasks FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tasks TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tasks');
CREATE POLICY tasks_isolation ON core.tasks
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Runs stamp immutable request_id and config_fingerprint for attribution and replay.
CREATE TABLE core.runs (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  task_id uuid,
  installation_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  request_id text,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  lifecycle text NOT NULL DEFAULT 'queued',
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  started_at timestamptz,
  finished_at timestamptz,
  PRIMARY KEY (tenant_id, run_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, version_id) REFERENCES core.agent_versions (tenant_id, version_id),
  CONSTRAINT runs_request_id_check
    CHECK (request_id IS NULL OR (char_length(btrim(request_id)) BETWEEN 1 AND 128)),
  CONSTRAINT runs_config_fingerprint_check CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT runs_lifecycle_check
    CHECK (lifecycle IN ('queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled')),
  CONSTRAINT runs_input_check CHECK (jsonb_typeof(input) = 'object'),
  CONSTRAINT runs_output_check CHECK (output IS NULL OR jsonb_typeof(output) = 'object'),
  CONSTRAINT runs_version_check CHECK (version >= 1)
);
CREATE INDEX runs_request_id_idx
  ON core.runs (tenant_id, request_id)
  WHERE request_id IS NOT NULL;
CREATE INDEX runs_installation_lifecycle_idx
  ON core.runs (tenant_id, installation_id, lifecycle);
ALTER TABLE core.runs OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.runs FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.runs TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.runs');
CREATE POLICY runs_isolation ON core.runs
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Lineage-tracked work items routed to a single logical service queue.
CREATE TABLE core.work_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  work_item_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  task_id uuid,
  case_id uuid,
  definition_id uuid NOT NULL,
  queue_name text NOT NULL,
  parent_work_item_id uuid,
  root_work_item_id uuid,
  generation integer NOT NULL DEFAULT 1,
  lifecycle text NOT NULL DEFAULT 'queued',
  settlement_kind text,
  priority integer NOT NULL DEFAULT 100,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  max_attempts integer NOT NULL DEFAULT 5,
  attempt_count integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, parent_work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, root_work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  CONSTRAINT work_items_generation_check CHECK (generation >= 1),
  CONSTRAINT work_items_lifecycle_check
    CHECK (lifecycle IN ('queued', 'claimed', 'parked', 'settled', 'dead', 'cancelled')),
  CONSTRAINT work_items_settlement_kind_check
    CHECK (
      settlement_kind IS NULL
      OR settlement_kind IN ('completed', 'continued', 'failed', 'cancelled', 'exhausted')
    ),
  CONSTRAINT work_items_attempts_check CHECK (max_attempts >= 1 AND attempt_count >= 0),
  CONSTRAINT work_items_payload_check CHECK (jsonb_typeof(payload) = 'object')
);
CREATE INDEX work_items_claim_idx
  ON core.work_items (tenant_id, queue_name, priority DESC, available_at ASC, created_at ASC)
  WHERE lifecycle = 'queued';
CREATE INDEX work_items_run_idx ON core.work_items (tenant_id, run_id, generation DESC);
ALTER TABLE core.work_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.work_items FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.work_items TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.work_items');
CREATE POLICY work_items_isolation ON core.work_items
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Generation-fenced work attempts with single-round-trip token verification.
CREATE TABLE core.work_attempts (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_item_id uuid NOT NULL,
  run_id uuid NOT NULL,
  worker_id uuid,
  generation integer NOT NULL,
  attempt_token_sha256 bytea NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  lease_expires_at timestamptz NOT NULL,
  heartbeat_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  error_code text,
  error_detail text,
  retry_hint jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY (tenant_id, attempt_id),
  UNIQUE (tenant_id, work_item_id, generation),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, worker_id) REFERENCES core.pool_workers (tenant_id, worker_id),
  CONSTRAINT work_attempts_generation_check CHECK (generation >= 1),
  CONSTRAINT work_attempts_token_sha256_check CHECK (octet_length(attempt_token_sha256) = 32),
  CONSTRAINT work_attempts_lifecycle_check
    CHECK (lifecycle IN ('active', 'completed', 'failed', 'parked', 'expired', 'cancelled')),
  CONSTRAINT work_attempts_retry_hint_check
    CHECK (retry_hint IS NULL OR jsonb_typeof(retry_hint) = 'object')
);
CREATE INDEX work_attempts_active_lease_idx
  ON core.work_attempts (lease_expires_at)
  WHERE lifecycle = 'active';
ALTER TABLE core.work_attempts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.work_attempts FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.work_attempts TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.work_attempts');
CREATE POLICY work_attempts_isolation ON core.work_attempts
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.executions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  execution_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  generation integer NOT NULL,
  request_id text,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY (tenant_id, execution_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  CONSTRAINT executions_generation_check CHECK (generation >= 1),
  CONSTRAINT executions_config_fingerprint_check
    CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT executions_status_check
    CHECK (status IN ('running', 'succeeded', 'failed', 'parked', 'cancelled'))
);
CREATE INDEX executions_run_idx ON core.executions (tenant_id, run_id, started_at DESC);
ALTER TABLE core.executions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.executions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.executions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.executions');
CREATE POLICY executions_isolation ON core.executions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Predicate-capable waits with at-most-one continuation materialization guarantee.
CREATE TABLE core.waits (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  wait_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  case_id uuid,
  task_id uuid,
  work_item_id uuid,
  attempt_id uuid,
  wait_kind text NOT NULL,
  predicate jsonb NOT NULL DEFAULT '{}'::jsonb,
  wake_at timestamptz,
  status text NOT NULL DEFAULT 'waiting',
  satisfied_by_signal_id uuid,
  continuation_work_item_id uuid,
  continuation_key text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  satisfied_at timestamptz,
  PRIMARY KEY (tenant_id, wait_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, continuation_work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  CONSTRAINT waits_kind_check
    CHECK (wait_kind IN ('timer', 'signal', 'human_decision', 'action_review', 'composite')),
  CONSTRAINT waits_predicate_check CHECK (jsonb_typeof(predicate) = 'object'),
  CONSTRAINT waits_status_check CHECK (status IN ('waiting', 'satisfied', 'expired', 'cancelled'))
);
CREATE UNIQUE INDEX waits_continuation_once_uidx
  ON core.waits (tenant_id, wait_id, continuation_key)
  WHERE continuation_key IS NOT NULL;
CREATE INDEX waits_active_wake_idx
  ON core.waits (wake_at)
  WHERE status = 'waiting' AND wake_at IS NOT NULL;
CREATE INDEX waits_active_signal_idx
  ON core.waits (tenant_id, wait_kind)
  WHERE status = 'waiting';
ALTER TABLE core.waits OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.waits FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.waits TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.waits');
CREATE POLICY waits_isolation ON core.waits
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.attention_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  attention_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  task_id uuid,
  run_id uuid,
  work_item_id uuid,
  severity text NOT NULL DEFAULT 'medium',
  category text NOT NULL,
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open',
  assigned_principal_id uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  PRIMARY KEY (tenant_id, attention_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  CONSTRAINT attention_items_severity_check CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT attention_items_status_check
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
  CONSTRAINT attention_items_details_check CHECK (jsonb_typeof(details) = 'object')
);
CREATE INDEX attention_items_open_idx
  ON core.attention_items (tenant_id, severity, created_at DESC)
  WHERE status IN ('open', 'acknowledged');
ALTER TABLE core.attention_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.attention_items FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.attention_items TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.attention_items');
CREATE POLICY attention_items_isolation ON core.attention_items
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.checkpoints (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  checkpoint_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  generation integer NOT NULL,
  format_version integer NOT NULL DEFAULT 2,
  state jsonb NOT NULL,
  state_sha256 bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, checkpoint_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  CONSTRAINT checkpoints_generation_check CHECK (generation >= 1),
  CONSTRAINT checkpoints_format_check CHECK (format_version >= 1),
  CONSTRAINT checkpoints_state_check CHECK (jsonb_typeof(state) = 'object'),
  CONSTRAINT checkpoints_sha256_check CHECK (octet_length(state_sha256) = 32)
);
CREATE INDEX checkpoints_run_idx ON core.checkpoints (tenant_id, run_id, created_at DESC);
ALTER TABLE core.checkpoints OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.checkpoints FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.checkpoints TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.checkpoints');
CREATE POLICY checkpoints_isolation ON core.checkpoints
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TRIGGER checkpoints_immutable
  BEFORE UPDATE OR DELETE ON core.checkpoints
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
