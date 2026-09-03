-- Durable tasks, assignment history, and cycle-checked dependency edges.

CREATE TABLE core.tasks (
  tenant_id uuid NOT NULL,
  task_id uuid NOT NULL,
  case_id uuid NOT NULL,
  title text NOT NULL,
  required boolean NOT NULL DEFAULT true,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, task_id),
  CONSTRAINT tasks_title_check CHECK (char_length(title) BETWEEN 1 AND 256),
  CONSTRAINT tasks_lifecycle_check
    CHECK (lifecycle IN (
      'blocked', 'ready', 'in_progress', 'waiting', 'completed', 'failed', 'cancelled'
    )),
  CONSTRAINT tasks_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.objects (tenant_id, object_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE INDEX tasks_tenant_id_idx ON core.tasks (tenant_id);
CREATE INDEX tasks_case_idx ON core.tasks (tenant_id, case_id);
ALTER TABLE core.tasks OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tasks FROM PUBLIC;
GRANT SELECT ON TABLE core.tasks TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.task_assignments (
  tenant_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  task_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  unassigned_at timestamptz,
  PRIMARY KEY (tenant_id, assignment_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id)
);
CREATE INDEX task_assignments_tenant_id_idx ON core.task_assignments (tenant_id);
ALTER TABLE core.task_assignments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.task_assignments FROM PUBLIC;
GRANT SELECT ON TABLE core.task_assignments TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.task_dependencies (
  tenant_id uuid NOT NULL,
  dependency_id uuid NOT NULL,
  case_id uuid NOT NULL,
  predecessor_id uuid NOT NULL,
  successor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, dependency_id),
  CONSTRAINT task_dependencies_distinct_check CHECK (predecessor_id <> successor_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, predecessor_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, successor_id) REFERENCES core.tasks (tenant_id, task_id)
);
CREATE UNIQUE INDEX task_dependencies_edge_uidx
  ON core.task_dependencies (tenant_id, predecessor_id, successor_id);
CREATE INDEX task_dependencies_tenant_id_idx ON core.task_dependencies (tenant_id);
ALTER TABLE core.task_dependencies OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.task_dependencies FROM PUBLIC;
GRANT SELECT ON TABLE core.task_dependencies TO agentdb_api, agentdb_coordinator;
