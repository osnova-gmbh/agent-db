-- Restore the case, task, wait, attention, run access and queue administration commands
-- that the API still calls (POST /v1/cases/{id}/transitions failed with "function
-- core.cmd_transition_case does not exist"). Ported from the last pre-baseline definitions
-- (000038-000045, 000076, 000083, 000095, 000096, 000103, 000104, 000109, 000110, 000119,
-- 000143, 000188-000189, 000210) onto the timestamp baseline:
--   * the request context is the transaction GUCs; tenant isolation is RLS plus explicit
--     tenant_id predicates; events are flat core.events rows carrying case/task/run ids;
--   * the case owner is cases.owner_principal_id (20261220000600); case_participants adds
--     further participants; a principal sees a case only as owner or active participant;
--   * the baseline stores its own lifecycle vocabulary; the API vocabulary is mapped at
--     the boundary (task blocked/in_progress/completed = pending/running/succeeded, case
--     completed = resolved, wait pending = waiting, wait kinds time/human/api =
--     timer/human_decision/signal);
--   * the run owner is the submitter of the run's input artifact (as GET /v1/runs reads
--     it); run_access_grants extend access to other principals;
--   * a queue dispatch is its work item (work_items.job_id) on the single service queue;
--     a successor names its predecessor in parent_work_item_id.

ALTER TABLE core.cases ADD COLUMN completion_policy_version integer NOT NULL DEFAULT 1,
  ADD COLUMN outcome text CHECK (outcome IN ('completed','cancelled')),
  ADD COLUMN prior_outcome text CHECK (prior_outcome IN ('completed','cancelled'));
ALTER TABLE core.waits ALTER COLUMN run_id DROP NOT NULL,
  ADD COLUMN mandatory boolean NOT NULL DEFAULT true,
  ADD COLUMN version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD CONSTRAINT waits_parent_check CHECK (run_id IS NOT NULL OR case_id IS NOT NULL);
ALTER TABLE core.attention_items ADD COLUMN version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

CREATE TABLE core.case_participants (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  participant_id uuid NOT NULL, case_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  role text NOT NULL CHECK (role IN ('owner','member','completer')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), removed_at timestamptz,
  PRIMARY KEY (tenant_id, participant_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases(tenant_id, case_id));
CREATE UNIQUE INDEX case_participants_active_uidx
  ON core.case_participants(tenant_id, case_id, principal_id) WHERE removed_at IS NULL;

CREATE TABLE core.task_assignments (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  assignment_id uuid NOT NULL, task_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(), unassigned_at timestamptz,
  PRIMARY KEY (tenant_id, assignment_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks(tenant_id, task_id));
CREATE UNIQUE INDEX task_assignments_active_uidx
  ON core.task_assignments(tenant_id, task_id) WHERE unassigned_at IS NULL;

CREATE TABLE core.task_dependencies (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  dependency_id uuid NOT NULL, case_id uuid NOT NULL,
  predecessor_id uuid NOT NULL, successor_id uuid NOT NULL,
  condition_kind text NOT NULL DEFAULT 'terminal' CHECK (condition_kind IN ('completed','terminal')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, dependency_id),
  UNIQUE (tenant_id, predecessor_id, successor_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases(tenant_id, case_id),
  FOREIGN KEY (tenant_id, predecessor_id) REFERENCES core.tasks(tenant_id, task_id),
  FOREIGN KEY (tenant_id, successor_id) REFERENCES core.tasks(tenant_id, task_id));
CREATE INDEX task_dependencies_successor_idx ON core.task_dependencies(tenant_id, successor_id);

CREATE TABLE core.run_access_grants (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  grant_id uuid NOT NULL, run_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  permissions text[] NOT NULL CHECK (cardinality(permissions) >= 1
    AND permissions <@ ARRAY['run.read','run.events','run.result','run.cancel','run.grant']::text[]),
  revoked_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs(tenant_id, run_id));
CREATE UNIQUE INDEX run_access_grants_active_uidx
  ON core.run_access_grants(tenant_id, run_id, principal_id) WHERE revoked_at IS NULL;

CREATE TABLE core.case_start_templates (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  template_key text NOT NULL CHECK (template_key ~ '^[a-z][a-z0-9._-]{1,127}$'),
  template_version integer NOT NULL CHECK (template_version >= 1),
  installation_id uuid, tasks jsonb NOT NULL
    CHECK (jsonb_typeof(tasks) = 'array' AND jsonb_array_length(tasks) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, template_key, template_version),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations(tenant_id, installation_id));
CREATE TRIGGER case_start_templates_immutable BEFORE UPDATE OR DELETE ON core.case_start_templates
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Only the SECURITY DEFINER commands below read or write these tables.
SELECT core.apply_forced_rls(t) FROM unnest(ARRAY['core.case_participants','core.task_assignments',
  'core.task_dependencies','core.run_access_grants','core.case_start_templates']::regclass[]) t;
CREATE POLICY case_participants_isolation ON core.case_participants
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE POLICY task_assignments_isolation ON core.task_assignments
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE POLICY task_dependencies_isolation ON core.task_dependencies
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE POLICY run_access_grants_isolation ON core.run_access_grants
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE POLICY case_start_templates_isolation ON core.case_start_templates
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
REVOKE ALL ON core.case_participants, core.task_assignments, core.task_dependencies,
  core.run_access_grants, core.case_start_templates FROM PUBLIC, agentdb_api, agentdb_coordinator;
-- The tenant purge (20261223000100) reads and deletes every tenant table through its own
-- owner policies and refuses to run while a tenant table lacks them.
DO $$
DECLARE r regclass;
BEGIN
  FOREACH r IN ARRAY ARRAY['core.case_participants','core.task_assignments','core.task_dependencies',
      'core.run_access_grants','core.case_start_templates']::regclass[] LOOP
    EXECUTE format('CREATE POLICY %I ON %s AS PERMISSIVE FOR SELECT TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(split_part(r::text,'.',2),'read'), r);
    EXECUTE format('CREATE POLICY %I ON %s AS PERMISSIVE FOR DELETE TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(split_part(r::text,'.',2),'delete'), r);
  END LOOP;
END $$;

-- API <-> baseline lifecycle vocabulary.
CREATE FUNCTION core.task_api_lifecycle(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $$
  SELECT CASE s WHEN 'pending' THEN 'blocked' WHEN 'running' THEN 'in_progress'
    WHEN 'succeeded' THEN 'completed' ELSE s END;
$$;
CREATE FUNCTION core.task_store_lifecycle(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $$
  SELECT CASE s WHEN 'blocked' THEN 'pending' WHEN 'in_progress' THEN 'running'
    WHEN 'completed' THEN 'succeeded' WHEN 'ready' THEN 'ready' WHEN 'waiting' THEN 'waiting'
    WHEN 'failed' THEN 'failed' WHEN 'cancelled' THEN 'cancelled' END;
$$;
CREATE FUNCTION core.wait_api_kind(s text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $$
  SELECT CASE s WHEN 'timer' THEN 'time' WHEN 'human_decision' THEN 'human'
    WHEN 'signal' THEN 'api' ELSE s END;
$$;
CREATE FUNCTION core.case_json(c core.cases) RETURNS jsonb LANGUAGE sql STABLE
SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object('caseId',c.case_id,'title',c.title,
    'lifecycle',CASE c.lifecycle WHEN 'resolved' THEN 'completed' WHEN 'in_progress' THEN 'open' ELSE c.lifecycle END,
    'completionPolicyVersion',c.completion_policy_version,'outcome',c.outcome,
    'priorOutcome',c.prior_outcome,'version',c.version);
$$;
CREATE FUNCTION core.wait_json(w core.waits) RETURNS jsonb LANGUAGE sql STABLE
SET search_path=pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('waitId',w.wait_id,'caseId',w.case_id,'taskId',w.task_id,
    'kind',core.wait_api_kind(w.wait_kind),
    'dueAt',to_char(w.wake_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'mandatory',w.mandatory,'lifecycle',CASE w.status WHEN 'waiting' THEN 'pending' ELSE w.status END,
    'version',w.version));
$$;

-- Case events land on the case (and task/run) columns so the case timeline can find them.
CREATE FUNCTION core.record_work_event(t uuid, kind text, payload jsonb, c uuid,
  task uuid DEFAULT NULL, run uuid DEFAULT NULL, work uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e uuid := gen_random_uuid(); p jsonb := coalesce(payload,'{}'::jsonb);
BEGIN
  INSERT INTO core.events(tenant_id,event_id,event_type,case_id,task_id,run_id,work_item_id,
    actor_principal_id,request_id,payload,payload_sha256)
  VALUES(t,e,kind,c,task,run,work,core.current_principal_id(),
    nullif(current_setting('agentdb.request_id',true),''),p,sha256(convert_to(p::text,'UTF8')));
  RETURN e;
END $$;

-- A principal reaches a case only as its owner or an active participant; anyone else
-- (another tenant included, since every read is tenant-qualified) gets not_found.
CREATE FUNCTION core.case_participant_role(t uuid, actor uuid, c uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT coalesce((SELECT 'owner' FROM core.cases WHERE tenant_id=t AND case_id=c AND owner_principal_id=actor),
    (SELECT CASE WHEN bool_or(role='owner') THEN 'owner' WHEN bool_or(role='completer') THEN 'completer'
       WHEN count(*)>0 THEN 'member' END
       FROM core.case_participants WHERE tenant_id=t AND case_id=c AND principal_id=actor AND removed_at IS NULL));
$$;
CREATE FUNCTION core.require_case_participant(c uuid, lock_case boolean DEFAULT false)
RETURNS core.cases LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); rec core.cases;
BEGIN
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR c IS NULL OR core.case_participant_role(t,core.current_principal_id(),c) IS NULL THEN
    PERFORM core.fail_closed('not_found','case');
  END IF;
  IF lock_case THEN
    SELECT * INTO rec FROM core.cases WHERE tenant_id=t AND case_id=c FOR UPDATE;
  ELSE
    SELECT * INTO rec FROM core.cases WHERE tenant_id=t AND case_id=c;
  END IF;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','case'); END IF;
  RETURN rec;
END $$;

CREATE FUNCTION core.run_permitted(t uuid, actor uuid, run uuid, perm text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT EXISTS (SELECT FROM core.runs r JOIN core.artifacts a USING(tenant_id,run_id)
      WHERE r.tenant_id=t AND r.run_id=run AND a.artifact_id::text=r.input->>'artifactId'
        AND a.created_by_principal_id=actor)
    OR EXISTS (SELECT FROM core.run_access_grants g WHERE g.tenant_id=t AND g.run_id=run
      AND g.principal_id=actor AND g.revoked_at IS NULL AND perm=ANY(g.permissions));
$$;
CREATE FUNCTION core.require_run_permission(run uuid, perm text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id();
BEGIN
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR run IS NULL OR NOT core.run_permitted(t,core.current_principal_id(),run,perm) THEN
    PERFORM core.fail_closed('not_found','run');
  END IF;
  RETURN t;
END $$;

CREATE FUNCTION core.completion_unmet(t uuid, c uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN cardinality(r)>0 THEN jsonb_build_object('unmet',to_jsonb(r)) END FROM (SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT FROM core.tasks WHERE tenant_id=t AND case_id=c AND required
      AND lifecycle NOT IN ('succeeded','cancelled')) THEN 'required_task' END,
    CASE WHEN EXISTS (SELECT FROM core.waits WHERE tenant_id=t AND case_id=c AND mandatory
      AND status='waiting') THEN 'mandatory_wait' END,
    CASE WHEN EXISTS (SELECT FROM core.attention_items WHERE tenant_id=t AND case_id=c
      AND status IN ('open','acknowledged')) THEN 'open_attention' END,
    CASE WHEN EXISTS (SELECT FROM core.actions WHERE tenant_id=t AND case_id=c
      AND lifecycle='dispatched') THEN 'uncertain_action' END],NULL) r) x;
$$;

-- Due timer waits expire before a resume reads the mandatory wait set (000076 expire_due_waits).
CREATE FUNCTION core.expire_due_waits(t uuid, c uuid) RETURNS integer
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE w core.waits; n integer := 0;
BEGIN
  FOR w IN UPDATE core.waits SET status='expired',version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND case_id=c AND status='waiting' AND wait_kind='timer'
        AND wake_at<=clock_timestamp() RETURNING * LOOP
    PERFORM core.record_work_event(t,'wait.expired',jsonb_build_object('waitId',w.wait_id),c,w.task_id);
    n := n+1;
  END LOOP;
  IF n>0 AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id=t AND case_id=c AND status='waiting') THEN
    UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND case_id=c AND lifecycle='waiting';
  END IF;
  RETURN n;
END $$;

-- Workers receive work only through pg-boss, so a successor must be handed to it in the
-- creating transaction: the queue-backed API binds new work through
-- core.queue_transaction_targets when the command reports dispatchesCreated. Outside a
-- queue transaction, or until that binder is installed, refuse instead of leaving a
-- queued row that no worker can receive.
CREATE FUNCTION core.require_queue_handoff() RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
  IF nullif(current_setting('agentdb.queue_transaction_nonce',true),'') IS NULL
     OR to_regprocedure('core.queue_transaction_targets()') IS NULL THEN
    PERFORM core.fail_closed('invalid_transition','queue handoff unavailable');
  END IF;
END $$;

CREATE FUNCTION core.cmd_get_case(p_case uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog AS $$
BEGIN
  RETURN core.case_json(core.require_case_participant(p_case));
END $$;

CREATE FUNCTION core.cmd_transition_case(p_case uuid, p_version bigint, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'cases.transition',k);
  result := core.claim_idempotency(t,actor,'cases.transition',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_participant(p_case,true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict','case version'); END IF;
  IF p_lifecycle IS NULL OR p_lifecycle NOT IN ('open','waiting') OR c.lifecycle NOT IN ('open','in_progress','waiting') THEN
    PERFORM core.fail_closed('invalid_transition',c.lifecycle);
  END IF;
  UPDATE core.cases SET lifecycle=p_lifecycle,version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t,'case.transitioned',jsonb_build_object('caseId',p_case,'lifecycle',p_lifecycle),p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t,actor,'cases.transition',k,200,result,'case',p_case);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_complete_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  unmet jsonb; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'cases.complete',k);
  result := core.claim_idempotency(t,actor,'cases.complete',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_participant(p_case,true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict','case version'); END IF;
  IF c.lifecycle NOT IN ('open','in_progress','waiting') THEN PERFORM core.fail_closed('invalid_transition',c.lifecycle); END IF;
  IF core.case_participant_role(t,actor,p_case) NOT IN ('owner','completer') THEN
    PERFORM core.fail_closed('permission_denied','case-complete authority required');
  END IF;
  unmet := core.completion_unmet(t,p_case);
  IF unmet IS NOT NULL THEN PERFORM core.fail_closed('completion_requirements_unmet',unmet::text); END IF;
  UPDATE core.cases SET lifecycle='resolved',outcome='completed',closed_at=clock_timestamp(),
    version=version+1,updated_at=clock_timestamp() WHERE tenant_id=t AND case_id=p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t,'case.completed',jsonb_build_object('caseId',p_case),p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t,actor,'cases.complete',k,200,result,'case',p_case);
  RETURN result;
END $$;

-- 000104 propagation: waits, tasks, live work, runs and undispatched actions of the case
-- are cancelled with the case. A dispatched action is left to its provider settlement.
CREATE FUNCTION core.cmd_cancel_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  result jsonb; ev uuid; n_waits integer; n_tasks integer; n_exec integer; n_attempts integer;
  n_work integer; n_runs integer; n_actions integer;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'cases.cancel',k);
  result := core.claim_idempotency(t,actor,'cases.cancel',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_participant(p_case,true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict','case version'); END IF;
  IF c.lifecycle NOT IN ('open','in_progress','waiting') THEN PERFORM core.fail_closed('invalid_transition',c.lifecycle); END IF;
  UPDATE core.waits SET status='cancelled',version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case AND status='waiting';
  GET DIAGNOSTICS n_waits = ROW_COUNT;
  UPDATE core.tasks SET lifecycle='cancelled',settled_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case AND lifecycle IN ('pending','ready','running','waiting');
  GET DIAGNOSTICS n_tasks = ROW_COUNT;
  UPDATE core.executions e SET status='cancelled',finished_at=clock_timestamp() FROM core.work_items w
    WHERE w.tenant_id=t AND w.case_id=p_case AND e.tenant_id=w.tenant_id AND e.work_item_id=w.work_item_id
      AND e.status='running';
  GET DIAGNOSTICS n_exec = ROW_COUNT;
  UPDATE core.work_attempts a SET lifecycle='cancelled',finished_at=clock_timestamp() FROM core.work_items w
    WHERE w.tenant_id=t AND w.case_id=p_case AND a.tenant_id=w.tenant_id AND a.work_item_id=w.work_item_id
      AND a.lifecycle='active';
  GET DIAGNOSTICS n_attempts = ROW_COUNT;
  UPDATE core.work_items SET lifecycle='cancelled',settlement_kind='cancelled',updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case AND lifecycle IN ('queued','claimed','parked');
  GET DIAGNOSTICS n_work = ROW_COUNT;
  UPDATE core.runs r SET lifecycle='cancelled',finished_at=clock_timestamp(),version=r.version+1,updated_at=clock_timestamp()
    WHERE r.tenant_id=t AND r.lifecycle IN ('queued','running','waiting')
      AND (r.case_id=p_case OR EXISTS (SELECT FROM core.work_items w
        WHERE w.tenant_id=r.tenant_id AND w.run_id=r.run_id AND w.case_id=p_case));
  GET DIAGNOSTICS n_runs = ROW_COUNT;
  UPDATE core.actions SET lifecycle='cancelled',settled_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case AND lifecycle IN ('prepared','review_required','approved');
  GET DIAGNOSTICS n_actions = ROW_COUNT;
  UPDATE core.cases SET lifecycle='cancelled',outcome='cancelled',closed_at=clock_timestamp(),
    version=version+1,updated_at=clock_timestamp() WHERE tenant_id=t AND case_id=p_case RETURNING * INTO c;
  ev := core.record_work_event(t,'case.cancelled',jsonb_build_object('caseId',p_case),p_case);
  PERFORM core.record_work_event(t,'case.cancellation.propagated',jsonb_build_object('caseId',p_case,
    'causationEventId',ev,'policyVersion',1,'dispositions',jsonb_build_object('waitsCancelled',n_waits,
    'tasksCancelled',n_tasks,'executionsInterrupted',n_exec,'attemptsSuperseded',n_attempts,
    'workCancelled',n_work,'runsCancelled',n_runs,'actionsCancelled',n_actions)),p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t,actor,'cases.cancel',k,200,result,'case',p_case);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_reopen_case(p_case uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'cases.reopen',k);
  result := core.claim_idempotency(t,actor,'cases.reopen',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  c := core.require_case_participant(p_case,true);
  IF c.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict','case version'); END IF;
  IF c.lifecycle NOT IN ('resolved','cancelled') THEN PERFORM core.fail_closed('invalid_transition',c.lifecycle); END IF;
  UPDATE core.cases SET lifecycle='open',prior_outcome=outcome,outcome=NULL,closed_at=NULL,
    version=version+1,updated_at=clock_timestamp() WHERE tenant_id=t AND case_id=p_case RETURNING * INTO c;
  PERFORM core.record_work_event(t,'case.reopened',jsonb_build_object('caseId',p_case,'priorOutcome',c.prior_outcome),p_case);
  result := core.case_json(c);
  PERFORM core.finish_idempotency(t,actor,'cases.reopen',k,200,result,'case',p_case);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_mutate_participant(p_id uuid, p_case uuid, p_principal uuid, p_role text,
  p_remove boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
  removed uuid; r text := coalesce(p_role,'member');
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'cases.participants',k);
  result := core.claim_idempotency(t,actor,'cases.participants',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_case_participant(p_case,true);
  IF p_principal IS NULL OR r NOT IN ('owner','member','completer') THEN
    PERFORM core.fail_closed('validation_failed','participant');
  END IF;
  IF coalesce(p_remove,false) THEN
    UPDATE core.case_participants SET removed_at=clock_timestamp()
      WHERE tenant_id=t AND case_id=p_case AND principal_id=p_principal AND removed_at IS NULL
      RETURNING participant_id INTO removed;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found','participant'); END IF;
    PERFORM core.record_work_event(t,'case.participant.removed',
      jsonb_build_object('caseId',p_case,'participantId',removed,'principalId',p_principal),p_case);
    result := jsonb_build_object('caseId',p_case,'participantId',removed,'principalId',p_principal,'removed',true);
  ELSE
    INSERT INTO core.case_participants(tenant_id,participant_id,case_id,principal_id,role)
      VALUES(t,p_id,p_case,p_principal,r);
    removed := p_id;
    PERFORM core.record_work_event(t,'case.participant.added',
      jsonb_build_object('caseId',p_case,'participantId',p_id,'principalId',p_principal,'role',r),p_case);
    result := jsonb_build_object('participantId',p_id,'caseId',p_case,'principalId',p_principal,'role',r);
  END IF;
  PERFORM core.finish_idempotency(t,actor,'cases.participants',k,201,result,'participant',removed);
  RETURN result;
END $$;

CREATE FUNCTION core.dependency_condition_satisfied(pred text, cond text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
  SELECT CASE cond WHEN 'completed' THEN pred='succeeded'
    WHEN 'terminal' THEN pred IN ('succeeded','cancelled') ELSE false END;
$$;
CREATE FUNCTION core.task_all_dependencies_satisfied(t uuid, succ uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT NOT EXISTS (SELECT FROM core.task_dependencies d JOIN core.tasks p
      ON p.tenant_id=d.tenant_id AND p.task_id=d.predecessor_id
    WHERE d.tenant_id=t AND d.successor_id=succ
      AND NOT core.dependency_condition_satisfied(p.lifecycle,d.condition_kind));
$$;
-- 000103: settle successors of a predecessor that reached a terminal lifecycle. An edge whose
-- condition can no longer hold raises one attention item keyed by the dependency id.
CREATE FUNCTION core.evaluate_dependency_successors(t uuid, pred uuid, pred_lifecycle text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE d core.task_dependencies; s core.tasks;
BEGIN
  IF pred_lifecycle NOT IN ('succeeded','failed','cancelled') THEN RETURN; END IF;
  FOR d IN SELECT * FROM core.task_dependencies WHERE tenant_id=t AND predecessor_id=pred
      ORDER BY successor_id, dependency_id LOOP
    SELECT * INTO s FROM core.tasks WHERE tenant_id=t AND task_id=d.successor_id FOR UPDATE;
    IF NOT FOUND OR s.lifecycle<>'pending' THEN CONTINUE; END IF;
    IF NOT core.dependency_condition_satisfied(pred_lifecycle,d.condition_kind) THEN
      INSERT INTO core.attention_items(tenant_id,attention_id,case_id,category,summary,details)
        VALUES(t,d.dependency_id,d.case_id,'dependency',
          format('Dependency unsatisfied: predecessor %s is %s but edge requires %s',
            pred,core.task_api_lifecycle(pred_lifecycle),d.condition_kind),
          jsonb_build_object('dependencyId',d.dependency_id,'predecessorId',pred,'successorId',d.successor_id))
        ON CONFLICT (tenant_id, attention_id) DO NOTHING;
      IF FOUND THEN
        PERFORM core.record_work_event(t,'attention.requested',jsonb_build_object('attentionId',d.dependency_id,
          'dependencyId',d.dependency_id,'predecessorId',pred,'successorId',d.successor_id,
          'condition',d.condition_kind,'predecessorLifecycle',core.task_api_lifecycle(pred_lifecycle)),d.case_id);
      END IF;
      CONTINUE;
    END IF;
    IF core.task_all_dependencies_satisfied(t,d.successor_id) THEN
      UPDATE core.tasks SET lifecycle='ready',version=version+1,updated_at=clock_timestamp()
        WHERE tenant_id=t AND task_id=d.successor_id AND lifecycle='pending';
      PERFORM core.record_work_event(t,'task.unblocked',jsonb_build_object('taskId',d.successor_id,
        'caseId',d.case_id,'predecessorId',pred),d.case_id,d.successor_id);
    END IF;
  END LOOP;
END $$;

CREATE FUNCTION core.cmd_transition_task(p_task uuid, p_version bigint, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); task core.tasks;
  target text := core.task_store_lifecycle(p_lifecycle); ok boolean; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'tasks.transition',k);
  result := core.claim_idempotency(t,actor,'tasks.transition',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO task FROM core.tasks WHERE tenant_id=t AND task_id=p_task FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','task'); END IF;
  PERFORM core.require_case_participant(task.case_id,true);
  IF task.version IS DISTINCT FROM p_version THEN PERFORM core.fail_closed('version_conflict','task version'); END IF;
  ok := (task.lifecycle='pending' AND target='ready' AND core.task_all_dependencies_satisfied(t,p_task))
    OR (task.lifecycle='ready' AND target IN ('running','cancelled'))
    OR (task.lifecycle IN ('running','waiting') AND target IN ('running','waiting','succeeded','failed','cancelled')
        AND target<>task.lifecycle);
  IF NOT coalesce(ok,false) THEN PERFORM core.fail_closed('invalid_transition',core.task_api_lifecycle(task.lifecycle)); END IF;
  UPDATE core.tasks SET lifecycle=target,version=version+1,updated_at=clock_timestamp(),
    settled_at=CASE WHEN target IN ('succeeded','failed','cancelled') THEN clock_timestamp() END
    WHERE tenant_id=t AND task_id=p_task RETURNING * INTO task;
  PERFORM core.record_work_event(t,'task.transitioned',
    jsonb_build_object('taskId',p_task,'lifecycle',p_lifecycle),task.case_id,p_task);
  PERFORM core.evaluate_dependency_successors(t,p_task,target);
  result := jsonb_build_object('taskId',p_task,'lifecycle',p_lifecycle,'version',task.version,'caseId',task.case_id);
  PERFORM core.finish_idempotency(t,actor,'tasks.transition',k,200,result,'task',p_task);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_assign_task(p_id uuid, p_task uuid, p_principal uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c uuid; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'tasks.assign',k);
  result := core.claim_idempotency(t,actor,'tasks.assign',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT case_id INTO c FROM core.tasks WHERE tenant_id=t AND task_id=p_task;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','task'); END IF;
  PERFORM core.require_case_participant(c,true);
  UPDATE core.task_assignments SET unassigned_at=clock_timestamp()
    WHERE tenant_id=t AND task_id=p_task AND unassigned_at IS NULL;
  INSERT INTO core.task_assignments(tenant_id,assignment_id,task_id,principal_id) VALUES(t,p_id,p_task,p_principal);
  PERFORM core.record_work_event(t,'task.assigned',jsonb_build_object('taskId',p_task,'principalId',p_principal),c,p_task);
  result := jsonb_build_object('assignmentId',p_id,'taskId',p_task,'principalId',p_principal);
  PERFORM core.finish_idempotency(t,actor,'tasks.assign',k,201,result,'assignment',p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_add_task_dependency(p_id uuid, p_succ uuid, p_pred uuid, p_condition text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); succ core.tasks;
  pred core.tasks; cond text := coalesce(p_condition,'terminal'); result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'tasks.depend',k);
  result := core.claim_idempotency(t,actor,'tasks.depend',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF cond NOT IN ('completed','terminal') THEN PERFORM core.fail_closed('validation_failed','dependency condition'); END IF;
  SELECT * INTO succ FROM core.tasks WHERE tenant_id=t AND task_id=p_succ;
  SELECT * INTO pred FROM core.tasks WHERE tenant_id=t AND task_id=p_pred;
  IF succ.task_id IS NULL OR pred.task_id IS NULL THEN PERFORM core.fail_closed('not_found','task'); END IF;
  PERFORM core.require_case_participant(succ.case_id,true);
  IF succ.case_id IS DISTINCT FROM pred.case_id THEN PERFORM core.fail_closed('validation_failed','cross-case dependency'); END IF;
  SELECT * INTO succ FROM core.tasks WHERE tenant_id=t AND task_id=p_succ FOR UPDATE;
  IF EXISTS (WITH RECURSIVE walk(id) AS (SELECT p_succ UNION SELECT d.successor_id FROM core.task_dependencies d
        JOIN walk ON d.predecessor_id=walk.id WHERE d.tenant_id=t AND d.case_id=succ.case_id)
      SELECT FROM walk WHERE id=p_pred) THEN
    PERFORM core.fail_closed('validation_failed','dependency cycle');
  END IF;
  INSERT INTO core.task_dependencies(tenant_id,dependency_id,case_id,predecessor_id,successor_id,condition_kind)
    VALUES(t,p_id,succ.case_id,p_pred,p_succ,cond);
  IF NOT core.dependency_condition_satisfied(pred.lifecycle,cond) AND succ.lifecycle='ready' THEN
    UPDATE core.tasks SET lifecycle='pending',version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND task_id=p_succ;
  END IF;
  PERFORM core.record_work_event(t,'task.dependency.added',jsonb_build_object('predecessorId',p_pred,
    'successorId',p_succ,'condition',cond),succ.case_id,p_succ);
  PERFORM core.evaluate_dependency_successors(t,p_pred,pred.lifecycle);
  result := jsonb_build_object('dependencyId',p_id,'predecessorId',p_pred,'successorId',p_succ,'condition',cond);
  PERFORM core.finish_idempotency(t,actor,'tasks.depend',k,201,result,'dependency',p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_create_wait(p_id uuid, p_case uuid, p_task uuid, p_kind text, p_due timestamptz,
  p_mandatory boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); w core.waits;
  kind text := CASE p_kind WHEN 'time' THEN 'timer' WHEN 'human' THEN 'human_decision' WHEN 'api' THEN 'signal' END;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'waits.create',k);
  result := core.claim_idempotency(t,actor,'waits.create',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_case_participant(p_case,true);
  IF kind IS NULL THEN PERFORM core.fail_closed('validation_failed','wait kind'); END IF;
  IF kind='timer' AND p_due IS NULL THEN PERFORM core.fail_closed('validation_failed','dueAt required'); END IF;
  -- The task must belong to the authorized case.
  IF p_task IS NOT NULL AND NOT EXISTS (SELECT FROM core.tasks WHERE tenant_id=t AND task_id=p_task AND case_id=p_case) THEN
    PERFORM core.fail_closed('not_found','task');
  END IF;
  INSERT INTO core.waits(tenant_id,wait_id,case_id,task_id,wait_kind,wake_at,mandatory)
    VALUES(t,p_id,p_case,p_task,kind,p_due,coalesce(p_mandatory,true)) RETURNING * INTO w;
  UPDATE core.cases SET lifecycle='waiting',version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND case_id=p_case AND lifecycle IN ('open','in_progress');
  IF p_task IS NOT NULL THEN
    UPDATE core.tasks SET lifecycle='waiting',version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND task_id=p_task AND lifecycle='running';
  END IF;
  PERFORM core.record_work_event(t,'wait.created',jsonb_build_object('waitId',p_id,'kind',p_kind),p_case,p_task);
  result := core.wait_json(w);
  PERFORM core.finish_idempotency(t,actor,'waits.create',k,201,result,'wait',p_id);
  RETURN result;
END $$;

-- A wait bound to a governance decision is satisfied only by that decision (000189).
CREATE FUNCTION core.cmd_finish_wait(p_wait uuid, p_lifecycle text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); w core.waits; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'waits.finish',k);
  result := core.claim_idempotency(t,actor,'waits.finish',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO w FROM core.waits WHERE tenant_id=t AND wait_id=p_wait;
  IF NOT FOUND OR w.case_id IS NULL THEN PERFORM core.fail_closed('not_found','wait'); END IF;
  PERFORM core.require_case_participant(w.case_id,true);
  IF EXISTS (SELECT FROM core.governance_decisions WHERE tenant_id=t AND wait_id=p_wait) THEN
    PERFORM core.fail_closed('permission_denied','decision-bound wait');
  END IF;
  SELECT * INTO w FROM core.waits WHERE tenant_id=t AND wait_id=p_wait FOR UPDATE;
  IF w.status<>'waiting' THEN PERFORM core.fail_closed('invalid_transition',w.status); END IF;
  IF p_lifecycle IS NULL OR p_lifecycle NOT IN ('satisfied','expired','cancelled') THEN
    PERFORM core.fail_closed('validation_failed','lifecycle');
  END IF;
  UPDATE core.waits SET status=p_lifecycle,version=version+1,updated_at=clock_timestamp(),
    satisfied_at=CASE WHEN p_lifecycle='satisfied' THEN clock_timestamp() END
    WHERE tenant_id=t AND wait_id=p_wait RETURNING * INTO w;
  IF NOT EXISTS (SELECT FROM core.waits WHERE tenant_id=t AND case_id=w.case_id AND status='waiting') THEN
    UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND case_id=w.case_id AND lifecycle='waiting';
  END IF;
  PERFORM core.record_work_event(t,'wait.'||p_lifecycle,jsonb_build_object('waitId',p_wait),w.case_id,w.task_id);
  result := jsonb_build_object('waitId',p_wait,'lifecycle',p_lifecycle,'caseId',w.case_id,
    'kind',core.wait_api_kind(w.wait_kind),'version',w.version);
  PERFORM core.finish_idempotency(t,actor,'waits.finish',k,200,result,'wait',p_wait);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_request_attention(p_id uuid, p_case uuid, p_reason text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'attention.request',k);
  result := core.claim_idempotency(t,actor,'attention.request',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_case_participant(p_case,true);
  IF coalesce(length(btrim(p_reason)),0) NOT BETWEEN 1 AND 512 THEN PERFORM core.fail_closed('validation_failed','reason'); END IF;
  INSERT INTO core.attention_items(tenant_id,attention_id,case_id,category,summary)
    VALUES(t,p_id,p_case,'case',btrim(p_reason));
  PERFORM core.record_work_event(t,'attention.requested',jsonb_build_object('attentionId',p_id),p_case);
  result := jsonb_build_object('attentionId',p_id,'caseId',p_case,'reason',btrim(p_reason),'lifecycle','open','version',1);
  PERFORM core.finish_idempotency(t,actor,'attention.request',k,201,result,'attention',p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_resolve_attention(p_id uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); a core.attention_items; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.lock_request_key(t,actor,'attention.resolve',k);
  result := core.claim_idempotency(t,actor,'attention.resolve',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO a FROM core.attention_items WHERE tenant_id=t AND attention_id=p_id;
  IF NOT FOUND OR a.case_id IS NULL THEN PERFORM core.fail_closed('not_found','attention'); END IF;
  PERFORM core.require_case_participant(a.case_id,true);
  SELECT * INTO a FROM core.attention_items WHERE tenant_id=t AND attention_id=p_id FOR UPDATE;
  IF a.status NOT IN ('open','acknowledged') THEN PERFORM core.fail_closed('invalid_transition',a.status); END IF;
  UPDATE core.attention_items SET status='resolved',resolved_at=clock_timestamp(),version=version+1,
    updated_at=clock_timestamp() WHERE tenant_id=t AND attention_id=p_id RETURNING * INTO a;
  PERFORM core.record_work_event(t,'attention.resolved',jsonb_build_object('attentionId',p_id),a.case_id,a.task_id);
  result := jsonb_build_object('attentionId',p_id,'lifecycle','resolved','caseId',a.case_id,'reason',a.summary,'version',a.version);
  PERFORM core.finish_idempotency(t,actor,'attention.resolve',k,200,result,'attention',p_id);
  RETURN result;
END $$;

-- 000188/000210: continue the task's single parked work item once no mandatory wait of the
-- case, the task or the run is pending. The successor is a queued child on the parked
-- item's queue that carries the parked checkpoint (cmd_park_attempt stored it as
-- payload.resume); the predecessor settles as continued. p_dispatch is unused: on the
-- single service queue a dispatch is its work item.
CREATE FUNCTION core.cmd_resume_task(p_work uuid, p_dispatch uuid, p_task uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); task core.tasks;
  c core.cases; prior core.work_items; run core.runs; n integer; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.queue_require_recovery_active();
  PERFORM core.lock_request_key(t,actor,'tasks.resume',k);
  result := core.claim_idempotency(t,actor,'tasks.resume',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO task FROM core.tasks WHERE tenant_id=t AND task_id=p_task;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','task'); END IF;
  c := core.require_case_participant(task.case_id,true);
  BEGIN
    SELECT * INTO task FROM core.tasks WHERE tenant_id=t AND task_id=p_task FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN PERFORM core.fail_closed('version_conflict','task changing');
  END;
  IF c.lifecycle NOT IN ('open','in_progress','waiting') OR task.lifecycle NOT IN ('ready','running','waiting') THEN
    PERFORM core.fail_closed('invalid_transition','terminal task parent');
  END IF;
  PERFORM core.expire_due_waits(t,task.case_id);
  SELECT count(*) INTO n FROM core.work_items w WHERE w.tenant_id=t AND w.task_id=p_task AND w.lifecycle='parked'
    AND w.payload ? 'resume' AND NOT EXISTS (SELECT FROM core.work_items s
      WHERE s.tenant_id=w.tenant_id AND s.parent_work_item_id=w.work_item_id);
  IF n=0 THEN PERFORM core.fail_closed('validation_failed','resumable leaf'); END IF;
  IF n>1 THEN PERFORM core.fail_closed('ambiguous_route','resumable leaf'); END IF;
  BEGIN
    SELECT * INTO prior FROM core.work_items w WHERE w.tenant_id=t AND w.task_id=p_task AND w.lifecycle='parked'
      AND w.payload ? 'resume' AND NOT EXISTS (SELECT FROM core.work_items s
        WHERE s.tenant_id=w.tenant_id AND s.parent_work_item_id=w.work_item_id) FOR UPDATE NOWAIT;
    SELECT * INTO run FROM core.runs WHERE tenant_id=t AND run_id=prior.run_id FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN PERFORM core.fail_closed('version_conflict','work changing');
  END;
  IF prior.case_id IS DISTINCT FROM task.case_id THEN PERFORM core.fail_closed('validation_failed','parked parent shape'); END IF;
  IF run.lifecycle NOT IN ('queued','running','waiting') THEN PERFORM core.fail_closed('invalid_transition','terminal run parent'); END IF;
  IF EXISTS (SELECT FROM core.waits w WHERE w.tenant_id=t AND w.status='waiting' AND w.mandatory
      AND ((w.case_id=task.case_id AND (w.task_id IS NULL OR w.task_id=p_task)) OR w.run_id=prior.run_id)) THEN
    PERFORM core.fail_closed('completion_requirements_unmet','mandatory wait pending');
  END IF;
  IF NOT EXISTS (SELECT FROM core.checkpoints cp JOIN core.work_attempts a USING(tenant_id,attempt_id)
      WHERE cp.tenant_id=t AND cp.checkpoint_id::text=prior.payload#>>'{resume,checkpointId}'
        AND cp.work_item_id=prior.work_item_id AND a.lifecycle='parked'
        AND cp.execution_id::text=prior.payload#>>'{resume,priorExecutionId}') THEN
    PERFORM core.fail_closed('validation_failed','park checkpoint binding');
  END IF;
  PERFORM core.require_queue_handoff();
  INSERT INTO core.work_items(tenant_id,work_item_id,run_id,task_id,case_id,definition_id,queue_name,
      parent_work_item_id,root_work_item_id,generation,priority,max_attempts,payload)
    VALUES(t,p_work,prior.run_id,prior.task_id,prior.case_id,prior.definition_id,prior.queue_name,
      prior.work_item_id,coalesce(prior.root_work_item_id,prior.work_item_id),prior.generation+1,
      prior.priority,prior.max_attempts,prior.payload);
  UPDATE core.work_items SET lifecycle='settled',settlement_kind='continued',updated_at=clock_timestamp()
    WHERE tenant_id=t AND work_item_id=prior.work_item_id;
  UPDATE core.runs SET lifecycle='queued',version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=prior.run_id AND lifecycle='waiting';
  result := jsonb_strip_nulls(jsonb_build_object('taskId',p_task,'caseId',prior.case_id,'runId',prior.run_id,
    'workItemId',p_work,'dispatchId',p_work,'checkpointId',prior.payload#>>'{resume,checkpointId}',
    'priorExecutionId',prior.payload#>>'{resume,priorExecutionId}',
    'parentShape','run_plus_task','rootWorkItemId',coalesce(prior.root_work_item_id,prior.work_item_id),
    'supersedesWorkItemId',prior.work_item_id));
  PERFORM core.record_work_event(t,'work.resumed',result,prior.case_id,p_task,prior.run_id,p_work);
  result := result || jsonb_build_object('dispatchesCreated',1);
  PERFORM core.finish_idempotency(t,actor,'tasks.resume',k,200,result,'work',p_work);
  RETURN result;
END $$;

-- Timeline over core.events. Tenant scope needs tenant_admin; case and task scope need case
-- participation; run and execution scope need run.events. Object timelines relied on
-- core.objects/event_objects, which the baseline removed, so they fail closed.
CREATE FUNCTION core.cmd_get_authorized_timeline(p_kind text, p_scope uuid, p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  lim integer := LEAST(GREATEST(coalesce(p_limit,4096),1),4096); after_seq bigint := 0;
  scope_id uuid := p_scope; c uuid; run uuid; items jsonb; fetched integer; last_seq bigint;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_purpose IS NOT NULL AND p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed','purpose');
  END IF;
  IF p_after IS NOT NULL AND p_after<>'' THEN
    IF p_after !~ '^[0-9]{1,18}$' THEN PERFORM core.fail_closed('validation_failed','after'); END IF;
    after_seq := p_after::bigint;
  END IF;
  IF p_kind='tenant' THEN
    IF p_scope IS NOT NULL AND p_scope IS DISTINCT FROM t THEN PERFORM core.fail_closed('not_found','tenant'); END IF;
    IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id=t AND m.principal_id=actor
        AND m.role_name='tenant_admin' AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
      PERFORM core.fail_closed('not_found','tenant');
    END IF;
    scope_id := t;
  ELSIF p_kind='case' THEN
    PERFORM core.require_case_participant(p_scope);
  ELSIF p_kind='task' THEN
    SELECT case_id INTO c FROM core.tasks WHERE tenant_id=t AND task_id=p_scope;
    IF c IS NULL OR core.case_participant_role(t,actor,c) IS NULL THEN PERFORM core.fail_closed('not_found','task'); END IF;
  ELSIF p_kind='run' THEN
    PERFORM core.require_run_permission(p_scope,'run.events');
  ELSIF p_kind='execution' THEN
    SELECT run_id INTO run FROM core.executions WHERE tenant_id=t AND execution_id=p_scope;
    IF run IS NULL OR NOT core.run_permitted(t,actor,run,'run.events') THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  ELSIF p_kind='object' THEN
    PERFORM core.fail_closed('not_found','object');
  ELSE
    PERFORM core.fail_closed('validation_failed','timeline scope');
  END IF;
  SELECT coalesce(jsonb_agg(item ORDER BY seq) FILTER (WHERE rn<=lim),'[]'::jsonb), count(*),
         max(seq) FILTER (WHERE rn<=lim) INTO items, fetched, last_seq
    FROM (SELECT e.seq, row_number() OVER (ORDER BY e.seq) rn, jsonb_build_object('eventId',e.event_id,
        'typeKey',e.event_type,'typeVersion',1,
        'occurredAt',to_char(e.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'classification','internal','classificationRegistryVersion',1,'retentionRegistryVersion',1,
        'retentionProfileVersion',1,'payload',e.payload,'objectLinks','[]'::jsonb,
        'streamKey',CASE p_kind WHEN 'tenant' THEN 'tenant-audit' ELSE p_kind||':'||p_scope::text END,
        'position',e.seq,'redaction',jsonb_build_object('policyVersion',1,'payloadRedacted',false,
          'linksRedacted',false,'payloadArtifactRedacted',false,'digest',encode(e.payload_sha256,'hex'))) item
      FROM core.events e WHERE e.tenant_id=t AND e.seq>after_seq AND (p_kind='tenant'
        OR (p_kind='case' AND (e.case_id=p_scope OR (e.case_id IS NULL AND e.payload->>'caseId'=p_scope::text)))
        OR (p_kind='task' AND (e.task_id=p_scope OR (e.task_id IS NULL AND e.payload->>'taskId'=p_scope::text)))
        OR (p_kind='run' AND (e.run_id=p_scope OR (e.run_id IS NULL AND e.payload->>'runId'=p_scope::text)))
        OR (p_kind='execution' AND (e.execution_id=p_scope OR e.payload->>'executionId'=p_scope::text)))
      ORDER BY e.seq LIMIT lim+1) page;
  RETURN jsonb_strip_nulls(jsonb_build_object('scopeKind',p_kind,'scopeId',scope_id,'redactionPolicyVersion',1,
    'items',items,'after',CASE WHEN fetched>lim THEN last_seq::text END));
END $$;

-- 000096 graph: participants, intakes, tasks, permitted runs, waits and actions of the case.
-- Artifact links and object relationships were removed with core.objects.
CREATE FUNCTION core.cmd_get_case_graph(p_case uuid, p_limit integer DEFAULT NULL, p_after text DEFAULT NULL,
  p_edge_limit integer DEFAULT NULL, p_edge_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); c core.cases;
  lim integer := LEAST(GREATEST(coalesce(p_limit,100),1),4096);
  elim integer := LEAST(GREATEST(coalesce(p_edge_limit,p_limit,100),1),4096);
  nodes jsonb; edges jsonb; fetched integer; cursor_key text; efetched integer; ecursor text;
  root text := 'case:'||p_case::text;
BEGIN
  c := core.require_case_participant(p_case);
  IF p_after IS NOT NULL AND (char_length(p_after)>512 OR (p_after<>'end' AND p_after !~ '^[a-z_]+:[0-9a-f-]{36}$')) THEN
    PERFORM core.fail_closed('validation_failed','after');
  END IF;
  IF p_edge_after IS NOT NULL AND (char_length(p_edge_after)>512
      OR (p_edge_after<>'end' AND p_edge_after !~ '^[a-z_-]+:[0-9a-f-]{36}$')) THEN
    PERFORM core.fail_closed('validation_failed','edge after');
  END IF;
  IF p_purpose IS NOT NULL AND p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed','purpose');
  END IF;
  WITH all_nodes(node, edge) AS (
    SELECT jsonb_build_object('nodeId','participant:'||p.principal_id,'kind','participant','refId',p.principal_id,'summary',p.role),
      jsonb_build_object('edgeId','participant:'||p.principal_id,'fromNodeId',root,'toNodeId','participant:'||p.principal_id,'kind','participates')
      FROM (SELECT owner_principal_id principal_id,'owner' role FROM core.cases
          WHERE tenant_id=t AND case_id=p_case AND owner_principal_id IS NOT NULL
        UNION SELECT principal_id,role FROM core.case_participants
          WHERE tenant_id=t AND case_id=p_case AND removed_at IS NULL) p
    UNION ALL SELECT jsonb_build_object('nodeId','intake:'||i.intake_id,'kind','intake','refId',i.intake_id,
        'summary',i.source_kind,'lifecycle',i.status),
      jsonb_build_object('edgeId','intake:'||i.intake_id,'fromNodeId',root,'toNodeId','intake:'||i.intake_id,'kind','resolved_from')
      FROM core.case_intakes i WHERE i.tenant_id=t AND i.case_id=p_case
    UNION ALL SELECT jsonb_build_object('nodeId','task:'||x.task_id,'kind','task','refId',x.task_id,'summary',x.title,
        'lifecycle',core.task_api_lifecycle(x.lifecycle),'version',x.version),
      jsonb_build_object('edgeId','task:'||x.task_id,'fromNodeId',root,'toNodeId','task:'||x.task_id,'kind','contains')
      FROM core.tasks x WHERE x.tenant_id=t AND x.case_id=p_case
    UNION ALL SELECT jsonb_build_object('nodeId','run:'||r.run_id,'kind','run','refId',r.run_id,'summary',r.lifecycle,
        'lifecycle',r.lifecycle,'version',r.version),
      jsonb_build_object('edgeId','run:'||r.run_id,'fromNodeId',root,'toNodeId','run:'||r.run_id,'kind','work_run')
      FROM core.runs r WHERE r.tenant_id=t AND (r.case_id=p_case OR EXISTS (SELECT FROM core.work_items w
          WHERE w.tenant_id=t AND w.run_id=r.run_id AND w.case_id=p_case))
        AND core.run_permitted(t,actor,r.run_id,'run.read')
    UNION ALL SELECT jsonb_build_object('nodeId','wait:'||w.wait_id,'kind','wait','refId',w.wait_id,
        'summary',core.wait_api_kind(w.wait_kind),'lifecycle',CASE w.status WHEN 'waiting' THEN 'pending' ELSE w.status END,
        'version',w.version),
      jsonb_build_object('edgeId','wait:'||w.wait_id,'fromNodeId',CASE WHEN w.task_id IS NULL THEN root
        ELSE 'task:'||w.task_id END,'toNodeId','wait:'||w.wait_id,'kind','waits_on')
      FROM core.waits w WHERE w.tenant_id=t AND w.case_id=p_case
    UNION ALL SELECT jsonb_build_object('nodeId','action:'||a.action_id,'kind','action','refId',a.action_id,
        'summary',a.action_type,'lifecycle',a.lifecycle,'version',a.version),
      jsonb_build_object('edgeId','action:'||a.action_id,'fromNodeId',root,'toNodeId','action:'||a.action_id,'kind','action')
      FROM core.actions a WHERE a.tenant_id=t AND a.case_id=p_case),
  unique_nodes AS (SELECT DISTINCT ON (node->>'nodeId') node, node->>'nodeId' k FROM all_nodes ORDER BY node->>'nodeId', node::text),
  unique_edges AS (SELECT DISTINCT ON (edge->>'edgeId') edge, edge->>'edgeId' k FROM all_nodes ORDER BY edge->>'edgeId', edge::text),
  node_page AS (SELECT node, k, row_number() OVER (ORDER BY k) rn FROM unique_nodes
      WHERE p_after IS DISTINCT FROM 'end' AND (p_after IS NULL OR k>p_after)),
  edge_page AS (SELECT edge, k, row_number() OVER (ORDER BY k) rn FROM unique_edges
      WHERE p_edge_after IS DISTINCT FROM 'end' AND (p_edge_after IS NULL OR k>p_edge_after))
  SELECT coalesce((SELECT jsonb_agg(node ORDER BY k) FROM node_page WHERE rn<=lim),'[]'::jsonb),
    coalesce((SELECT jsonb_agg(edge ORDER BY k) FROM edge_page WHERE rn<=elim),'[]'::jsonb),
    (SELECT count(*) FROM node_page), (SELECT max(k) FROM node_page WHERE rn<=lim),
    (SELECT count(*) FROM edge_page), (SELECT max(k) FROM edge_page WHERE rn<=elim)
    INTO nodes, edges, fetched, cursor_key, efetched, ecursor;
  RETURN jsonb_strip_nulls(jsonb_build_object('caseId',p_case,'case',core.case_json(c),'redactionPolicyVersion',1,
    'nodes',nodes,'edges',edges,
    'after',CASE WHEN fetched>lim THEN cursor_key WHEN efetched>elim THEN 'end' END,
    'edgeAfter',CASE WHEN efetched>elim THEN ecursor WHEN fetched>lim THEN 'end' END));
END $$;

CREATE FUNCTION core.cmd_create_case_start_template(p_key text, p_version integer, p_installation uuid,
  p_tasks jsonb, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); spec jsonb;
  tasks jsonb := '[]'::jsonb; tpl core.case_start_templates; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.lock_request_key(t,actor,'case_start_templates.create',k);
  result := core.claim_idempotency(t,actor,'case_start_templates.create',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF p_key IS NULL OR p_key !~ '^[a-z][a-z0-9._-]{1,127}$' OR p_version IS NULL OR p_version<1
     OR jsonb_typeof(p_tasks) IS DISTINCT FROM 'array' OR jsonb_array_length(p_tasks) NOT BETWEEN 1 AND 32 THEN
    PERFORM core.fail_closed('validation_failed','case start template');
  END IF;
  FOR spec IN SELECT value FROM jsonb_array_elements(p_tasks) LOOP
    IF jsonb_typeof(spec)<>'object' OR jsonb_typeof(spec->'title') IS DISTINCT FROM 'string'
       OR char_length(btrim(spec->>'title')) NOT BETWEEN 1 AND 256
       OR (spec ? 'required' AND jsonb_typeof(spec->'required')<>'boolean')
       OR spec - ARRAY['title','required'] <> '{}'::jsonb THEN
      PERFORM core.fail_closed('validation_failed','case start template task');
    END IF;
    tasks := tasks || jsonb_build_array(jsonb_build_object('title',btrim(spec->>'title'),
      'required',coalesce((spec->>'required')::boolean,true)));
  END LOOP;
  IF p_installation IS NOT NULL AND NOT EXISTS (SELECT FROM core.agent_installations
      WHERE tenant_id=t AND installation_id=p_installation AND lifecycle='active') THEN
    PERFORM core.fail_closed('not_found','installation');
  END IF;
  INSERT INTO core.case_start_templates(tenant_id,template_key,template_version,installation_id,tasks)
    VALUES(t,p_key,p_version,p_installation,tasks) ON CONFLICT (tenant_id,template_key,template_version) DO NOTHING;
  SELECT * INTO tpl FROM core.case_start_templates WHERE tenant_id=t AND template_key=p_key AND template_version=p_version;
  IF tpl.installation_id IS DISTINCT FROM p_installation OR tpl.tasks IS DISTINCT FROM tasks THEN
    PERFORM core.fail_closed('idempotency_conflict','case start template');
  END IF;
  result := jsonb_strip_nulls(jsonb_build_object('templateKey',tpl.template_key,'templateVersion',tpl.template_version,
    'installationId',tpl.installation_id,'tasks',tpl.tasks,
    'createdAt',to_char(tpl.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  PERFORM core.finish_idempotency(t,actor,'case_start_templates.create',k,201,result,'case_start_template',NULL);
  RETURN result;
END $$;

-- 000077/000113/000143: cancel needs run.cancel, an active recovery mode and no processing item.
CREATE FUNCTION core.cmd_cancel_run(p_run uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; actor uuid := core.current_principal_id(); r core.runs; result jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  t := core.require_run_permission(p_run,'run.cancel');
  IF EXISTS (SELECT FROM core.processing_items WHERE tenant_id=t AND run_id=p_run) THEN
    PERFORM core.fail_closed('invalid_transition','processing outcome required');
  END IF;
  PERFORM core.lock_request_key(t,actor,'runs.cancel',k);
  result := core.claim_idempotency(t,actor,'runs.cancel',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO r FROM core.runs WHERE tenant_id=t AND run_id=p_run FOR UPDATE;
  IF p_version IS DISTINCT FROM r.version THEN PERFORM core.fail_closed('version_conflict','run version'); END IF;
  IF r.lifecycle IN ('succeeded','failed','cancelled') THEN PERFORM core.fail_closed('invalid_transition',r.lifecycle); END IF;
  UPDATE core.runs SET lifecycle='cancelled',finished_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=p_run RETURNING * INTO r;
  PERFORM core.record_work_event(t,'run.cancelled',jsonb_build_object('runId',p_run),r.case_id,r.task_id,p_run);
  result := jsonb_build_object('runId',p_run,'lifecycle','cancelled','version',r.version,
    'installationId',r.installation_id,'versionId',r.version_id);
  PERFORM core.finish_idempotency(t,actor,'runs.cancel',k,200,result,'run',p_run);
  RETURN result;
END $$;

-- 000119/000188: the pg-boss jobs of the run's unsettled work, then (after the caller cancelled
-- them on the same connection) the core settlement of that work.
CREATE FUNCTION core.queue_run_cancel_jobs(p_run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; w core.work_items; jobs jsonb := '[]'::jsonb;
BEGIN
  t := core.require_run_permission(p_run,'run.cancel');
  FOR w IN SELECT * FROM core.work_items WHERE tenant_id=t AND run_id=p_run AND job_id IS NOT NULL
      AND lifecycle IN ('queued','claimed') ORDER BY work_item_id FOR UPDATE LOOP
    IF NOT EXISTS (SELECT FROM pgboss.job WHERE name=w.queue_name AND id=w.job_id
        AND state IN ('created','active','retry')) THEN
      PERFORM core.fail_closed('invalid_transition','queue cancellation target');
    END IF;
    jobs := jobs || jsonb_build_array(jsonb_build_object('queueName',w.queue_name,'jobId',w.job_id));
  END LOOP;
  RETURN jobs;
END $$;

CREATE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; w core.work_items;
BEGIN
  t := core.require_run_permission(p_run,'run.cancel');
  FOR w IN SELECT * FROM core.work_items WHERE tenant_id=t AND run_id=p_run
      AND lifecycle IN ('queued','claimed','parked') ORDER BY work_item_id FOR UPDATE LOOP
    IF w.job_id IS NOT NULL AND w.lifecycle<>'parked' AND NOT EXISTS (SELECT FROM pgboss.job
        WHERE name=w.queue_name AND id=w.job_id AND state='cancelled') THEN
      PERFORM core.fail_closed('stale_attempt','queue not cancelled');
    END IF;
    UPDATE core.executions SET status='cancelled',finished_at=clock_timestamp()
      WHERE tenant_id=t AND work_item_id=w.work_item_id AND status='running';
    UPDATE core.work_attempts SET lifecycle='cancelled',finished_at=clock_timestamp()
      WHERE tenant_id=t AND work_item_id=w.work_item_id AND lifecycle='active';
    UPDATE core.work_items SET lifecycle='cancelled',settlement_kind='cancelled',updated_at=clock_timestamp()
      WHERE tenant_id=t AND work_item_id=w.work_item_id;
  END LOOP;
END $$;

CREATE FUNCTION core.cmd_grant_run_access(p_id uuid, p_run uuid, p_principal uuid, p_permissions text[], k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  t := core.require_run_permission(p_run,'run.grant');
  PERFORM core.lock_request_key(t,actor,'runs.grants.create',k);
  result := core.claim_idempotency(t,actor,'runs.grants.create',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.run_access_grants(tenant_id,grant_id,run_id,principal_id,permissions)
    VALUES(t,p_id,p_run,p_principal,p_permissions);
  PERFORM core.record_work_event(t,'run.grant.created',jsonb_build_object('runId',p_run,'grantId',p_id),NULL,NULL,p_run);
  result := jsonb_build_object('grantId',p_id,'principalId',p_principal,'permissions',to_jsonb(p_permissions));
  PERFORM core.finish_idempotency(t,actor,'runs.grants.create',k,201,result,'grant',p_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_revoke_run_grant(p_run uuid, p_grant uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid; actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  t := core.require_run_permission(p_run,'run.grant');
  PERFORM core.lock_request_key(t,actor,'runs.grants.revoke',k);
  result := core.claim_idempotency(t,actor,'runs.grants.revoke',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  UPDATE core.run_access_grants SET revoked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND grant_id=p_grant AND run_id=p_run AND revoked_at IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','grant'); END IF;
  PERFORM core.record_work_event(t,'run.grant.revoked',jsonb_build_object('runId',p_run,'grantId',p_grant),NULL,NULL,p_run);
  result := jsonb_build_object('grantId',p_grant,'revoked',true);
  PERFORM core.finish_idempotency(t,actor,'runs.grants.revoke',k,200,result,'grant',p_grant);
  RETURN result;
END $$;

-- 000109: newest-first leaves of the work lineage the principal may read (case participation
-- and run.read). A cancelled item projects as settled, its settlementKind says why.
CREATE FUNCTION core.queue_project_work_item(w core.work_items) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('workItemId',w.work_item_id,'rootWorkItemId',coalesce(w.root_work_item_id,w.work_item_id),
    'supersedesWorkItemId',w.parent_work_item_id,
    'parentShape',CASE WHEN w.task_id IS NOT NULL THEN 'run_plus_task' ELSE 'run' END,
    'runId',w.run_id,'caseId',w.case_id,'taskId',w.task_id,
    'lifecycle',CASE w.lifecycle WHEN 'cancelled' THEN 'settled' ELSE w.lifecycle END,
    'generation',w.generation,'settlementKind',w.settlement_kind,'dispatchId',w.work_item_id,
    'attemptId',a.attempt_id,
    'leaseExpiresAt',to_char(a.lease_expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'updatedAt',to_char(w.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
  FROM (SELECT NULL) x LEFT JOIN core.work_attempts a ON a.tenant_id=w.tenant_id
    AND a.work_item_id=w.work_item_id AND a.lifecycle='active';
$$;
CREATE FUNCTION core.list_queue_projection(dead boolean, p_limit integer, p_after text, p_purpose text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  lim integer := LEAST(GREATEST(coalesce(p_limit,100),1),1000); items jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF p_after IS NOT NULL AND p_after !~ '^[0-9a-f-]{36}$' THEN PERFORM core.fail_closed('validation_failed','queue cursor'); END IF;
  IF p_purpose IS NOT NULL AND p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$' THEN PERFORM core.fail_closed('validation_failed','purpose'); END IF;
  SELECT coalesce(jsonb_agg(core.queue_project_work_item(w) ORDER BY w.work_item_id DESC),'[]'::jsonb) INTO items
    FROM core.work_items w WHERE w.tenant_id=t AND w.work_item_id IN (SELECT v.work_item_id FROM core.work_items v
      WHERE v.tenant_id=t AND (v.case_id IS NULL OR core.case_participant_role(t,actor,v.case_id) IS NOT NULL)
        AND core.run_permitted(t,actor,v.run_id,'run.read')
        AND (v.lifecycle='dead')=dead AND (p_after IS NULL OR v.work_item_id::text<p_after)
        AND NOT EXISTS (SELECT FROM core.work_items s WHERE s.tenant_id=v.tenant_id AND s.parent_work_item_id=v.work_item_id)
      ORDER BY v.work_item_id DESC LIMIT lim);
  RETURN jsonb_strip_nulls(jsonb_build_object('items',items,
    'after',CASE WHEN jsonb_array_length(items)=lim THEN items->(lim-1)->>'workItemId' END));
END $$;
CREATE FUNCTION core.cmd_list_queue_items(p_limit integer DEFAULT NULL, p_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT core.list_queue_projection(false,p_limit,p_after,p_purpose);
$$;
CREATE FUNCTION core.cmd_list_dead_letter_work(p_limit integer DEFAULT NULL, p_after text DEFAULT NULL, p_purpose text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT core.list_queue_projection(true,p_limit,p_after,p_purpose);
$$;

-- 000110: a dead leaf continues as a queued successor of the same lineage. Case work needs
-- participation, run work needs run.cancel. A failed task whose work has no other dead
-- leaf resumes as in_progress, and the dead item's attention closes as redriven.
CREATE FUNCTION core.cmd_redrive_dead_work(p_work uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); dead core.work_items;
  successor uuid := gen_random_uuid(); reopened boolean := false; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.queue_require_recovery_active();
  PERFORM core.lock_request_key(t,actor,'queue.redrive',k);
  result := core.claim_idempotency(t,actor,'queue.redrive',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO dead FROM core.work_items w WHERE w.tenant_id=t AND w.work_item_id=p_work AND w.lifecycle='dead'
    AND NOT EXISTS (SELECT FROM core.work_items s WHERE s.tenant_id=w.tenant_id AND s.parent_work_item_id=w.work_item_id);
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','dead work'); END IF;
  IF dead.case_id IS NOT NULL THEN PERFORM core.require_case_participant(dead.case_id,true); END IF;
  PERFORM core.require_run_permission(dead.run_id,'run.cancel');
  SELECT * INTO dead FROM core.work_items WHERE tenant_id=t AND work_item_id=p_work FOR UPDATE;
  PERFORM core.require_queue_handoff();
  INSERT INTO core.work_items(tenant_id,work_item_id,run_id,task_id,case_id,definition_id,queue_name,
      parent_work_item_id,root_work_item_id,generation,priority,max_attempts,payload)
    VALUES(t,successor,dead.run_id,dead.task_id,dead.case_id,dead.definition_id,dead.queue_name,dead.work_item_id,
      coalesce(dead.root_work_item_id,dead.work_item_id),dead.generation+1,dead.priority,dead.max_attempts,
      dead.payload||jsonb_build_object('redriveOfWorkItemId',dead.work_item_id,'retryPolicyVersion',1));
  IF dead.case_id IS NOT NULL THEN
    UPDATE core.attention_items SET status='resolved',resolved_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=t AND attention_id=dead.work_item_id AND status IN ('open','acknowledged');
    IF FOUND THEN
      PERFORM core.record_work_event(t,'attention.resolved',jsonb_build_object('attentionId',dead.work_item_id,
        'workItemId',dead.work_item_id,'resolution','redriven'),dead.case_id,dead.task_id);
    END IF;
  END IF;
  IF dead.task_id IS NOT NULL THEN
    UPDATE core.tasks x SET lifecycle='running',settled_at=NULL,version=x.version+1,updated_at=clock_timestamp()
      WHERE x.tenant_id=t AND x.task_id=dead.task_id AND x.lifecycle='failed' AND NOT EXISTS (SELECT FROM core.work_items l
        WHERE l.tenant_id=t AND l.task_id=x.task_id AND l.work_item_id NOT IN (successor,dead.work_item_id)
          AND (l.lifecycle='dead' OR (l.lifecycle='settled' AND l.settlement_kind IN ('failed','cancelled')))
          AND NOT EXISTS (SELECT FROM core.work_items s WHERE s.tenant_id=l.tenant_id AND s.parent_work_item_id=l.work_item_id));
    reopened := FOUND;
    IF reopened THEN
      PERFORM core.record_work_event(t,'task.transitioned',jsonb_build_object('taskId',dead.task_id,
        'lifecycle','in_progress','reason','work_redriven','workItemId',successor),dead.case_id,dead.task_id);
    END IF;
  END IF;
  result := jsonb_build_object('workItemId',successor,'dispatchId',successor,
    'rootWorkItemId',coalesce(dead.root_work_item_id,dead.work_item_id),'supersedesWorkItemId',dead.work_item_id,
    'generation',dead.generation+1,'lifecycle','queued','taskReopened',reopened);
  PERFORM core.record_work_event(t,'work.redriven',result-'taskReopened'||jsonb_build_object('retryPolicyVersion',1),
    dead.case_id,dead.task_id,dead.run_id,successor);
  result := result || jsonb_build_object('dispatchesCreated',1);
  PERFORM core.finish_idempotency(t,actor,'queue.redrive',k,200,result,'work',successor);
  RETURN result;
END $$;

-- Helpers stay private; each command is executable only by the roles whose TypeScript
-- caller invokes it.
REVOKE ALL ON FUNCTION core.task_api_lifecycle(text), core.task_store_lifecycle(text), core.wait_api_kind(text),
  core.case_json(core.cases), core.wait_json(core.waits),
  core.record_work_event(uuid,text,jsonb,uuid,uuid,uuid,uuid), core.case_participant_role(uuid,uuid,uuid),
  core.require_case_participant(uuid,boolean), core.run_permitted(uuid,uuid,uuid,text),
  core.require_run_permission(uuid,text), core.completion_unmet(uuid,uuid), core.expire_due_waits(uuid,uuid),
  core.dependency_condition_satisfied(text,text), core.task_all_dependencies_satisfied(uuid,uuid),
  core.evaluate_dependency_successors(uuid,uuid,text), core.queue_project_work_item(core.work_items),
  core.list_queue_projection(boolean,integer,text,text), core.require_queue_handoff() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.cmd_get_case(uuid), core.cmd_transition_case(uuid,bigint,text,text,bytea),
  core.cmd_complete_case(uuid,bigint,text,bytea), core.cmd_cancel_case(uuid,bigint,text,bytea),
  core.cmd_reopen_case(uuid,bigint,text,bytea), core.cmd_mutate_participant(uuid,uuid,uuid,text,boolean,text,bytea),
  core.cmd_transition_task(uuid,bigint,text,text,bytea), core.cmd_assign_task(uuid,uuid,uuid,text,bytea),
  core.cmd_add_task_dependency(uuid,uuid,uuid,text,text,bytea),
  core.cmd_create_wait(uuid,uuid,uuid,text,timestamptz,boolean,text,bytea), core.cmd_finish_wait(uuid,text,text,bytea),
  core.cmd_request_attention(uuid,uuid,text,text,bytea), core.cmd_resolve_attention(uuid,text,bytea),
  core.cmd_resume_task(uuid,uuid,uuid,text,bytea), core.cmd_get_authorized_timeline(text,uuid,integer,text,text),
  core.cmd_get_case_graph(uuid,integer,text,integer,text,text),
  core.cmd_create_case_start_template(text,integer,uuid,jsonb,text,bytea),
  core.cmd_cancel_run(uuid,bigint,text,bytea), core.queue_run_cancel_jobs(uuid), core.queue_finalize_run_cancel(uuid),
  core.cmd_grant_run_access(uuid,uuid,uuid,text[],text,bytea), core.cmd_revoke_run_grant(uuid,uuid,text,bytea),
  core.cmd_list_queue_items(integer,text,text), core.cmd_list_dead_letter_work(integer,text,text),
  core.cmd_redrive_dead_work(uuid,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case(uuid), core.cmd_transition_case(uuid,bigint,text,text,bytea),
  core.cmd_complete_case(uuid,bigint,text,bytea), core.cmd_cancel_case(uuid,bigint,text,bytea),
  core.cmd_reopen_case(uuid,bigint,text,bytea), core.cmd_mutate_participant(uuid,uuid,uuid,text,boolean,text,bytea),
  core.cmd_transition_task(uuid,bigint,text,text,bytea), core.cmd_assign_task(uuid,uuid,uuid,text,bytea),
  core.cmd_add_task_dependency(uuid,uuid,uuid,text,text,bytea),
  core.cmd_create_wait(uuid,uuid,uuid,text,timestamptz,boolean,text,bytea), core.cmd_finish_wait(uuid,text,text,bytea),
  core.cmd_request_attention(uuid,uuid,text,text,bytea), core.cmd_resolve_attention(uuid,text,bytea),
  core.cmd_resume_task(uuid,uuid,uuid,text,bytea), core.cmd_get_authorized_timeline(text,uuid,integer,text,text),
  core.cmd_get_case_graph(uuid,integer,text,integer,text,text),
  core.cmd_create_case_start_template(text,integer,uuid,jsonb,text,bytea),
  core.cmd_grant_run_access(uuid,uuid,uuid,text[],text,bytea), core.cmd_revoke_run_grant(uuid,uuid,text,bytea),
  core.cmd_list_queue_items(integer,text,text), core.cmd_list_dead_letter_work(integer,text,text),
  core.cmd_redrive_dead_work(uuid,text,bytea) TO agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) TO agentdb_api, agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.queue_run_cancel_jobs(uuid), core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;
