-- A queue delivery that cannot obtain its provider resource after its bounded
-- pg-boss retry budget becomes an explicit human-review state. An uncertain
-- finance result never becomes a proven failure merely because work is blocked.
ALTER TABLE core.actions DROP CONSTRAINT actions_lifecycle_check;
ALTER TABLE core.actions ADD CONSTRAINT actions_lifecycle_check CHECK (lifecycle IN (
  'prepared','awaiting_approval','approved','rejected','cancelled',
  'dispatching','succeeded','failed','unknown','reconciliation_required',
  'retry_authorized','review_required'
));
INSERT INTO core.event_types(type_key,display_name)
VALUES('action.review_required','Action requires operator review')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('action.review_required',1,
  '{"version":1,"typeKey":"action.review_required"}'::jsonb)
ON CONFLICT DO NOTHING;
INSERT INTO core.event_types(type_key,display_name)
VALUES('processing.action_review_required','Content processing needs action review')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('processing.action_review_required',1,
  '{"version":1,"typeKey":"processing.action_review_required"}'::jsonb)
ON CONFLICT DO NOTHING;

CREATE FUNCTION core.queue_project_action_review(
  p_tenant uuid,p_action uuid,p_reason text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_item core.processing_items; v_work core.work_items;
BEGIN
  IF p_reason NOT IN ('queue_defer_exhausted','reconciliation_retry_exhausted',
    'approval_delivery_exhausted','approval_ignored') THEN
    PERFORM core.fail_closed('validation_failed','review reason'); END IF;
  UPDATE core.actions SET lifecycle='review_required',current_attempt_id=NULL,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND action_id=p_action;
  PERFORM core.append_event(p_tenant,gen_random_uuid(),'action.review_required',
    jsonb_build_object('actionId',p_action,'reason',p_reason),
    p_action,'subject',NULL,NULL,NULL,NULL);
  FOR v_item IN UPDATE core.processing_items p SET state='review_required',
    reason_code='action_'||p_reason,version=p.version+1
    FROM core.action_work_bindings b
    WHERE b.tenant_id=p_tenant AND b.action_id=p_action
      AND b.tenant_id=p.tenant_id AND b.work_item_id=p.work_item_id
      AND p.state='paused' AND p.reason_code='awaiting_action'
      AND p.awaited_action_id=p_action RETURNING p.*
  LOOP
    SELECT * INTO v_work FROM core.work_items
      WHERE tenant_id=v_item.tenant_id AND work_item_id=v_item.work_item_id;
    PERFORM core.append_work_shape_attributed_event(
      p_tenant,gen_random_uuid(),'processing.action_review_required',
      jsonb_build_object('actionId',p_action,'processingId',v_item.processing_id,
        'reason',p_reason),v_work.parent_shape,v_work.run_id,v_work.case_id,
      v_work.task_id,NULL,NULL,NULL,NULL);
  END LOOP;
END; $$;
ALTER FUNCTION core.queue_project_action_review(uuid,uuid,text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_project_action_review(uuid,uuid,text) FROM PUBLIC;
