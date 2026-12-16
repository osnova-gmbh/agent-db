-- Close processing items of a retained installation whose source content is already
-- completed elsewhere, so the retained cohort can be retired without replaying work.
--
-- An item may be closed only when all of these hold:
--   * its run belongs to the stated installation, and that installation is retained;
--   * a different processing item with the same tenant and content is `completed`
--     in a run of a different installation, and is named as the superseding item;
--   * no work attempt of the item is active, and no human decision is unresolved;
--   * every action bound to its work is terminal, or is waiting in review without an
--     active attempt or a provider-resource reservation.
--
-- Closing never deletes history. It records the exact previous state in an immutable
-- event, cancels the remaining queue job, and moves the item to `completed` with
-- reason `superseded_by_processing`; the work item settles as `superseded`.
-- Actions still waiting in review are cancelled with reason `superseded_by_processing`
-- after the same checks; their provider evidence and attempts stay unchanged.
--
-- The command is reserved for the platform host (coordinator role), like
-- `core.cmd_confirm_provider_executor_stopped`. There is no worker HTTP route.

INSERT INTO core.event_types(type_key,display_name)
VALUES('processing.superseded','Content processing closed as superseded')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('processing.superseded',1,
  '{"version":1,"typeKey":"processing.superseded"}'::jsonb)
ON CONFLICT DO NOTHING;
INSERT INTO core.event_types(type_key,display_name)
VALUES('action.superseded','Action closed as superseded by completed processing')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('action.superseded',1,
  '{"version":1,"typeKey":"action.superseded"}'::jsonb)
ON CONFLICT DO NOTHING;

CREATE FUNCTION core.cmd_close_superseded_processing(
  p_tenant uuid,p_processing uuid,p_superseding uuid,p_installation uuid,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v core.processing_items; v_previous core.processing_items; v_by core.processing_items;
  v_run core.runs; v_by_run core.runs; v_install core.agent_installations;
  v_work core.work_items; v_dispatch core.queue_dispatches; v_action core.actions;
  v_job record; v_closed_actions jsonb:='[]'::jsonb;
BEGIN
  PERFORM core.adopt_system_context();
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed','closure reason'); END IF;
  SELECT * INTO v FROM core.processing_items
   WHERE tenant_id=p_tenant AND processing_id=p_processing FOR UPDATE;
  IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
  IF v.state='completed' THEN
    IF v.reason_code='superseded_by_processing' THEN
      RETURN core.processing_item_json(v)||jsonb_build_object('closedActions','[]'::jsonb);
    END IF;
    PERFORM core.fail_closed('invalid_transition','processing already completed');
  END IF;
  SELECT * INTO v_run FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id FOR UPDATE;
  SELECT * INTO v_install FROM core.agent_installations
   WHERE tenant_id=v.tenant_id AND installation_id=v_run.installation_id;
  IF v_run.installation_id IS DISTINCT FROM p_installation
    OR v_install.status IS DISTINCT FROM 'retained' THEN
    PERFORM core.fail_closed('invalid_transition','retained installation required'); END IF;
  SELECT * INTO v_by FROM core.processing_items
   WHERE tenant_id=v.tenant_id AND processing_id=p_superseding;
  SELECT * INTO v_by_run FROM core.runs WHERE tenant_id=v_by.tenant_id AND run_id=v_by.run_id;
  IF v_by.processing_id IS NULL OR v_by.processing_id=v.processing_id
    OR v_by.state<>'completed' OR v_by.content_sha256<>v.content_sha256
    OR v_by_run.installation_id IS NULL OR v_by_run.installation_id=v_run.installation_id THEN
    PERFORM core.fail_closed('invalid_transition','completed superseding processing required');
  END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM core.work_attempts
     WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id AND lifecycle='active') THEN
    PERFORM core.fail_closed('invalid_transition','active processing attempt'); END IF;
  IF EXISTS(SELECT 1 FROM core.human_decision_requests
     WHERE tenant_id=v.tenant_id AND processing_id=v.processing_id AND state<>'continued') THEN
    PERFORM core.fail_closed('invalid_transition','managed decision unresolved'); END IF;
  FOR v_action IN SELECT a.* FROM core.actions a
    JOIN core.action_work_bindings b ON b.tenant_id=a.tenant_id AND b.action_id=a.action_id
   WHERE b.tenant_id=v.tenant_id AND b.work_item_id=v.work_item_id
     AND a.lifecycle NOT IN ('succeeded','failed','rejected','cancelled')
   ORDER BY a.action_id FOR UPDATE OF a
  LOOP
    IF v_action.lifecycle<>'review_required'
      OR EXISTS(SELECT 1 FROM core.action_attempts
         WHERE tenant_id=v_action.tenant_id AND action_id=v_action.action_id AND lifecycle='active')
      OR EXISTS(SELECT 1 FROM core.provider_resource_ownership
         WHERE tenant_id=v_action.tenant_id AND action_id=v_action.action_id) THEN
      PERFORM core.fail_closed('invalid_transition','unsettled action');
    END IF;
    UPDATE core.actions SET lifecycle='cancelled',review_reason='superseded_by_processing',
      current_attempt_id=NULL,version=version+1,updated_at=core.now()
     WHERE tenant_id=v_action.tenant_id AND action_id=v_action.action_id;
    PERFORM core.append_event(v_action.tenant_id,gen_random_uuid(),'action.superseded',
      jsonb_build_object('actionId',v_action.action_id,'previousLifecycle',v_action.lifecycle,
        'previousReviewReason',v_action.review_reason,'processingId',v.processing_id,
        'supersedingProcessingId',v_by.processing_id,'reason',p_reason),
      v_action.action_id,'subject',NULL,NULL,NULL,NULL);
    v_closed_actions:=v_closed_actions||jsonb_build_array(v_action.action_id);
  END LOOP;
  FOR v_dispatch IN SELECT * FROM core.queue_dispatches
   WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id
     AND lifecycle IN ('pending','published') ORDER BY dispatch_id FOR UPDATE
  LOOP
    IF v_dispatch.pgboss_job_id IS NOT NULL THEN
      SELECT id,state INTO v_job FROM pgboss.job
       WHERE name=v_dispatch.queue_name AND id=v_dispatch.pgboss_job_id FOR UPDATE;
      IF v_job.id IS NOT NULL AND v_job.state='active' THEN
        PERFORM core.fail_closed('invalid_transition','queue delivery active'); END IF;
      IF v_job.id IS NOT NULL AND v_job.state IN ('created','retry') THEN
        UPDATE pgboss.job SET state='cancelled',completed_on=now()
         WHERE name=v_dispatch.queue_name AND id=v_dispatch.pgboss_job_id;
      END IF;
    END IF;
    UPDATE core.queue_dispatches SET lifecycle='settled'
     WHERE tenant_id=v.tenant_id AND dispatch_id=v_dispatch.dispatch_id;
  END LOOP;
  UPDATE core.executions SET lifecycle='interrupted',version=version+1,updated_at=core.now()
   WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id AND lifecycle='running';
  IF v_work.lifecycle<>'settled' THEN
    UPDATE core.work_items SET lifecycle='settled',settlement_kind='superseded',
      current_attempt_id=NULL,version=version+1,updated_at=core.now()
     WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id;
  END IF;
  IF v_run.lifecycle NOT IN ('succeeded','failed','cancelled') THEN
    UPDATE core.runs SET lifecycle='cancelled',version=version+1,updated_at=core.now()
     WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
  END IF;
  v_previous:=v;
  UPDATE core.processing_items SET state='completed',reason_code='superseded_by_processing',
    retry_at=NULL,awaited_action_id=NULL,version=version+1
   WHERE tenant_id=v.tenant_id AND processing_id=v.processing_id RETURNING * INTO v;
  PERFORM core.append_work_shape_attributed_event(v.tenant_id,gen_random_uuid(),'processing.superseded',
    jsonb_build_object('actorPrincipalId',core.current_principal_id(),
      'previous',core.processing_item_json(v_previous),'current',core.processing_item_json(v),
      'supersedingProcessingId',v_by.processing_id,'supersedingInstallationId',v_by_run.installation_id,
      'closedActionIds',v_closed_actions,'reason',p_reason),
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
  RETURN core.processing_item_json(v)||jsonb_build_object('closedActions',v_closed_actions);
END; $$;
ALTER FUNCTION core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text)
  FROM PUBLIC,agentdb_api,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.cmd_close_superseded_processing(uuid,uuid,uuid,uuid,text)
  TO agentdb_coordinator;

-- SQL-only host command; the published HTTP API contract is unchanged.
