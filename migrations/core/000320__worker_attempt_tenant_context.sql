-- A worker request that carries an attempt token is bound to that attempt's tenant.
--
-- Pool workers are shared: one worker principal claims attempts of every tenant whose
-- deployment routes to its pool, and core.begin_request gives each worker request a
-- context without a tenant (000291). Each worker command found its tenant itself, from
-- the attempt or execution it was handed, and only some of them also compared that
-- attempt with the one the API edge had verified against the attempt token
-- (request_contexts.attempt_id). cmd_record_evidence, cmd_create_checkpoint,
-- cmd_start_execution, cmd_finish_execution, the heartbeat, park, complete and fail
-- commands, cmd_request_human_decision, cmd_settle_processing_attempt and the worker
-- branch of cmd_prepare_action trusted the edge for that. Helpers that read the tenant
-- from the context, such as core.lock_action, searched every tenant when it was NULL.
--
-- Now the API calls core.bind_worker_attempt(attempt, token) right after begin_request
-- for every worker request that carries an attempt token. It checks the token and the
-- worker like core.verify_attempt_credential, requires the attempt's tenant to be
-- active and writes the attempt's tenant into the context: tenant_id, which row-level
-- security and core.current_tenant_id() read, and worker_tenant_id, which marks the
-- binding and never changes in that transaction. Binding the same attempt again is a
-- no-op; another attempt fails with tenant_scope_violation.
--
-- While a context is bound:
-- - core.require_current_attempt, through which every worker command and helper
--   reaches its attempt, refuses any attempt other than the bound one
--   (authentication_required).
-- - A trigger keeps the context in the bound tenant. Worker commands switch the context
--   to tenant scope and back around nested tenant commands (000111, 000112, 000114,
--   000182); the switch may name only the bound tenant, and the switch back, which
--   writes tenant_id NULL, restores the bound tenant. Any other tenant, platform scope,
--   or a change of attempt, principal or binding fails with tenant_scope_violation, and
--   the row cannot be deleted inside its transaction, so a second begin_request cannot
--   replace it.
-- - Row-level security shows the worker the bound tenant's rows and no other's.
-- Claims carry no attempt token and stay unbound, as before.
--
-- Audited worker entry points (latest definitions). Each takes its tenant from the
-- attempt or execution that core.require_current_attempt now pins, and scopes every
-- further id by that tenant, so none needed a change beyond the central guard:
--   attempt: cmd_heartbeat_attempt, cmd_park_attempt (+require_park_checkpoint),
--     unmanaged_park_attempt, cmd_complete_attempt, cmd_fail_attempt,
--     cmd_settle_processing_attempt (awaitedActionId via action_work_bindings),
--     cmd_request_human_decision, cmd_get_claim_artifact, cmd_get_worker_action,
--     get_worker_governance_snapshot, get_module_dependencies, invoice_domain_attempt
--     (cmd_put_invoice_document, get_worker_invoice_document,
--     get_invoice_booking_material, cmd_verify_invoice_booking);
--   execution: cmd_start_execution, cmd_finish_execution, cmd_record_evidence,
--     cmd_create_checkpoint, require_worker_execution (cmd_allocate_/
--     cmd_finalize_execution_artifact, cmd_get_execution_artifact_upload, the binary
--     upload commands, cmd_reserve_/cmd_settle_/cmd_mark_model_spend_uncertain),
--     cmd_record_runtime_audit, cmd_record_processing_event, governance_active_execution
--     (cmd_evaluate_governance, get_worker_governance_coverage, get_governance_material,
--     cmd_prepare_governed_action), cmd_prepare_action (compensatesActionId, caseId and
--     artifact ids by the execution's tenant);
--   modules: module_dispatch and require_module_context (fenced_worker).

ALTER TABLE core.request_contexts ADD COLUMN worker_tenant_id uuid;

ALTER TABLE core.request_contexts
  DROP CONSTRAINT request_contexts_tenant_scope_check;
ALTER TABLE core.request_contexts
  ADD CONSTRAINT request_contexts_tenant_scope_check
    CHECK (
      (scope = 'platform' AND tenant_id IS NULL)
      OR (scope = 'tenant' AND tenant_id IS NOT NULL)
      OR (scope = 'worker' AND (tenant_id IS NULL OR tenant_id = worker_tenant_id))
    );
ALTER TABLE core.request_contexts
  ADD CONSTRAINT request_contexts_worker_binding_check
    CHECK (
      worker_tenant_id IS NULL
      OR (attempt_id IS NOT NULL AND scope IN ('worker', 'tenant')
          AND tenant_id = worker_tenant_id)
    );

-- Internal: holds a bound context in its tenant until its transaction ends.
CREATE FUNCTION core.request_context_binding_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.backend_pid = pg_backend_pid() AND OLD.xact_id = pg_current_xact_id() THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'bound worker context');
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.backend_pid IS DISTINCT FROM OLD.backend_pid
     OR NEW.xact_id IS DISTINCT FROM OLD.xact_id
     OR NEW.principal_id IS DISTINCT FROM OLD.principal_id
     OR NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
     OR NEW.worker_tenant_id IS DISTINCT FROM OLD.worker_tenant_id
     OR NEW.scope NOT IN ('worker', 'tenant') THEN
    PERFORM core.fail_closed('tenant_scope_violation', 'bound worker context');
  END IF;
  IF NEW.scope = 'worker' AND NEW.tenant_id IS NULL THEN
    NEW.tenant_id := OLD.worker_tenant_id;
  END IF;
  IF NEW.tenant_id IS DISTINCT FROM OLD.worker_tenant_id THEN
    PERFORM core.fail_closed('tenant_scope_violation', 'bound worker context');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.request_context_binding_guard() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.request_context_binding_guard() FROM PUBLIC;

CREATE TRIGGER request_contexts_binding_guard
  BEFORE UPDATE OR DELETE ON core.request_contexts
  FOR EACH ROW WHEN (OLD.worker_tenant_id IS NOT NULL)
  EXECUTE FUNCTION core.request_context_binding_guard();

CREATE FUNCTION core.bind_worker_attempt(p_attempt_id uuid, p_token_hex text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_context core.request_contexts%ROWTYPE;
  v_tenant uuid;
BEGIN
  SELECT * INTO v_context
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id()
   FOR UPDATE;
  IF v_context.scope IS DISTINCT FROM 'worker' OR p_attempt_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'worker request context');
  END IF;
  IF v_context.worker_tenant_id IS NOT NULL THEN
    IF v_context.attempt_id IS DISTINCT FROM p_attempt_id THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'worker context bound to another attempt');
    END IF;
    PERFORM core.verify_attempt_credential(v_context.principal_id, p_token_hex, p_attempt_id, NULL);
    RETURN;
  END IF;
  IF v_context.attempt_id IS NOT NULL AND v_context.attempt_id <> p_attempt_id THEN
    PERFORM core.fail_closed('tenant_scope_violation', 'worker context names another attempt');
  END IF;
  -- Token digest and worker principal, exactly as the API edge checked them.
  PERFORM core.verify_attempt_credential(v_context.principal_id, p_token_hex, p_attempt_id, NULL);
  SELECT tenant_id INTO v_tenant FROM core.work_attempts WHERE attempt_id = p_attempt_id;
  PERFORM core.require_active_tenant(v_tenant);
  UPDATE core.request_contexts
     SET tenant_id = v_tenant, attempt_id = p_attempt_id, worker_tenant_id = v_tenant
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
END;
$$;
ALTER FUNCTION core.bind_worker_attempt(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_worker_attempt(uuid, text) FROM PUBLIC;
-- The API binds on its core pool (agentdb_api) and on its queue pool (agentdb_queue_api),
-- where pg-boss-managed heartbeat, park, complete and fail run.
GRANT EXECUTE ON FUNCTION core.bind_worker_attempt(uuid, text) TO agentdb_api, agentdb_queue_api;

-- 000068's body, after a refusal of any attempt other than the bound one.
CREATE OR REPLACE FUNCTION core.require_current_attempt(p_attempt_id uuid, p_generation integer)
RETURNS core.work_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_worker uuid := core.current_principal_id();
  v_bound_tenant uuid;
  v_bound_attempt uuid;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT c.worker_tenant_id, c.attempt_id INTO v_bound_tenant, v_bound_attempt
    FROM core.request_contexts c
   WHERE c.backend_pid = pg_backend_pid()
     AND c.xact_id = pg_current_xact_id();
  IF v_bound_tenant IS NOT NULL AND p_attempt_id IS DISTINCT FROM v_bound_attempt THEN
    PERFORM core.fail_closed('authentication_required', 'attempt outside bound context');
  END IF;
  SELECT * INTO v_attempt
    FROM core.work_attempts
   WHERE attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt', 'attempt');
  END IF;
  IF v_bound_tenant IS NOT NULL AND v_attempt.tenant_id IS DISTINCT FROM v_bound_tenant THEN
    PERFORM core.fail_closed('tenant_scope_violation', 'attempt tenant');
  END IF;
  IF v_attempt.worker_principal_id IS DISTINCT FROM v_worker
     OR v_attempt.lifecycle <> 'active'
     OR v_attempt.generation IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'attempt');
  END IF;
  IF v_attempt.lease_expires_at <= clock_timestamp() THEN
    PERFORM core.fail_closed('stale_attempt', 'lease expired');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.work_items w
     WHERE w.tenant_id = v_attempt.tenant_id
       AND w.work_item_id = v_attempt.work_item_id
       AND w.current_attempt_id = p_attempt_id
  ) THEN
    PERFORM core.fail_closed('stale_attempt', 'replaced');
  END IF;
  RETURN v_attempt;
END;
$$;
