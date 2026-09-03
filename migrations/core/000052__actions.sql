-- Intent-before-effect actions with stable provider-operation identity.

CREATE TABLE core.actions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  action_id uuid NOT NULL,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  case_id uuid,
  execution_id uuid,
  provider text NOT NULL,
  credential_account text NOT NULL,
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  compensates_action_id uuid,
  current_attempt_id uuid,
  risk_class text NOT NULL DEFAULT 'low',
  requires_approval boolean NOT NULL DEFAULT false,
  input_sha256 bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, action_id),
  CONSTRAINT actions_lifecycle_check CHECK (lifecycle IN (
    'prepared', 'awaiting_approval', 'approved', 'rejected', 'cancelled',
    'dispatching', 'succeeded', 'failed', 'unknown',
    'reconciliation_required', 'retry_authorized'
  )),
  CONSTRAINT actions_version_check CHECK (version >= 1),
  CONSTRAINT actions_provider_check CHECK (char_length(provider) BETWEEN 1 AND 64),
  CONSTRAINT actions_account_check CHECK (char_length(credential_account) BETWEEN 1 AND 128),
  CONSTRAINT actions_operation_check CHECK (char_length(operation) BETWEEN 1 AND 64),
  CONSTRAINT actions_key_check CHECK (char_length(idempotency_key) BETWEEN 1 AND 256),
  CONSTRAINT actions_risk_check CHECK (risk_class IN ('low', 'medium', 'high')),
  CONSTRAINT actions_sha256_check CHECK (octet_length(input_sha256) = 32),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.objects (tenant_id, object_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE UNIQUE INDEX actions_provider_operation_uidx
  ON core.actions (tenant_id, provider, credential_account, operation, idempotency_key);
CREATE INDEX actions_tenant_id_idx ON core.actions (tenant_id);
CREATE INDEX actions_case_idx ON core.actions (tenant_id, case_id)
  WHERE case_id IS NOT NULL;
ALTER TABLE core.actions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.actions FROM PUBLIC;
GRANT SELECT ON TABLE core.actions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.action_intents (
  tenant_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  action_id uuid NOT NULL,
  input_sha256 bytea NOT NULL,
  adapter_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, intent_id),
  CONSTRAINT action_intents_sha256_check CHECK (octet_length(input_sha256) = 32),
  CONSTRAINT action_intents_adapter_check CHECK (char_length(adapter_id) BETWEEN 1 AND 128),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id)
);
CREATE UNIQUE INDEX action_intents_action_uidx ON core.action_intents (tenant_id, action_id);
CREATE INDEX action_intents_tenant_id_idx ON core.action_intents (tenant_id);
ALTER TABLE core.action_intents OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_intents FROM PUBLIC;
GRANT SELECT ON TABLE core.action_intents TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.action_attempts (
  tenant_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  action_id uuid NOT NULL,
  kind text NOT NULL,
  generation integer NOT NULL,
  lifecycle text NOT NULL,
  outcome text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  PRIMARY KEY (tenant_id, attempt_id),
  CONSTRAINT action_attempts_kind_check CHECK (kind IN ('dispatch', 'reconciliation')),
  CONSTRAINT action_attempts_generation_check CHECK (generation >= 1),
  CONSTRAINT action_attempts_lifecycle_check
    CHECK (lifecycle IN ('active', 'succeeded', 'failed', 'superseded')),
  CONSTRAINT action_attempts_outcome_check
    CHECK (outcome IS NULL OR outcome IN ('applied', 'not_applied', 'unknown')),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id)
);
CREATE UNIQUE INDEX action_attempts_fence_uidx
  ON core.action_attempts (tenant_id, action_id, kind, generation);
CREATE INDEX action_attempts_tenant_id_idx ON core.action_attempts (tenant_id);
ALTER TABLE core.action_attempts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_attempts FROM PUBLIC;
GRANT SELECT ON TABLE core.action_attempts TO agentdb_api, agentdb_coordinator;

ALTER TABLE core.actions
  ADD CONSTRAINT actions_current_attempt_fk
  FOREIGN KEY (tenant_id, current_attempt_id)
  REFERENCES core.action_attempts (tenant_id, attempt_id);
