-- Durable waits, operator attention, and one wakeup timer per wait.

CREATE TABLE core.waits (
  tenant_id uuid NOT NULL,
  wait_id uuid NOT NULL,
  case_id uuid NOT NULL,
  task_id uuid,
  kind text NOT NULL,
  due_at timestamptz,
  mandatory boolean NOT NULL DEFAULT true,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, wait_id),
  CONSTRAINT waits_kind_check CHECK (kind IN ('time', 'human', 'api')),
  CONSTRAINT waits_lifecycle_check
    CHECK (lifecycle IN ('pending', 'satisfied', 'expired', 'cancelled')),
  CONSTRAINT waits_time_due_check CHECK (kind <> 'time' OR due_at IS NOT NULL),
  CONSTRAINT waits_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id)
);
CREATE INDEX waits_tenant_id_idx ON core.waits (tenant_id);
CREATE INDEX waits_case_idx ON core.waits (tenant_id, case_id);
ALTER TABLE core.waits OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.waits FROM PUBLIC;
GRANT SELECT ON TABLE core.waits TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.attention_items (
  tenant_id uuid NOT NULL,
  attention_id uuid NOT NULL,
  case_id uuid NOT NULL,
  reason text NOT NULL,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, attention_id),
  CONSTRAINT attention_reason_check CHECK (char_length(reason) BETWEEN 1 AND 512),
  CONSTRAINT attention_lifecycle_check CHECK (lifecycle IN ('open', 'resolved')),
  CONSTRAINT attention_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE INDEX attention_items_tenant_id_idx ON core.attention_items (tenant_id);
ALTER TABLE core.attention_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.attention_items FROM PUBLIC;
GRANT SELECT ON TABLE core.attention_items TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.timers (
  tenant_id uuid NOT NULL,
  timer_id uuid NOT NULL,
  wait_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  fired_at timestamptz,
  lifecycle text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, timer_id),
  CONSTRAINT timers_lifecycle_check CHECK (lifecycle IN ('scheduled', 'fired', 'cancelled')),
  FOREIGN KEY (tenant_id, wait_id) REFERENCES core.waits (tenant_id, wait_id)
);
CREATE UNIQUE INDEX timers_wait_uidx ON core.timers (tenant_id, wait_id);
CREATE INDEX timers_tenant_id_idx ON core.timers (tenant_id);
ALTER TABLE core.timers OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.timers FROM PUBLIC;
GRANT SELECT ON TABLE core.timers TO agentdb_api, agentdb_coordinator;
