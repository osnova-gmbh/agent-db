-- One successor per dead work item.
--
-- core.cmd_redrive_dead_work_before_human_decision (20261223000300) checks that the dead item
-- has no successor before it locks the row, and the numbered schema's unique index on the
-- superseded work item (000074) is not part of the baseline. Two redrives that start
-- together could both pass the check. The wrapper now locks the dead row first, so a second
-- redrive waits and then finds the successor of the first.

CREATE OR REPLACE FUNCTION core.cmd_redrive_dead_work(p_work uuid, k text, h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM core.work_items WHERE tenant_id = core.current_tenant_id()
     AND work_item_id = p_work FOR UPDATE;
  IF EXISTS (SELECT FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
      AND work_item_id = p_work AND state <> 'continued') THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound redrive');
  END IF;
  RETURN core.cmd_redrive_dead_work_before_human_decision(p_work, k, h);
END $$;
