-- Baseline 4: cases, case intakes, tasks, attributed runs, the single core.queue table,
-- generation-fenced work attempts, executions, predicate-capable waits, attention items
-- and checkpoints, with the case, task, wait, attention, resume, timeline, admission and
-- dead-letter commands.
--
-- One queue for the whole database: core.queue holds every unit of work (kind 'work') and
-- every admitted intake (kind 'intake'). tenant_id is the row-security boundary and
-- definition_id says which installed agent may take a row; there are no queue names.
-- Worker claim, park and delivery live in 20261218000450; intake processing in 000500.
SET LOCAL check_function_bodies = off;

CREATE TABLE core.cases (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  case_id uuid NOT NULL DEFAULT gen_random_uuid(),
  workspace_id uuid,
  owner_principal_id uuid REFERENCES core.principals (principal_id),
  object_type text NOT NULL DEFAULT 'generic',
  object_id text,
  external_key text,
  title text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'open',
  outcome text,
  prior_outcome text,
  completion_policy_version integer NOT NULL DEFAULT 1,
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
  CONSTRAINT cases_outcome_check CHECK (outcome IS NULL OR outcome IN ('completed', 'cancelled')),
  CONSTRAINT cases_prior_outcome_check
    CHECK (prior_outcome IS NULL OR prior_outcome IN ('completed', 'cancelled')),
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
  required boolean NOT NULL DEFAULT true,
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

-- Only the SECURITY DEFINER commands below read or write assignments and dependencies.
CREATE TABLE core.task_assignments (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  assignment_id uuid NOT NULL,
  task_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  unassigned_at timestamptz,
  PRIMARY KEY (tenant_id, assignment_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id)
);
CREATE UNIQUE INDEX task_assignments_active_uidx
  ON core.task_assignments (tenant_id, task_id) WHERE unassigned_at IS NULL;
ALTER TABLE core.task_assignments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.task_assignments FROM PUBLIC;
SELECT core.apply_forced_rls('core.task_assignments');
CREATE POLICY task_assignments_isolation ON core.task_assignments
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.task_dependencies (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  dependency_id uuid NOT NULL,
  case_id uuid NOT NULL,
  predecessor_id uuid NOT NULL,
  successor_id uuid NOT NULL,
  condition_kind text NOT NULL DEFAULT 'terminal',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, dependency_id),
  UNIQUE (tenant_id, predecessor_id, successor_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, predecessor_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, successor_id) REFERENCES core.tasks (tenant_id, task_id),
  CONSTRAINT task_dependencies_condition_check CHECK (condition_kind IN ('completed', 'terminal'))
);
CREATE INDEX task_dependencies_successor_idx ON core.task_dependencies (tenant_id, successor_id);
ALTER TABLE core.task_dependencies OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.task_dependencies FROM PUBLIC;
SELECT core.apply_forced_rls('core.task_dependencies');
CREATE POLICY task_dependencies_isolation ON core.task_dependencies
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

-- The one queue. A failed attempt returns its row to 'ready' (with available_at backoff)
-- or, at max_attempts, moves it to 'dead'; 'failed' is not a state. A continuation is a
-- new row with a higher generation whose parent_item_id names its predecessor.
-- discarded_at closes a dead row for good: only discarded dead rows and done rows are
-- removed by the retention sweep.
CREATE TABLE core.queue (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  item_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'work',
  source_id uuid,
  external_key text,
  case_id uuid,
  task_id uuid,
  run_id uuid,
  parent_item_id uuid,
  root_item_id uuid,
  generation integer NOT NULL DEFAULT 1,
  state text NOT NULL DEFAULT 'ready',
  dead_reason text,
  dead_at timestamptz,
  discarded_at timestamptz,
  hold_reason text,
  priority integer NOT NULL DEFAULT 100,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  max_attempts integer NOT NULL DEFAULT 5,
  attempt_count integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, item_id),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, parent_item_id) REFERENCES core.queue (tenant_id, item_id),
  FOREIGN KEY (tenant_id, root_item_id) REFERENCES core.queue (tenant_id, item_id),
  CONSTRAINT queue_kind_check CHECK (kind IN ('intake', 'work')),
  CONSTRAINT queue_state_check
    CHECK (state IN ('ready', 'claimed', 'held', 'parked', 'done', 'dead')),
  CONSTRAINT queue_dead_check CHECK (
    (state = 'dead') = (dead_at IS NOT NULL)
    AND (state <> 'dead' OR coalesce(char_length(btrim(dead_reason)), 0) BETWEEN 1 AND 512)
    AND (discarded_at IS NULL OR state = 'dead')
  ),
  CONSTRAINT queue_hold_check
    CHECK (state <> 'held' OR coalesce(char_length(btrim(hold_reason)), 0) BETWEEN 1 AND 512),
  CONSTRAINT queue_external_key_check
    CHECK (external_key IS NULL OR char_length(btrim(external_key)) BETWEEN 1 AND 512),
  CONSTRAINT queue_generation_check CHECK (generation >= 1),
  CONSTRAINT queue_attempts_check CHECK (max_attempts >= 1 AND attempt_count >= 0),
  CONSTRAINT queue_payload_check CHECK (jsonb_typeof(payload) = 'object')
);
-- The claim path: SELECT ... FOR UPDATE SKIP LOCKED over this index for the worker's
-- definitions, priority DESC then available_at ASC.
CREATE INDEX queue_claim_idx
  ON core.queue (definition_id, tenant_id, priority DESC, available_at)
  WHERE state = 'ready';
CREATE UNIQUE INDEX queue_intake_identity_uidx
  ON core.queue (tenant_id, source_id, external_key)
  WHERE source_id IS NOT NULL AND external_key IS NOT NULL;
CREATE INDEX queue_run_idx ON core.queue (tenant_id, run_id, generation DESC) WHERE run_id IS NOT NULL;
CREATE INDEX queue_task_idx ON core.queue (tenant_id, task_id) WHERE task_id IS NOT NULL;
CREATE INDEX queue_case_idx ON core.queue (tenant_id, case_id) WHERE case_id IS NOT NULL;
CREATE INDEX queue_parent_idx ON core.queue (tenant_id, parent_item_id) WHERE parent_item_id IS NOT NULL;
CREATE INDEX queue_dead_idx
  ON core.queue (tenant_id, definition_id, dead_at DESC, item_id)
  WHERE state = 'dead' AND discarded_at IS NULL;
-- Retention: done rows and discarded dead rows older than the window.
CREATE INDEX queue_retention_idx
  ON core.queue (updated_at)
  WHERE state = 'done' OR discarded_at IS NOT NULL;
ALTER TABLE core.queue OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.queue FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.queue TO agentdb_api, agentdb_coordinator;
GRANT DELETE ON TABLE core.queue TO agentdb_coordinator;
SELECT core.apply_forced_rls('core.queue');
CREATE POLICY queue_isolation ON core.queue
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Operations view: per (tenant, definition, state) the row count and the age of the oldest
-- ready row. Invoker rights, so row security limits a caller to its own tenant.
CREATE VIEW core.queue_stats WITH (security_invoker = true) AS
  SELECT q.tenant_id, q.definition_id, q.state, count(*)::bigint AS item_count,
    CASE WHEN q.state = 'ready'
      THEN extract(epoch FROM (clock_timestamp() - min(q.available_at)))::double precision
    END AS oldest_ready_age_seconds
  FROM core.queue q
  WHERE q.discarded_at IS NULL
  GROUP BY q.tenant_id, q.definition_id, q.state;
ALTER VIEW core.queue_stats OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.queue_stats FROM PUBLIC;
GRANT SELECT ON TABLE core.queue_stats TO agentdb_api, agentdb_coordinator;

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
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.queue (tenant_id, item_id),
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
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.queue (tenant_id, item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  CONSTRAINT executions_generation_check CHECK (generation >= 1),
  CONSTRAINT executions_config_fingerprint_check
    CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT executions_status_check
    CHECK (status IN ('running', 'succeeded', 'failed', 'parked', 'cancelled'))
);
CREATE INDEX executions_run_idx ON core.executions (tenant_id, run_id, started_at DESC);
CREATE INDEX executions_item_idx ON core.executions (tenant_id, work_item_id);
ALTER TABLE core.executions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.executions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.executions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.executions');
CREATE POLICY executions_isolation ON core.executions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Predicate-capable waits with at-most-one continuation materialization guarantee.
-- A wait belongs to a run, a case, or both.
CREATE TABLE core.waits (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  wait_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid,
  case_id uuid,
  task_id uuid,
  work_item_id uuid,
  attempt_id uuid,
  wait_kind text NOT NULL,
  predicate jsonb NOT NULL DEFAULT '{}'::jsonb,
  wake_at timestamptz,
  mandatory boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'waiting',
  satisfied_by_signal_id uuid,
  continuation_work_item_id uuid,
  continuation_key text,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  satisfied_at timestamptz,
  PRIMARY KEY (tenant_id, wait_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.queue (tenant_id, item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, continuation_work_item_id) REFERENCES core.queue (tenant_id, item_id),
  CONSTRAINT waits_parent_check CHECK (run_id IS NOT NULL OR case_id IS NOT NULL),
  CONSTRAINT waits_kind_check
    CHECK (wait_kind IN ('timer', 'signal', 'human_decision', 'action_review', 'composite')),
  CONSTRAINT waits_timer_check CHECK (wait_kind <> 'timer' OR wake_at IS NOT NULL),
  CONSTRAINT waits_predicate_check CHECK (jsonb_typeof(predicate) = 'object'),
  CONSTRAINT waits_status_check CHECK (status IN ('waiting', 'satisfied', 'expired', 'cancelled')),
  CONSTRAINT waits_version_check CHECK (version >= 1)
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
CREATE INDEX waits_case_idx ON core.waits (tenant_id, case_id) WHERE case_id IS NOT NULL;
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
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  PRIMARY KEY (tenant_id, attention_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.queue (tenant_id, item_id),
  CONSTRAINT attention_items_severity_check CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT attention_items_status_check
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
  CONSTRAINT attention_items_details_check CHECK (jsonb_typeof(details) = 'object'),
  CONSTRAINT attention_items_version_check CHECK (version >= 1)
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

-- A checkpoint names the execution that wrote it; a continuation never infers it.
CREATE TABLE core.checkpoints (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  checkpoint_id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  execution_id uuid,
  generation integer NOT NULL,
  format_version integer NOT NULL DEFAULT 2,
  state jsonb NOT NULL,
  state_sha256 bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, checkpoint_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.queue (tenant_id, item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, execution_id) REFERENCES core.executions (tenant_id, execution_id),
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

-- Helpers --------------------------------------------------------------------------------

-- Serialize the first insert as well as retries: claim_idempotency only locks rows that
-- already exist, so two simultaneous first submissions could race.
CREATE FUNCTION core.lock_request_key(t uuid, actor uuid, op text, k text)
RETURNS void LANGUAGE sql SET search_path = pg_catalog AS $$
  SELECT pg_advisory_xact_lock(hashtextextended(t::text || actor::text || op || ':' || k, 190));
$$;

-- API <-> stored lifecycle vocabulary (task blocked/in_progress/completed =
-- pending/running/succeeded, case completed = resolved, wait pending = waiting, wait kinds
-- time/human/api = timer/human_decision/signal).
CREATE FUNCTION core.task_api_lifecycle(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog AS $$
  SELECT CASE s WHEN 'pending' THEN 'blocked' WHEN 'running' THEN 'in_progress'
    WHEN 'succeeded' THEN 'completed' ELSE s END;
$$;
CREATE FUNCTION core.task_store_lifecycle(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog AS $$
  SELECT CASE s WHEN 'blocked' THEN 'pending' WHEN 'in_progress' THEN 'running'
    WHEN 'completed' THEN 'succeeded' WHEN 'ready' THEN 'ready' WHEN 'waiting' THEN 'waiting'
    WHEN 'failed' THEN 'failed' WHEN 'cancelled' THEN 'cancelled' END;
$$;
CREATE FUNCTION core.wait_api_kind(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog AS $$
  SELECT CASE s WHEN 'timer' THEN 'time' WHEN 'human_decision' THEN 'human'
    WHEN 'signal' THEN 'api' ELSE s END;
$$;
CREATE FUNCTION core.case_json(c core.cases) RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('caseId', c.case_id, 'title', c.title,
    'lifecycle', CASE c.lifecycle WHEN 'resolved' THEN 'completed' WHEN 'in_progress' THEN 'open'
      ELSE c.lifecycle END,
    'completionPolicyVersion', c.completion_policy_version, 'outcome', c.outcome,
    'priorOutcome', c.prior_outcome, 'version', c.version);
$$;
CREATE FUNCTION core.wait_json(w core.waits) RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('waitId', w.wait_id, 'caseId', w.case_id,
    'taskId', w.task_id, 'kind', core.wait_api_kind(w.wait_kind),
    'dueAt', to_char(w.wake_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'mandatory', w.mandatory,
    'lifecycle', CASE w.status WHEN 'waiting' THEN 'pending' ELSE w.status END,
    'version', w.version));
$$;
CREATE FUNCTION core.queue_item_json(q core.queue) RETURNS jsonb LANGUAGE sql STABLE
SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('itemId', q.item_id, 'kind', q.kind,
    'definitionId', q.definition_id, 'installationId', q.installation_id,
    'caseId', q.case_id, 'taskId', q.task_id, 'runId', q.run_id,
    'parentItemId', q.parent_item_id, 'rootItemId', coalesce(q.root_item_id, q.item_id),
    'generation', q.generation, 'state', q.state, 'deadReason', q.dead_reason,
    'deadAt', to_char(q.dead_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'discardedAt', to_char(q.discarded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'attemptCount', q.attempt_count, 'maxAttempts', q.max_attempts, 'priority', q.priority,
    'updatedAt', to_char(q.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
$$;

-- Case, task and queue events land on their id columns so the timelines can find them.
CREATE FUNCTION core.record_work_event(t uuid, kind text, payload jsonb, c uuid,
  task uuid DEFAULT NULL, run uuid DEFAULT NULL, item uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE e uuid := gen_random_uuid(); p jsonb := coalesce(payload, '{}'::jsonb);
BEGIN
  INSERT INTO core.events (tenant_id, event_id, event_type, case_id, task_id, run_id, work_item_id,
    actor_principal_id, request_id, payload, payload_sha256)
  VALUES (t, e, kind, c, task, run, item, core.current_principal_id(),
    nullif(current_setting('agentdb.request_id', true), ''), p, sha256(convert_to(p::text, 'UTF8')));
  RETURN e;
END $$;

-- The case creator owns the case. Only the owner reaches it; anyone else (another tenant
-- included, since every read is tenant-qualified) gets not_found.
CREATE FUNCTION core.require_case_owner(c uuid, lock_case boolean DEFAULT false)
RETURNS core.cases LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); rec core.cases;
BEGIN
  PERFORM core.require_scope('tenant');
  IF lock_case THEN
    SELECT * INTO rec FROM core.cases WHERE tenant_id = t AND case_id = c
      AND owner_principal_id = core.current_principal_id() FOR UPDATE;
  ELSE
    SELECT * INTO rec FROM core.cases WHERE tenant_id = t AND case_id = c
      AND owner_principal_id = core.current_principal_id();
  END IF;
  IF t IS NULL OR c IS NULL OR NOT FOUND THEN PERFORM core.fail_closed('not_found', 'case'); END IF;
  RETURN rec;
END $$;

-- A case writer is an active member or tenant admin of the tenant's default workspace;
-- with a parent case, also its owner while the case is open.
CREATE FUNCTION core.require_case_writer(t uuid, actor uuid, parent uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.memberships m JOIN core.workspaces w USING (tenant_id)
    WHERE m.tenant_id = t AND m.principal_id = actor AND m.role_name IN ('member', 'tenant_admin')
      AND w.is_default AND w.lifecycle = 'active'
      AND (m.workspace_id IS NULL OR m.workspace_id = w.workspace_id)
      AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied', 'case writer');
  END IF;
  IF parent IS NOT NULL THEN
    PERFORM 1 FROM core.cases c JOIN core.workspaces w USING (tenant_id, workspace_id)
      WHERE c.tenant_id = t AND c.case_id = parent AND c.owner_principal_id = actor
        AND w.is_default AND w.lifecycle = 'active' AND c.lifecycle IN ('open', 'in_progress')
      FOR NO KEY UPDATE OF c;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'writable case'); END IF;
  END IF;
END $$;

-- A run is reachable by the principal who submitted its input.
CREATE FUNCTION core.run_permitted(t uuid, actor uuid, run uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT FROM core.runs r JOIN core.artifacts a USING (tenant_id, run_id)
    WHERE r.tenant_id = t AND r.run_id = run AND a.artifact_id::text = r.input->>'artifactId'
      AND a.created_by_principal_id = actor);
$$;

-- A tenant administrator of the caller's tenant, or a platform operator.
CREATE FUNCTION core.require_queue_admin() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id();
BEGIN
  IF core.current_scope() = 'platform' THEN RETURN NULL; END IF;
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t
      AND m.principal_id = core.current_principal_id() AND m.role_name = 'tenant_admin'
      AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('not_found', 'queue');
  END IF;
  RETURN t;
END $$;

CREATE FUNCTION core.completion_unmet(t uuid, c uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN cardinality(r) > 0 THEN jsonb_build_object('unmet', to_jsonb(r)) END
  FROM (SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT FROM core.tasks WHERE tenant_id = t AND case_id = c AND required
      AND lifecycle NOT IN ('succeeded', 'cancelled')) THEN 'required_task' END,
    CASE WHEN EXISTS (SELECT FROM core.waits WHERE tenant_id = t AND case_id = c AND mandatory
      AND status = 'waiting') THEN 'mandatory_wait' END,
    CASE WHEN EXISTS (SELECT FROM core.attention_items WHERE tenant_id = t AND case_id = c
      AND status IN ('open', 'acknowledged')) THEN 'open_attention' END,
    CASE WHEN EXISTS (SELECT FROM core.actions WHERE tenant_id = t AND case_id = c
      AND lifecycle = 'dispatched') THEN 'uncertain_action' END], NULL) r) x;
$$;

-- Due timer waits of a case expire before a resume reads its mandatory wait set.
CREATE FUNCTION core.expire_due_waits(t uuid, c uuid) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE w core.waits; n integer := 0;
BEGIN
  FOR w IN UPDATE core.waits SET status = 'expired', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND case_id = c AND status = 'waiting' AND wait_kind = 'timer'
        AND wake_at <= clock_timestamp() RETURNING * LOOP
    PERFORM core.record_work_event(t, 'wait.expired', jsonb_build_object('waitId', w.wait_id), c, w.task_id);
    n := n + 1;
  END LOOP;
  IF n > 0 AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = t AND case_id = c AND status = 'waiting') THEN
    UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND case_id = c AND lifecycle = 'waiting';
  END IF;
  RETURN n;
END $$;

CREATE FUNCTION core.dependency_condition_satisfied(pred text, cond text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT CASE cond WHEN 'completed' THEN pred = 'succeeded'
    WHEN 'terminal' THEN pred IN ('succeeded', 'cancelled') ELSE false END;
$$;
CREATE FUNCTION core.task_all_dependencies_satisfied(t uuid, succ uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT NOT EXISTS (SELECT FROM core.task_dependencies d JOIN core.tasks p
      ON p.tenant_id = d.tenant_id AND p.task_id = d.predecessor_id
    WHERE d.tenant_id = t AND d.successor_id = succ
      AND NOT core.dependency_condition_satisfied(p.lifecycle, d.condition_kind));
$$;
-- Settle the successors of a predecessor that reached a terminal lifecycle. An edge whose
-- condition can no longer hold raises one attention item keyed by the dependency id.
CREATE FUNCTION core.evaluate_dependency_successors(t uuid, pred uuid, pred_lifecycle text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE d core.task_dependencies; s core.tasks;
BEGIN
  IF pred_lifecycle NOT IN ('succeeded', 'failed', 'cancelled') THEN RETURN; END IF;
  FOR d IN SELECT * FROM core.task_dependencies WHERE tenant_id = t AND predecessor_id = pred
      ORDER BY successor_id, dependency_id LOOP
    SELECT * INTO s FROM core.tasks WHERE tenant_id = t AND task_id = d.successor_id FOR UPDATE;
    IF NOT FOUND OR s.lifecycle <> 'pending' THEN CONTINUE; END IF;
    IF NOT core.dependency_condition_satisfied(pred_lifecycle, d.condition_kind) THEN
      INSERT INTO core.attention_items (tenant_id, attention_id, case_id, category, summary, details)
        VALUES (t, d.dependency_id, d.case_id, 'dependency',
          format('Dependency unsatisfied: predecessor %s is %s but edge requires %s',
            pred, core.task_api_lifecycle(pred_lifecycle), d.condition_kind),
          jsonb_build_object('dependencyId', d.dependency_id, 'predecessorId', pred,
            'successorId', d.successor_id))
        ON CONFLICT (tenant_id, attention_id) DO NOTHING;
      IF FOUND THEN
        PERFORM core.record_work_event(t, 'attention.requested', jsonb_build_object(
          'attentionId', d.dependency_id, 'dependencyId', d.dependency_id, 'predecessorId', pred,
          'successorId', d.successor_id, 'condition', d.condition_kind,
          'predecessorLifecycle', core.task_api_lifecycle(pred_lifecycle)), d.case_id);
      END IF;
      CONTINUE;
    END IF;
    IF core.task_all_dependencies_satisfied(t, d.successor_id) THEN
      UPDATE core.tasks SET lifecycle = 'ready', version = version + 1, updated_at = clock_timestamp()
        WHERE tenant_id = t AND task_id = d.successor_id AND lifecycle = 'pending';
      PERFORM core.record_work_event(t, 'task.unblocked', jsonb_build_object('taskId', d.successor_id,
        'caseId', d.case_id, 'predecessorId', pred), d.case_id, d.successor_id);
    END IF;
  END LOOP;
END $$;

-- Cases ----------------------------------------------------------------------------------

CREATE FUNCTION core.cmd_create_case(id uuid, title_text text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  PERFORM core.require_case_writer(t, actor);
  PERFORM core.lock_request_key(t, actor, 'cases.create', k);
  result := core.claim_idempotency(t, actor, 'cases.create', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF coalesce(length(btrim(title_text)), 0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed', 'case title');
  END IF;
  INSERT INTO core.cases (tenant_id, case_id, workspace_id, owner_principal_id, title)
    SELECT t, id, workspace_id, actor, btrim(title_text) FROM core.workspaces
    WHERE tenant_id = t AND is_default AND lifecycle = 'active';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'default workspace'); END IF;
  result := jsonb_build_object('caseId', id, 'title', btrim(title_text), 'lifecycle', 'open',
    'version', 1, 'completionPolicyVersion', 1, 'outcome', NULL, 'priorOutcome', NULL);
  PERFORM core.record_work_event(t, 'case.created', result, id);
  PERFORM core.finish_idempotency(t, actor, 'cases.create', k, 201, result, 'case', id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_get_case(p_case uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN core.case_json(core.require_case_owner(p_case));
END $$;

CREATE FUNCTION core.cmd_transition_case(p_case uuid, p_version bigint, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'cases.transition', k);
  result := core.claim_idempotency(t, actor, 'cases.transition', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_owner(p_case, true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict', 'case version'); END IF;
  IF p_lifecycle IS NULL OR p_lifecycle NOT IN ('open', 'waiting')
     OR c.lifecycle NOT IN ('open', 'in_progress', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', c.lifecycle);
  END IF;
  UPDATE core.cases SET lifecycle = p_lifecycle, version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t, 'case.transitioned',
    jsonb_build_object('caseId', p_case, 'lifecycle', p_lifecycle), p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t, actor, 'cases.transition', k, 200, result, 'case', p_case);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_complete_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  unmet jsonb; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'cases.complete', k);
  result := core.claim_idempotency(t, actor, 'cases.complete', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_owner(p_case, true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict', 'case version'); END IF;
  IF c.lifecycle NOT IN ('open', 'in_progress', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', c.lifecycle);
  END IF;
  unmet := core.completion_unmet(t, p_case);
  IF unmet IS NOT NULL THEN PERFORM core.fail_closed('completion_requirements_unmet', unmet::text); END IF;
  UPDATE core.cases SET lifecycle = 'resolved', outcome = 'completed', closed_at = clock_timestamp(),
    version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t, 'case.completed', jsonb_build_object('caseId', p_case), p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t, actor, 'cases.complete', k, 200, result, 'case', p_case);
  RETURN result;
END $$;

-- Waits, tasks, live queue rows, runs and undispatched actions of the case are cancelled
-- with it. A dispatched action is left to its provider settlement. Unfinished queue rows
-- of the case close as 'done'; the run and case lifecycles carry the cancellation.
CREATE FUNCTION core.cmd_cancel_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  result jsonb; ev uuid; n_waits integer; n_tasks integer; n_exec integer; n_attempts integer;
  n_work integer; n_runs integer; n_actions integer;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'cases.cancel', k);
  result := core.claim_idempotency(t, actor, 'cases.cancel', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_owner(p_case, true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict', 'case version'); END IF;
  IF c.lifecycle NOT IN ('open', 'in_progress', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', c.lifecycle);
  END IF;
  UPDATE core.waits SET status = 'cancelled', version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND status = 'waiting';
  GET DIAGNOSTICS n_waits = ROW_COUNT;
  UPDATE core.tasks SET lifecycle = 'cancelled', settled_at = clock_timestamp(), version = version + 1,
      updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND lifecycle IN ('pending', 'ready', 'running', 'waiting');
  GET DIAGNOSTICS n_tasks = ROW_COUNT;
  UPDATE core.executions e SET status = 'cancelled', finished_at = clock_timestamp() FROM core.queue q
    WHERE q.tenant_id = t AND q.case_id = p_case AND e.tenant_id = q.tenant_id AND e.work_item_id = q.item_id
      AND e.status = 'running';
  GET DIAGNOSTICS n_exec = ROW_COUNT;
  UPDATE core.work_attempts a SET lifecycle = 'cancelled', finished_at = clock_timestamp() FROM core.queue q
    WHERE q.tenant_id = t AND q.case_id = p_case AND a.tenant_id = q.tenant_id AND a.work_item_id = q.item_id
      AND a.lifecycle = 'active';
  GET DIAGNOSTICS n_attempts = ROW_COUNT;
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND state IN ('ready', 'claimed', 'held', 'parked');
  GET DIAGNOSTICS n_work = ROW_COUNT;
  UPDATE core.runs r SET lifecycle = 'cancelled', finished_at = clock_timestamp(), version = r.version + 1,
      updated_at = clock_timestamp()
    WHERE r.tenant_id = t AND r.lifecycle IN ('queued', 'running', 'waiting')
      AND (r.case_id = p_case OR EXISTS (SELECT FROM core.queue q
        WHERE q.tenant_id = r.tenant_id AND q.run_id = r.run_id AND q.case_id = p_case));
  GET DIAGNOSTICS n_runs = ROW_COUNT;
  UPDATE core.actions SET lifecycle = 'cancelled', settled_at = clock_timestamp(), version = version + 1,
      updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND lifecycle IN ('prepared', 'review_required', 'approved');
  GET DIAGNOSTICS n_actions = ROW_COUNT;
  UPDATE core.cases SET lifecycle = 'cancelled', outcome = 'cancelled', closed_at = clock_timestamp(),
    version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case RETURNING * INTO c;
  ev := core.record_work_event(t, 'case.cancelled', jsonb_build_object('caseId', p_case), p_case);
  PERFORM core.record_work_event(t, 'case.cancellation.propagated', jsonb_build_object('caseId', p_case,
    'causationEventId', ev, 'policyVersion', 1, 'dispositions', jsonb_build_object(
      'waitsCancelled', n_waits, 'tasksCancelled', n_tasks, 'executionsInterrupted', n_exec,
      'attemptsSuperseded', n_attempts, 'workCancelled', n_work, 'runsCancelled', n_runs,
      'actionsCancelled', n_actions)), p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t, actor, 'cases.cancel', k, 200, result, 'case', p_case);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_reopen_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'cases.reopen', k);
  result := core.claim_idempotency(t, actor, 'cases.reopen', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_owner(p_case, true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict', 'case version'); END IF;
  IF c.lifecycle NOT IN ('resolved', 'cancelled') THEN PERFORM core.fail_closed('invalid_transition', c.lifecycle); END IF;
  UPDATE core.cases SET lifecycle = 'open', prior_outcome = outcome, outcome = NULL, closed_at = NULL,
    version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t, 'case.reopened',
    jsonb_build_object('caseId', p_case, 'priorOutcome', c.prior_outcome), p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t, actor, 'cases.reopen', k, 200, result, 'case', p_case);
  RETURN result;
END $$;

-- Tasks ----------------------------------------------------------------------------------

CREATE FUNCTION core.cmd_create_task(id uuid, parent uuid, title_text text, mandatory boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  IF parent IS NULL OR coalesce(length(btrim(title_text)), 0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed', 'task parent and title');
  END IF;
  PERFORM core.require_case_writer(t, actor, parent);
  PERFORM core.lock_request_key(t, actor, 'tasks.create', k);
  result := core.claim_idempotency(t, actor, 'tasks.create', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.tasks (tenant_id, task_id, case_id, title, required, lifecycle)
    VALUES (t, id, parent, btrim(title_text), coalesce(mandatory, true), 'ready');
  result := jsonb_build_object('caseId', parent, 'taskId', id, 'title', btrim(title_text),
    'required', coalesce(mandatory, true), 'lifecycle', 'ready', 'version', 1);
  PERFORM core.record_work_event(t, 'task.created', result, parent, id);
  PERFORM core.finish_idempotency(t, actor, 'tasks.create', k, 201, result, 'task', id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_transition_task(p_task uuid, p_version bigint, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); task core.tasks;
  target text := core.task_store_lifecycle(p_lifecycle); ok boolean; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'tasks.transition', k);
  result := core.claim_idempotency(t, actor, 'tasks.transition', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO task FROM core.tasks WHERE tenant_id = t AND task_id = p_task;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_owner(task.case_id, true);
  SELECT * INTO task FROM core.tasks WHERE tenant_id = t AND task_id = p_task FOR UPDATE;
  IF task.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict', 'task version'); END IF;
  ok := (task.lifecycle = 'pending' AND target = 'ready' AND core.task_all_dependencies_satisfied(t, p_task))
    OR (task.lifecycle = 'ready' AND target IN ('running', 'cancelled'))
    OR (task.lifecycle IN ('running', 'waiting')
        AND target IN ('running', 'waiting', 'succeeded', 'failed', 'cancelled')
        AND target <> task.lifecycle);
  IF NOT coalesce(ok, false) THEN
    PERFORM core.fail_closed('invalid_transition', core.task_api_lifecycle(task.lifecycle));
  END IF;
  UPDATE core.tasks SET lifecycle = target, version = version + 1, updated_at = clock_timestamp(),
    settled_at = CASE WHEN target IN ('succeeded', 'failed', 'cancelled') THEN clock_timestamp() END
    WHERE tenant_id = t AND task_id = p_task RETURNING * INTO task;
  PERFORM core.record_work_event(t, 'task.transitioned',
    jsonb_build_object('taskId', p_task, 'lifecycle', p_lifecycle), task.case_id, p_task);
  PERFORM core.evaluate_dependency_successors(t, p_task, target);
  result := jsonb_build_object('taskId', p_task, 'lifecycle', p_lifecycle, 'version', task.version,
    'caseId', task.case_id);
  PERFORM core.finish_idempotency(t, actor, 'tasks.transition', k, 200, result, 'task', p_task);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_assign_task(p_id uuid, p_task uuid, p_principal uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c uuid; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'tasks.assign', k);
  result := core.claim_idempotency(t, actor, 'tasks.assign', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT case_id INTO c FROM core.tasks WHERE tenant_id = t AND task_id = p_task;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_owner(c, true);
  -- The assignee must be a principal of this tenant.
  IF p_principal IS NULL OR NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t
      AND m.principal_id = p_principal AND m.revoked_at IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'assignee');
  END IF;
  UPDATE core.task_assignments SET unassigned_at = clock_timestamp()
    WHERE tenant_id = t AND task_id = p_task AND unassigned_at IS NULL;
  INSERT INTO core.task_assignments (tenant_id, assignment_id, task_id, principal_id)
    VALUES (t, p_id, p_task, p_principal);
  PERFORM core.record_work_event(t, 'task.assigned',
    jsonb_build_object('taskId', p_task, 'principalId', p_principal), c, p_task);
  result := jsonb_build_object('assignmentId', p_id, 'taskId', p_task, 'principalId', p_principal);
  PERFORM core.finish_idempotency(t, actor, 'tasks.assign', k, 201, result, 'assignment', p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_add_task_dependency(p_id uuid, p_succ uuid, p_pred uuid, p_condition text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); succ core.tasks;
  pred core.tasks; cond text := coalesce(p_condition, 'terminal'); result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'tasks.depend', k);
  result := core.claim_idempotency(t, actor, 'tasks.depend', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF cond NOT IN ('completed', 'terminal') THEN PERFORM core.fail_closed('validation_failed', 'dependency condition'); END IF;
  SELECT * INTO succ FROM core.tasks WHERE tenant_id = t AND task_id = p_succ;
  SELECT * INTO pred FROM core.tasks WHERE tenant_id = t AND task_id = p_pred;
  IF succ.task_id IS NULL OR pred.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_owner(succ.case_id, true);
  IF succ.case_id IS DISTINCT FROM pred.case_id THEN
    PERFORM core.fail_closed('validation_failed', 'cross-case dependency');
  END IF;
  SELECT * INTO succ FROM core.tasks WHERE tenant_id = t AND task_id = p_succ FOR UPDATE;
  IF EXISTS (WITH RECURSIVE walk(id) AS (SELECT p_succ UNION SELECT d.successor_id
        FROM core.task_dependencies d JOIN walk ON d.predecessor_id = walk.id
        WHERE d.tenant_id = t AND d.case_id = succ.case_id)
      SELECT FROM walk WHERE id = p_pred) THEN
    PERFORM core.fail_closed('validation_failed', 'dependency cycle');
  END IF;
  INSERT INTO core.task_dependencies (tenant_id, dependency_id, case_id, predecessor_id, successor_id, condition_kind)
    VALUES (t, p_id, succ.case_id, p_pred, p_succ, cond);
  IF NOT core.dependency_condition_satisfied(pred.lifecycle, cond) AND succ.lifecycle = 'ready' THEN
    UPDATE core.tasks SET lifecycle = 'pending', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND task_id = p_succ;
  END IF;
  PERFORM core.record_work_event(t, 'task.dependency.added', jsonb_build_object('predecessorId', p_pred,
    'successorId', p_succ, 'condition', cond), succ.case_id, p_succ);
  PERFORM core.evaluate_dependency_successors(t, p_pred, pred.lifecycle);
  result := jsonb_build_object('dependencyId', p_id, 'predecessorId', p_pred, 'successorId', p_succ,
    'condition', cond);
  PERFORM core.finish_idempotency(t, actor, 'tasks.depend', k, 201, result, 'dependency', p_id);
  RETURN result;
END $$;

-- Waits and attention --------------------------------------------------------------------

CREATE FUNCTION core.cmd_create_wait(p_id uuid, p_case uuid, p_task uuid, p_kind text, p_due timestamptz,
  p_mandatory boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); w core.waits;
  kind text := CASE p_kind WHEN 'time' THEN 'timer' WHEN 'human' THEN 'human_decision'
    WHEN 'api' THEN 'signal' END;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'waits.create', k);
  result := core.claim_idempotency(t, actor, 'waits.create', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_case_owner(p_case, true);
  IF kind IS NULL THEN PERFORM core.fail_closed('validation_failed', 'wait kind'); END IF;
  IF kind = 'timer' AND p_due IS NULL THEN PERFORM core.fail_closed('validation_failed', 'dueAt required'); END IF;
  -- The task must belong to the authorized case.
  IF p_task IS NOT NULL AND NOT EXISTS (SELECT FROM core.tasks
      WHERE tenant_id = t AND task_id = p_task AND case_id = p_case) THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  INSERT INTO core.waits (tenant_id, wait_id, case_id, task_id, wait_kind, wake_at, mandatory)
    VALUES (t, p_id, p_case, p_task, kind, p_due, coalesce(p_mandatory, true)) RETURNING * INTO w;
  UPDATE core.cases SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND lifecycle IN ('open', 'in_progress');
  IF p_task IS NOT NULL THEN
    UPDATE core.tasks SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND task_id = p_task AND lifecycle = 'running';
  END IF;
  PERFORM core.record_work_event(t, 'wait.created', jsonb_build_object('waitId', p_id, 'kind', p_kind),
    p_case, p_task);
  result := core.wait_json(w);
  PERFORM core.finish_idempotency(t, actor, 'waits.create', k, 201, result, 'wait', p_id);
  RETURN result;
END $$;

-- A wait bound to a governance decision is settled only by that decision.
CREATE FUNCTION core.cmd_finish_wait(p_wait uuid, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); w core.waits; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'waits.finish', k);
  result := core.claim_idempotency(t, actor, 'waits.finish', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO w FROM core.waits WHERE tenant_id = t AND wait_id = p_wait;
  IF NOT FOUND OR w.case_id IS NULL THEN PERFORM core.fail_closed('not_found', 'wait'); END IF;
  PERFORM core.require_case_owner(w.case_id, true);
  IF EXISTS (SELECT FROM core.governance_decisions WHERE tenant_id = t AND wait_id = p_wait) THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound wait');
  END IF;
  SELECT * INTO w FROM core.waits WHERE tenant_id = t AND wait_id = p_wait FOR UPDATE;
  IF w.status <> 'waiting' THEN PERFORM core.fail_closed('invalid_transition', w.status); END IF;
  IF p_lifecycle IS NULL OR p_lifecycle NOT IN ('satisfied', 'expired', 'cancelled') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.waits SET status = p_lifecycle, version = version + 1, updated_at = clock_timestamp(),
    satisfied_at = CASE WHEN p_lifecycle = 'satisfied' THEN clock_timestamp() END
    WHERE tenant_id = t AND wait_id = p_wait RETURNING * INTO w;
  IF NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = t AND case_id = w.case_id AND status = 'waiting') THEN
    UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND case_id = w.case_id AND lifecycle = 'waiting';
  END IF;
  PERFORM core.record_work_event(t, 'wait.' || p_lifecycle, jsonb_build_object('waitId', p_wait),
    w.case_id, w.task_id);
  result := jsonb_build_object('waitId', p_wait, 'lifecycle', p_lifecycle, 'caseId', w.case_id,
    'kind', core.wait_api_kind(w.wait_kind), 'version', w.version);
  PERFORM core.finish_idempotency(t, actor, 'waits.finish', k, 200, result, 'wait', p_wait);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_request_attention(p_id uuid, p_case uuid, p_reason text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'attention.request', k);
  result := core.claim_idempotency(t, actor, 'attention.request', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_case_owner(p_case, true);
  IF coalesce(length(btrim(p_reason)), 0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed', 'reason');
  END IF;
  INSERT INTO core.attention_items (tenant_id, attention_id, case_id, category, summary)
    VALUES (t, p_id, p_case, 'case', btrim(p_reason));
  PERFORM core.record_work_event(t, 'attention.requested', jsonb_build_object('attentionId', p_id), p_case);
  result := jsonb_build_object('attentionId', p_id, 'caseId', p_case, 'reason', btrim(p_reason),
    'lifecycle', 'open', 'version', 1);
  PERFORM core.finish_idempotency(t, actor, 'attention.request', k, 201, result, 'attention', p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_resolve_attention(p_id uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  a core.attention_items; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'attention.resolve', k);
  result := core.claim_idempotency(t, actor, 'attention.resolve', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO a FROM core.attention_items WHERE tenant_id = t AND attention_id = p_id;
  IF NOT FOUND OR a.case_id IS NULL THEN PERFORM core.fail_closed('not_found', 'attention'); END IF;
  PERFORM core.require_case_owner(a.case_id, true);
  SELECT * INTO a FROM core.attention_items WHERE tenant_id = t AND attention_id = p_id FOR UPDATE;
  IF a.status NOT IN ('open', 'acknowledged') THEN PERFORM core.fail_closed('invalid_transition', a.status); END IF;
  UPDATE core.attention_items SET status = 'resolved', resolved_at = clock_timestamp(), version = version + 1,
    updated_at = clock_timestamp() WHERE tenant_id = t AND attention_id = p_id RETURNING * INTO a;
  PERFORM core.record_work_event(t, 'attention.resolved', jsonb_build_object('attentionId', p_id),
    a.case_id, a.task_id);
  result := jsonb_build_object('attentionId', p_id, 'lifecycle', 'resolved', 'caseId', a.case_id,
    'reason', a.summary, 'version', a.version);
  PERFORM core.finish_idempotency(t, actor, 'attention.resolve', k, 200, result, 'attention', p_id);
  RETURN result;
END $$;

-- Resume ---------------------------------------------------------------------------------

-- Continue the task's single parked leaf once no mandatory wait of the case, the task or
-- the run is pending. The continuation is a new ready row of the same lineage with the
-- next generation that carries the parked checkpoint (payload.resume); the parked row
-- closes as done. p_dispatch keeps the caller's signature: a dispatch is its queue row.
CREATE FUNCTION core.cmd_resume_task(p_item uuid, p_dispatch uuid, p_task uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); task core.tasks;
  c core.cases; prior core.queue; run core.runs; n integer; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t, actor, 'tasks.resume', k);
  result := core.claim_idempotency(t, actor, 'tasks.resume', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO task FROM core.tasks WHERE tenant_id = t AND task_id = p_task;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  c := core.require_case_owner(task.case_id, true);
  BEGIN
    SELECT * INTO task FROM core.tasks WHERE tenant_id = t AND task_id = p_task FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN PERFORM core.fail_closed('version_conflict', 'task changing');
  END;
  IF c.lifecycle NOT IN ('open', 'in_progress', 'waiting') OR task.lifecycle NOT IN ('ready', 'running', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal task parent');
  END IF;
  PERFORM core.expire_due_waits(t, task.case_id);
  SELECT count(*) INTO n FROM core.queue q WHERE q.tenant_id = t AND q.task_id = p_task AND q.state = 'parked'
    AND q.payload ? 'resume' AND NOT EXISTS (SELECT FROM core.queue s
      WHERE s.tenant_id = q.tenant_id AND s.parent_item_id = q.item_id);
  IF n = 0 THEN PERFORM core.fail_closed('validation_failed', 'resumable leaf'); END IF;
  IF n > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'resumable leaf'); END IF;
  BEGIN
    SELECT * INTO prior FROM core.queue q WHERE q.tenant_id = t AND q.task_id = p_task AND q.state = 'parked'
      AND q.payload ? 'resume' AND NOT EXISTS (SELECT FROM core.queue s
        WHERE s.tenant_id = q.tenant_id AND s.parent_item_id = q.item_id) FOR UPDATE NOWAIT;
    SELECT * INTO run FROM core.runs WHERE tenant_id = t AND run_id = prior.run_id FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN PERFORM core.fail_closed('version_conflict', 'work changing');
  END;
  IF prior.case_id IS DISTINCT FROM task.case_id OR prior.run_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'parked parent shape');
  END IF;
  IF run.lifecycle NOT IN ('queued', 'running', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal run parent');
  END IF;
  IF EXISTS (SELECT FROM core.waits w WHERE w.tenant_id = t AND w.status = 'waiting' AND w.mandatory
      AND ((w.case_id = task.case_id AND (w.task_id IS NULL OR w.task_id = p_task)) OR w.run_id = prior.run_id)) THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'mandatory wait pending');
  END IF;
  IF NOT EXISTS (SELECT FROM core.checkpoints cp JOIN core.work_attempts a USING (tenant_id, attempt_id)
      WHERE cp.tenant_id = t AND cp.checkpoint_id::text = prior.payload #>> '{resume,checkpointId}'
        AND cp.work_item_id = prior.item_id AND a.lifecycle = 'parked'
        AND cp.execution_id::text = prior.payload #>> '{resume,priorExecutionId}') THEN
    PERFORM core.fail_closed('validation_failed', 'park checkpoint binding');
  END IF;
  INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, task_id, run_id,
      parent_item_id, root_item_id, generation, priority, max_attempts, payload)
    VALUES (t, p_item, prior.definition_id, prior.installation_id, 'work', prior.case_id, prior.task_id,
      prior.run_id, prior.item_id, coalesce(prior.root_item_id, prior.item_id), prior.generation + 1,
      prior.priority, prior.max_attempts, prior.payload);
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
    WHERE tenant_id = t AND item_id = prior.item_id;
  UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND run_id = prior.run_id AND lifecycle = 'waiting';
  result := jsonb_strip_nulls(jsonb_build_object('taskId', p_task, 'caseId', prior.case_id,
    'runId', prior.run_id, 'itemId', p_item, 'generation', prior.generation + 1,
    'checkpointId', prior.payload #>> '{resume,checkpointId}',
    'priorExecutionId', prior.payload #>> '{resume,priorExecutionId}',
    'parentShape', 'run_plus_task', 'rootItemId', coalesce(prior.root_item_id, prior.item_id),
    'supersedesItemId', prior.item_id));
  PERFORM core.record_work_event(t, 'work.resumed', result, prior.case_id, p_task, prior.run_id, p_item);
  PERFORM core.finish_idempotency(t, actor, 'tasks.resume', k, 200, result, 'work', p_item);
  RETURN result;
END $$;

-- Runs -----------------------------------------------------------------------------------

-- Admit a query: a run for the named (or only) active installation with an active
-- deployment, and its root 'work' row on the queue carrying the input and context
-- commitments. With a case, the caller must own it and the task must be ready.
-- p_model_spend keeps the caller's signature; model spend is not admitted here (000700).
CREATE FUNCTION core.cmd_accept_query(
  p_run_id uuid,
  p_item_id uuid,
  p_input_artifact_id uuid,
  p_context_manifest_id uuid,
  p_input_sha256 text,
  p_input_text text,
  p_installation_id uuid,
  p_idempotency_key text,
  p_request_hash bytea,
  p_case_id uuid,
  p_task_id uuid,
  p_input_attachments jsonb,
  p_model_spend jsonb DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  result jsonb;
  inst core.agent_installations;
  installations integer;
  input_bytes bytea;
  input_sha bytea;
  input_media text;
  input_commitment jsonb;
  uploaded core.artifacts;
  snapshot_id uuid := gen_random_uuid();
  snapshot_artifact uuid := gen_random_uuid();
  snapshot_text text := '{"contextVersion":1,"items":[]}';
  snapshot_bytes bytea := convert_to('{"contextVersion":1,"items":[]}', 'UTF8');
  context jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.lock_request_key(t, actor, 'queries.accept', p_idempotency_key);
  replay := core.claim_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'case and task must be supplied together');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_writer(t, actor, p_case_id);
    PERFORM 1 FROM core.tasks WHERE tenant_id = t AND case_id = p_case_id AND task_id = p_task_id
      AND lifecycle = 'ready' FOR NO KEY UPDATE;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'ready case task'); END IF;
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;

  -- Route: the named active installation, or the tenant's only active one.
  IF p_installation_id IS NULL THEN
    SELECT count(*) INTO installations FROM core.agent_installations
     WHERE tenant_id = t AND lifecycle = 'active';
    IF installations <> 1 THEN PERFORM core.fail_closed('validation_failed', 'installationId required'); END IF;
    SELECT * INTO inst FROM core.agent_installations WHERE tenant_id = t AND lifecycle = 'active';
  ELSE
    SELECT * INTO inst FROM core.agent_installations
     WHERE tenant_id = t AND installation_id = p_installation_id AND lifecycle = 'active';
  END IF;
  IF inst.installation_id IS NULL THEN PERFORM core.fail_closed('not_found', 'active installation'); END IF;
  IF NOT EXISTS (SELECT FROM core.agent_deployments WHERE tenant_id = t
      AND installation_id = inst.installation_id AND lifecycle = 'active') THEN
    PERFORM core.fail_closed('not_found', 'active deployment');
  END IF;

  INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle)
  VALUES (t, p_run_id, p_case_id, p_task_id, inst.installation_id, inst.definition_id, inst.version_id,
          left(p_idempotency_key, 128), inst.config_fingerprint, 'queued');
  INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, task_id,
                          run_id, root_item_id)
  VALUES (t, p_item_id, inst.definition_id, inst.installation_id, 'work', p_case_id, p_task_id,
          p_run_id, p_item_id);

  -- Input commitment.
  IF p_input_text IS NOT NULL THEN
    input_bytes := convert_to(p_input_text, 'UTF8');
    IF octet_length(input_bytes) > 65536 THEN
      PERFORM core.fail_closed('validation_failed', 'input exceeds 65536 UTF-8 bytes');
    END IF;
    input_sha := sha256(input_bytes);
    IF p_input_sha256 IS NOT NULL AND lower(p_input_sha256) <> encode(input_sha, 'hex') THEN
      PERFORM core.fail_closed('validation_failed', 'input sha256 does not match text');
    END IF;
    BEGIN
      input_media := CASE WHEN jsonb_typeof(p_input_text::jsonb) = 'object'
                          THEN 'application/json' ELSE 'text/plain' END;
    EXCEPTION WHEN invalid_text_representation THEN
      input_media := 'text/plain';
    END;
    INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                                byte_size, media_type, storage_backend, storage_handle,
                                classification, status, metadata, created_by_principal_id,
                                finalized_at)
    VALUES (t, p_input_artifact_id, p_run_id, p_item_id, input_sha,
            octet_length(input_bytes), input_media, 'inline', 'inline:' || p_input_artifact_id,
            'internal', 'finalized',
            jsonb_build_object('purpose', 'query_input', 'inlineUtf8', p_input_text),
            actor, clock_timestamp());
    input_commitment := jsonb_build_object(
      'artifactId', p_input_artifact_id, 'sha256', encode(input_sha, 'hex'),
      'byteLength', octet_length(input_bytes), 'mediaType', input_media,
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'delivery', jsonb_build_object('inlineUtf8', p_input_text));
  ELSE
    PERFORM core.require_sha256(p_input_sha256);
    SELECT * INTO uploaded FROM core.artifacts
     WHERE tenant_id = t AND content_sha256 = decode(lower(p_input_sha256), 'hex')
       AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL
     ORDER BY finalized_at DESC LIMIT 1
     FOR UPDATE;
    IF uploaded.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'finalized input artifact'); END IF;
    UPDATE core.artifacts SET run_id = p_run_id, work_item_id = p_item_id
     WHERE tenant_id = t AND artifact_id = uploaded.artifact_id;
    input_commitment := jsonb_build_object(
      'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
      'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
      'classification', uploaded.classification, 'classificationRegistryVersion', 1,
      'delivery', jsonb_build_object('fetch', jsonb_build_object(
        'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
        'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
        'classification', uploaded.classification, 'classificationRegistryVersion', 1,
        'operationId', 'getClaimArtifactContent', 'authorization', 'attempt',
        'pathTemplate', '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content')));
  END IF;

  -- Compiled context: no items yet, delivered as the canonical empty snapshot.
  INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                              byte_size, media_type, storage_backend, storage_handle,
                              classification, status, metadata, created_by_principal_id,
                              finalized_at)
  VALUES (t, snapshot_artifact, p_run_id, p_item_id, sha256(snapshot_bytes),
          octet_length(snapshot_bytes), 'application/json', 'inline',
          'inline:' || snapshot_artifact, 'internal', 'finalized',
          jsonb_build_object('purpose', 'context_snapshot', 'inlineUtf8', snapshot_text,
                             'manifestId', p_context_manifest_id, 'snapshotId', snapshot_id),
          actor, clock_timestamp());
  context := jsonb_build_object(
    'manifest', jsonb_build_object(
      'manifestId', p_context_manifest_id, 'maxClassification', 'internal',
      'classificationRegistryVersion', 1, 'itemCount', 0, 'byteLength', 0,
      'items', '[]'::jsonb),
    'snapshot', jsonb_build_object(
      'artifactId', snapshot_artifact, 'sha256', encode(sha256(snapshot_bytes), 'hex'),
      'byteLength', octet_length(snapshot_bytes), 'mediaType', 'application/json',
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'snapshotId', snapshot_id, 'manifestId', p_context_manifest_id,
      'provenance', jsonb_build_object(
        'compilerVersion', 1,
        'configurationDigest', encode(sha256(convert_to(inst.config_fingerprint::text, 'UTF8')), 'hex'),
        'redactionPolicyVersion', 1),
      'delivery', jsonb_build_object('inlineUtf8', snapshot_text),
      'itemVersions', '[]'::jsonb));

  UPDATE core.runs SET input = jsonb_build_object(
      'artifactId', input_commitment->'artifactId', 'sha256', input_commitment->'sha256',
      'byteLength', input_commitment->'byteLength', 'mediaType', input_commitment->'mediaType')
   WHERE tenant_id = t AND run_id = p_run_id;
  UPDATE core.queue SET payload = jsonb_build_object('input', input_commitment, 'context', context,
      'release', core.claim_release_compatibility())
   WHERE tenant_id = t AND item_id = p_item_id;
  PERFORM core.record_work_event(t, 'run.accepted', jsonb_build_object(
    'runId', p_run_id, 'itemId', p_item_id, 'installationId', inst.installation_id),
    p_case_id, p_task_id, p_run_id, p_item_id);

  result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1,
    'parentShape', CASE WHEN p_task_id IS NULL THEN 'run' ELSE 'run_plus_task' END,
    'itemId', p_item_id, 'rootItemId', p_item_id,
    'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id,
      'events', '/v1/runs/' || p_run_id || '/events',
      'result', '/v1/runs/' || p_run_id || '/result'));
  PERFORM core.finish_idempotency(t, actor, 'queries.accept', p_idempotency_key, 202, result, 'run', p_run_id);
  RETURN result;
END $$;

-- Cancel a run the caller submitted. Its unfinished queue rows close as done, their live
-- attempts and executions as cancelled.
CREATE FUNCTION core.cmd_cancel_run(p_run uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); r core.runs; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR p_run IS NULL OR NOT core.run_permitted(t, actor, p_run) THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  PERFORM core.lock_request_key(t, actor, 'runs.cancel', k);
  result := core.claim_idempotency(t, actor, 'runs.cancel', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO r FROM core.runs WHERE tenant_id = t AND run_id = p_run FOR UPDATE;
  IF p_version IS DISTINCT FROM r.version THEN PERFORM core.fail_closed('version_conflict', 'run version'); END IF;
  IF r.lifecycle IN ('succeeded', 'failed', 'cancelled') THEN PERFORM core.fail_closed('invalid_transition', r.lifecycle); END IF;
  UPDATE core.executions e SET status = 'cancelled', finished_at = clock_timestamp()
    WHERE e.tenant_id = t AND e.run_id = p_run AND e.status = 'running';
  UPDATE core.work_attempts a SET lifecycle = 'cancelled', finished_at = clock_timestamp()
    WHERE a.tenant_id = t AND a.run_id = p_run AND a.lifecycle = 'active';
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
    WHERE tenant_id = t AND run_id = p_run AND state IN ('ready', 'claimed', 'held', 'parked');
  UPDATE core.runs SET lifecycle = 'cancelled', finished_at = clock_timestamp(), version = version + 1,
    updated_at = clock_timestamp() WHERE tenant_id = t AND run_id = p_run RETURNING * INTO r;
  PERFORM core.record_work_event(t, 'run.cancelled', jsonb_build_object('runId', p_run), r.case_id, r.task_id, p_run);
  result := jsonb_build_object('runId', p_run, 'lifecycle', 'cancelled', 'version', r.version,
    'installationId', r.installation_id, 'versionId', r.version_id);
  PERFORM core.finish_idempotency(t, actor, 'runs.cancel', k, 200, result, 'run', p_run);
  RETURN result;
END $$;

-- Read models ----------------------------------------------------------------------------

-- Timeline over core.events. Tenant scope needs tenant_admin; case and task scope need the
-- case owner; run and execution scope need the run's submitter.
CREATE FUNCTION core.cmd_get_authorized_timeline(p_kind text, p_scope uuid, p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  lim integer := LEAST(GREATEST(coalesce(p_limit, 4096), 1), 4096); after_seq bigint := 0;
  scope_id uuid := p_scope; c uuid; run uuid; items jsonb; fetched integer; last_seq bigint;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_purpose IS NOT NULL AND p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed', 'purpose');
  END IF;
  IF p_after IS NOT NULL AND p_after <> '' THEN
    IF p_after !~ '^[0-9]{1,18}$' THEN PERFORM core.fail_closed('validation_failed', 'after'); END IF;
    after_seq := p_after::bigint;
  END IF;
  IF p_kind = 'tenant' THEN
    IF p_scope IS NOT NULL AND p_scope IS DISTINCT FROM t THEN PERFORM core.fail_closed('not_found', 'tenant'); END IF;
    IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
        AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
      PERFORM core.fail_closed('not_found', 'tenant');
    END IF;
    scope_id := t;
  ELSIF p_kind = 'case' THEN
    PERFORM core.require_case_owner(p_scope);
  ELSIF p_kind = 'task' THEN
    SELECT case_id INTO c FROM core.tasks WHERE tenant_id = t AND task_id = p_scope;
    IF c IS NULL OR NOT EXISTS (SELECT FROM core.cases WHERE tenant_id = t AND case_id = c
        AND owner_principal_id = actor) THEN
      PERFORM core.fail_closed('not_found', 'task');
    END IF;
  ELSIF p_kind = 'run' THEN
    IF t IS NULL OR p_scope IS NULL OR NOT core.run_permitted(t, actor, p_scope) THEN
      PERFORM core.fail_closed('not_found', 'run');
    END IF;
  ELSIF p_kind = 'execution' THEN
    SELECT run_id INTO run FROM core.executions WHERE tenant_id = t AND execution_id = p_scope;
    IF run IS NULL OR NOT core.run_permitted(t, actor, run) THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
  ELSE
    PERFORM core.fail_closed('validation_failed', 'timeline scope');
  END IF;
  SELECT coalesce(jsonb_agg(item ORDER BY seq) FILTER (WHERE rn <= lim), '[]'::jsonb), count(*),
         max(seq) FILTER (WHERE rn <= lim) INTO items, fetched, last_seq
    FROM (SELECT e.seq, row_number() OVER (ORDER BY e.seq) rn, jsonb_build_object('eventId', e.event_id,
        'typeKey', e.event_type, 'typeVersion', 1,
        'occurredAt', to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'classification', 'internal', 'classificationRegistryVersion', 1, 'retentionRegistryVersion', 1,
        'retentionProfileVersion', 1, 'payload', e.payload, 'objectLinks', '[]'::jsonb,
        'streamKey', CASE p_kind WHEN 'tenant' THEN 'tenant-audit' ELSE p_kind || ':' || p_scope::text END,
        'position', e.seq, 'redaction', jsonb_build_object('policyVersion', 1, 'payloadRedacted', false,
          'linksRedacted', false, 'payloadArtifactRedacted', false,
          'digest', encode(e.payload_sha256, 'hex'))) item
      FROM core.events e WHERE e.tenant_id = t AND e.seq > after_seq AND (p_kind = 'tenant'
        OR (p_kind = 'case' AND (e.case_id = p_scope OR (e.case_id IS NULL AND e.payload->>'caseId' = p_scope::text)))
        OR (p_kind = 'task' AND (e.task_id = p_scope OR (e.task_id IS NULL AND e.payload->>'taskId' = p_scope::text)))
        OR (p_kind = 'run' AND (e.run_id = p_scope OR (e.run_id IS NULL AND e.payload->>'runId' = p_scope::text)))
        OR (p_kind = 'execution' AND (e.execution_id = p_scope OR e.payload->>'executionId' = p_scope::text)))
      ORDER BY e.seq LIMIT lim + 1) page;
  RETURN jsonb_strip_nulls(jsonb_build_object('scopeKind', p_kind, 'scopeId', scope_id,
    'redactionPolicyVersion', 1, 'items', items,
    'after', CASE WHEN fetched > lim THEN last_seq::text END));
END $$;

-- Case graph: owner, intakes, tasks, the owner's runs, waits and actions of the case.
CREATE FUNCTION core.cmd_get_case_graph(p_case uuid, p_limit integer DEFAULT NULL, p_after text DEFAULT NULL,
  p_edge_limit integer DEFAULT NULL, p_edge_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  lim integer := LEAST(GREATEST(coalesce(p_limit, 100), 1), 4096);
  elim integer := LEAST(GREATEST(coalesce(p_edge_limit, p_limit, 100), 1), 4096);
  nodes jsonb; edges jsonb; fetched integer; cursor_key text; efetched integer; ecursor text;
  root text := 'case:' || p_case::text;
BEGIN
  c := core.require_case_owner(p_case);
  IF p_after IS NOT NULL AND (char_length(p_after) > 512
      OR (p_after <> 'end' AND p_after !~ '^[a-z_]+:[0-9a-f-]{36}$')) THEN
    PERFORM core.fail_closed('validation_failed', 'after');
  END IF;
  IF p_edge_after IS NOT NULL AND (char_length(p_edge_after) > 512
      OR (p_edge_after <> 'end' AND p_edge_after !~ '^[a-z_-]+:[0-9a-f-]{36}$')) THEN
    PERFORM core.fail_closed('validation_failed', 'edge after');
  END IF;
  IF p_purpose IS NOT NULL AND p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed', 'purpose');
  END IF;
  WITH all_nodes(node, edge) AS (
    SELECT jsonb_build_object('nodeId', 'participant:' || c.owner_principal_id, 'kind', 'participant',
        'refId', c.owner_principal_id, 'summary', 'owner'),
      jsonb_build_object('edgeId', 'participant:' || c.owner_principal_id, 'fromNodeId', root,
        'toNodeId', 'participant:' || c.owner_principal_id, 'kind', 'participates')
    UNION ALL SELECT jsonb_build_object('nodeId', 'intake:' || i.intake_id, 'kind', 'intake', 'refId', i.intake_id,
        'summary', i.source_kind, 'lifecycle', i.status),
      jsonb_build_object('edgeId', 'intake:' || i.intake_id, 'fromNodeId', root,
        'toNodeId', 'intake:' || i.intake_id, 'kind', 'resolved_from')
      FROM core.case_intakes i WHERE i.tenant_id = t AND i.case_id = p_case
    UNION ALL SELECT jsonb_build_object('nodeId', 'task:' || x.task_id, 'kind', 'task', 'refId', x.task_id,
        'summary', x.title, 'lifecycle', core.task_api_lifecycle(x.lifecycle), 'version', x.version),
      jsonb_build_object('edgeId', 'task:' || x.task_id, 'fromNodeId', root,
        'toNodeId', 'task:' || x.task_id, 'kind', 'contains')
      FROM core.tasks x WHERE x.tenant_id = t AND x.case_id = p_case
    UNION ALL SELECT jsonb_build_object('nodeId', 'run:' || r.run_id, 'kind', 'run', 'refId', r.run_id,
        'summary', r.lifecycle, 'lifecycle', r.lifecycle, 'version', r.version),
      jsonb_build_object('edgeId', 'run:' || r.run_id, 'fromNodeId', root,
        'toNodeId', 'run:' || r.run_id, 'kind', 'work_run')
      FROM core.runs r WHERE r.tenant_id = t AND (r.case_id = p_case OR EXISTS (SELECT FROM core.queue q
          WHERE q.tenant_id = t AND q.run_id = r.run_id AND q.case_id = p_case))
        AND core.run_permitted(t, actor, r.run_id)
    UNION ALL SELECT jsonb_build_object('nodeId', 'wait:' || w.wait_id, 'kind', 'wait', 'refId', w.wait_id,
        'summary', core.wait_api_kind(w.wait_kind),
        'lifecycle', CASE w.status WHEN 'waiting' THEN 'pending' ELSE w.status END, 'version', w.version),
      jsonb_build_object('edgeId', 'wait:' || w.wait_id,
        'fromNodeId', CASE WHEN w.task_id IS NULL THEN root ELSE 'task:' || w.task_id END,
        'toNodeId', 'wait:' || w.wait_id, 'kind', 'waits_on')
      FROM core.waits w WHERE w.tenant_id = t AND w.case_id = p_case
    UNION ALL SELECT jsonb_build_object('nodeId', 'action:' || a.action_id, 'kind', 'action', 'refId', a.action_id,
        'summary', a.action_type, 'lifecycle', a.lifecycle, 'version', a.version),
      jsonb_build_object('edgeId', 'action:' || a.action_id, 'fromNodeId', root,
        'toNodeId', 'action:' || a.action_id, 'kind', 'action')
      FROM core.actions a WHERE a.tenant_id = t AND a.case_id = p_case),
  unique_nodes AS (SELECT DISTINCT ON (node->>'nodeId') node, node->>'nodeId' k FROM all_nodes
      ORDER BY node->>'nodeId', node::text),
  unique_edges AS (SELECT DISTINCT ON (edge->>'edgeId') edge, edge->>'edgeId' k FROM all_nodes
      ORDER BY edge->>'edgeId', edge::text),
  node_page AS (SELECT node, k, row_number() OVER (ORDER BY k) rn FROM unique_nodes
      WHERE p_after IS DISTINCT FROM 'end' AND (p_after IS NULL OR k > p_after)),
  edge_page AS (SELECT edge, k, row_number() OVER (ORDER BY k) rn FROM unique_edges
      WHERE p_edge_after IS DISTINCT FROM 'end' AND (p_edge_after IS NULL OR k > p_edge_after))
  SELECT coalesce((SELECT jsonb_agg(node ORDER BY k) FROM node_page WHERE rn <= lim), '[]'::jsonb),
    coalesce((SELECT jsonb_agg(edge ORDER BY k) FROM edge_page WHERE rn <= elim), '[]'::jsonb),
    (SELECT count(*) FROM node_page), (SELECT max(k) FROM node_page WHERE rn <= lim),
    (SELECT count(*) FROM edge_page), (SELECT max(k) FROM edge_page WHERE rn <= elim)
    INTO nodes, edges, fetched, cursor_key, efetched, ecursor;
  RETURN jsonb_strip_nulls(jsonb_build_object('caseId', p_case, 'case', core.case_json(c),
    'redactionPolicyVersion', 1, 'nodes', nodes, 'edges', edges,
    'after', CASE WHEN fetched > lim THEN cursor_key WHEN efetched > elim THEN 'end' END,
    'edgeAfter', CASE WHEN efetched > elim THEN ecursor WHEN fetched > lim THEN 'end' END));
END $$;

-- Dead letter ----------------------------------------------------------------------------

-- GET /v1/queue/dead?definition_id=: the undiscarded dead rows of the caller's tenant,
-- newest first. A tenant administrator or a platform operator only.
CREATE FUNCTION core.cmd_list_dead_queue_items(p_definition uuid DEFAULT NULL, p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.require_queue_admin();
  lim integer := LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000); items jsonb;
BEGIN
  IF p_after IS NOT NULL AND p_after !~ '^[0-9a-f-]{36}$' THEN
    PERFORM core.fail_closed('validation_failed', 'queue cursor');
  END IF;
  SELECT coalesce(jsonb_agg(core.queue_item_json(q) ORDER BY q.item_id DESC), '[]'::jsonb) INTO items
    FROM (SELECT * FROM core.queue v
      WHERE (t IS NULL OR v.tenant_id = t) AND v.state = 'dead' AND v.discarded_at IS NULL
        AND (p_definition IS NULL OR v.definition_id = p_definition)
        AND (p_after IS NULL OR v.item_id < p_after::uuid)
      ORDER BY v.item_id DESC LIMIT lim) q;
  RETURN jsonb_strip_nulls(jsonb_build_object('items', items,
    'after', CASE WHEN jsonb_array_length(items) = lim THEN items->(lim - 1)->>'itemId' END));
END $$;

-- Locks an undiscarded dead row the caller may administer.
CREATE FUNCTION core.lock_dead_queue_item(p_item uuid, p_reason text) RETURNS core.queue
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE t uuid := core.require_queue_admin(); q core.queue;
BEGIN
  IF coalesce(char_length(btrim(p_reason)), 0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed', 'reason');
  END IF;
  SELECT * INTO q FROM core.queue WHERE (t IS NULL OR tenant_id = t) AND item_id = p_item
    AND state = 'dead' AND discarded_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'dead queue item'); END IF;
  RETURN q;
END $$;

-- POST /v1/queue/dead/{itemId}/redrive: the row returns to ready with a new generation and
-- attempt_count 0, audited as a queue.redriven event. A failed task whose only dead work
-- this was runs again, and the attention raised for the dead row closes as redriven.
CREATE FUNCTION core.cmd_redrive_queue_item(p_item uuid, p_reason text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE actor uuid := core.current_principal_id(); q core.queue; result jsonb;
  -- A platform operator acts in the row's tenant.
  it uuid := coalesce(core.current_tenant_id(), (SELECT tenant_id FROM core.queue WHERE item_id = p_item LIMIT 1));
BEGIN
  IF it IS NULL THEN PERFORM core.fail_closed('not_found', 'dead queue item'); END IF;
  PERFORM core.lock_request_key(it, actor, 'queue.redrive', k);
  result := core.claim_idempotency(it, actor, 'queue.redrive', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  q := core.lock_dead_queue_item(p_item, p_reason);
  UPDATE core.queue SET state = 'ready', generation = generation + 1, attempt_count = 0,
      dead_reason = NULL, dead_at = NULL, available_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE tenant_id = q.tenant_id AND item_id = p_item RETURNING * INTO q;
  IF q.case_id IS NOT NULL THEN
    UPDATE core.attention_items SET status = 'resolved', resolved_at = clock_timestamp(),
        version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = q.tenant_id AND attention_id = q.item_id AND status IN ('open', 'acknowledged');
  END IF;
  IF q.task_id IS NOT NULL THEN
    UPDATE core.tasks x SET lifecycle = 'running', settled_at = NULL, version = x.version + 1,
        updated_at = clock_timestamp()
      WHERE x.tenant_id = q.tenant_id AND x.task_id = q.task_id AND x.lifecycle = 'failed'
        AND NOT EXISTS (SELECT FROM core.queue l WHERE l.tenant_id = x.tenant_id AND l.task_id = x.task_id
          AND l.item_id <> q.item_id AND l.state = 'dead' AND l.discarded_at IS NULL);
  END IF;
  result := core.queue_item_json(q);
  PERFORM core.record_work_event(q.tenant_id, 'queue.redriven', jsonb_build_object('itemId', q.item_id,
    'generation', q.generation, 'reason', btrim(p_reason), 'definitionId', q.definition_id),
    q.case_id, q.task_id, q.run_id, q.item_id);
  PERFORM core.finish_idempotency(it, actor, 'queue.redrive', k, 200, result,
    'queue_item', q.item_id);
  RETURN result;
END $$;

-- POST /v1/queue/dead/{itemId}/discard: closes a dead row for good, audited as a
-- queue.discarded event. Retention removes it after the window.
CREATE FUNCTION core.cmd_discard_queue_item(p_item uuid, p_reason text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE actor uuid := core.current_principal_id(); q core.queue; result jsonb;
  -- A platform operator acts in the row's tenant.
  it uuid := coalesce(core.current_tenant_id(), (SELECT tenant_id FROM core.queue WHERE item_id = p_item LIMIT 1));
BEGIN
  IF it IS NULL THEN PERFORM core.fail_closed('not_found', 'dead queue item'); END IF;
  PERFORM core.lock_request_key(it, actor, 'queue.discard', k);
  result := core.claim_idempotency(it, actor, 'queue.discard', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  q := core.lock_dead_queue_item(p_item, p_reason);
  UPDATE core.queue SET discarded_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE tenant_id = q.tenant_id AND item_id = p_item RETURNING * INTO q;
  result := core.queue_item_json(q);
  PERFORM core.record_work_event(q.tenant_id, 'queue.discarded', jsonb_build_object('itemId', q.item_id,
    'generation', q.generation, 'reason', btrim(p_reason), 'deadReason', q.dead_reason,
    'definitionId', q.definition_id), q.case_id, q.task_id, q.run_id, q.item_id);
  PERFORM core.finish_idempotency(it, actor, 'queue.discard', k, 200, result,
    'queue_item', q.item_id);
  RETURN result;
END $$;

-- Ownership and grants -------------------------------------------------------------------

DO $$
DECLARE f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY[
      'core.lock_request_key(uuid,uuid,text,text)', 'core.task_api_lifecycle(text)',
      'core.task_store_lifecycle(text)', 'core.wait_api_kind(text)', 'core.case_json(core.cases)',
      'core.wait_json(core.waits)', 'core.queue_item_json(core.queue)',
      'core.record_work_event(uuid,text,jsonb,uuid,uuid,uuid,uuid)',
      'core.require_case_owner(uuid,boolean)', 'core.require_case_writer(uuid,uuid,uuid)',
      'core.run_permitted(uuid,uuid,uuid)', 'core.require_queue_admin()',
      'core.completion_unmet(uuid,uuid)', 'core.expire_due_waits(uuid,uuid)',
      'core.dependency_condition_satisfied(text,text)', 'core.task_all_dependencies_satisfied(uuid,uuid)',
      'core.evaluate_dependency_successors(uuid,uuid,text)', 'core.lock_dead_queue_item(uuid,text)',
      'core.cmd_create_case(uuid,text,text,bytea)', 'core.cmd_get_case(uuid)',
      'core.cmd_transition_case(uuid,bigint,text,text,bytea)', 'core.cmd_complete_case(uuid,bigint,text,bytea)',
      'core.cmd_cancel_case(uuid,bigint,text,bytea)', 'core.cmd_reopen_case(uuid,bigint,text,bytea)',
      'core.cmd_create_task(uuid,uuid,text,boolean,text,bytea)',
      'core.cmd_transition_task(uuid,bigint,text,text,bytea)', 'core.cmd_assign_task(uuid,uuid,uuid,text,bytea)',
      'core.cmd_add_task_dependency(uuid,uuid,uuid,text,text,bytea)',
      'core.cmd_create_wait(uuid,uuid,uuid,text,timestamptz,boolean,text,bytea)',
      'core.cmd_finish_wait(uuid,text,text,bytea)', 'core.cmd_request_attention(uuid,uuid,text,text,bytea)',
      'core.cmd_resolve_attention(uuid,text,bytea)', 'core.cmd_resume_task(uuid,uuid,uuid,text,bytea)',
      'core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)',
      'core.cmd_cancel_run(uuid,bigint,text,bytea)',
      'core.cmd_get_authorized_timeline(text,uuid,integer,text,text)',
      'core.cmd_get_case_graph(uuid,integer,text,integer,text,text)',
      'core.cmd_list_dead_queue_items(uuid,integer,text)',
      'core.cmd_redrive_queue_item(uuid,text,text,bytea)', 'core.cmd_discard_queue_item(uuid,text,text,bytea)'
    ]::regprocedure[] LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;

-- Commands are executable by the API role only; helpers stay private.
GRANT EXECUTE ON FUNCTION
  core.cmd_create_case(uuid,text,text,bytea), core.cmd_get_case(uuid),
  core.cmd_transition_case(uuid,bigint,text,text,bytea), core.cmd_complete_case(uuid,bigint,text,bytea),
  core.cmd_cancel_case(uuid,bigint,text,bytea), core.cmd_reopen_case(uuid,bigint,text,bytea),
  core.cmd_create_task(uuid,uuid,text,boolean,text,bytea),
  core.cmd_transition_task(uuid,bigint,text,text,bytea), core.cmd_assign_task(uuid,uuid,uuid,text,bytea),
  core.cmd_add_task_dependency(uuid,uuid,uuid,text,text,bytea),
  core.cmd_create_wait(uuid,uuid,uuid,text,timestamptz,boolean,text,bytea),
  core.cmd_finish_wait(uuid,text,text,bytea), core.cmd_request_attention(uuid,uuid,text,text,bytea),
  core.cmd_resolve_attention(uuid,text,bytea), core.cmd_resume_task(uuid,uuid,uuid,text,bytea),
  core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb),
  core.cmd_cancel_run(uuid,bigint,text,bytea),
  core.cmd_get_authorized_timeline(text,uuid,integer,text,text),
  core.cmd_get_case_graph(uuid,integer,text,integer,text,text),
  core.cmd_list_dead_queue_items(uuid,integer,text),
  core.cmd_redrive_queue_item(uuid,text,text,bytea), core.cmd_discard_queue_item(uuid,text,text,bytea)
  TO agentdb_api;
