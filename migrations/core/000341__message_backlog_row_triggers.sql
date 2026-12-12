-- Backlog counting per row, only for rows that enter or leave 'pending'.
--
-- Migrations 260 and 280 keep each caller's pending count in core.message_caller_backlog
-- (admitted) and core.message_caller_released (released) with three statement triggers on
-- core.message_outbound. Each fires once per INSERT, UPDATE or DELETE statement, builds
-- its transition tables and runs a grouped upsert into the counter tables, whatever the
-- statement changed. That fixed cost is paid once per batch call. Many callers that each
-- send a few messages a second form batches of one message, so it is paid once per
-- message in every admit, claim and settle. Measured on the isolated batch commands
-- (scripts/message-load/ops.mjs, one message per call), the triggers were 0.43 ms of the
-- 0.97 ms admission statement, 0.39 of 0.78 ms in settlement and 0.16 of 0.55 ms in claim.
-- Claim pays it although a claim changes no pending count.
--
-- The statement triggers are replaced by row triggers with a WHEN condition, which
-- PostgreSQL evaluates without calling the function:
--
-- - insert of a pending row: the caller's admitted count grows by one;
-- - update that moves a row into or out of 'pending': admitted or released grows by one;
--   claim marks rows attempted and leaves them pending, so it fires nothing;
-- - delete of a pending row: released grows by one.
--
-- The counts stay exact. Every decrease belongs to a row that was pending, so a caller
-- can still never release more than it admitted; the check that fails such a change is
-- kept, per row. Admission still locks the caller's backlog row before it counts room
-- (migration 280), and the insert trigger adds to that row under the same lock. A row's
-- tenant and principal never change (core.guard_message_outbound_intent), so the old and
-- new row name the same caller. Row-level security on the counter tables applies as before.
--
-- core.count_message_backlog(), the statement trigger function, has no other caller and
-- is dropped.

CREATE FUNCTION core.count_message_backlog_row() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t uuid; p uuid; v_released bigint; v_pending bigint;
BEGIN
 IF TG_OP='DELETE' THEN t:=OLD.tenant_id; p:=OLD.principal_id;
 ELSE t:=NEW.tenant_id; p:=NEW.principal_id; END IF;
 IF TG_OP<>'DELETE' AND NEW.outcome='pending' THEN
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending) VALUES(t,p,1)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+1;
  RETURN NULL;
 END IF;
 INSERT INTO core.message_caller_released AS r(tenant_id,principal_id,released) VALUES(t,p,1)
  ON CONFLICT(tenant_id,principal_id) DO UPDATE SET released=r.released+1
  RETURNING r.released INTO v_released;
 SELECT b.pending INTO v_pending FROM core.message_caller_backlog b
  WHERE b.tenant_id=t AND b.principal_id=p;
 IF v_released>coalesce(v_pending,0) THEN
  PERFORM core.fail_closed('invalid_transition','message backlog released more than admitted');
 END IF;
 RETURN NULL;
END; $$;
ALTER FUNCTION core.count_message_backlog_row() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.count_message_backlog_row() FROM PUBLIC;

DROP TRIGGER message_backlog_insert ON core.message_outbound;
DROP TRIGGER message_backlog_update ON core.message_outbound;
DROP TRIGGER message_backlog_delete ON core.message_outbound;
DROP FUNCTION core.count_message_backlog();
CREATE TRIGGER message_backlog_insert_row AFTER INSERT ON core.message_outbound
 FOR EACH ROW WHEN (NEW.outcome='pending') EXECUTE FUNCTION core.count_message_backlog_row();
CREATE TRIGGER message_backlog_update_row AFTER UPDATE OF outcome ON core.message_outbound
 FOR EACH ROW WHEN ((OLD.outcome='pending') IS DISTINCT FROM (NEW.outcome='pending'))
 EXECUTE FUNCTION core.count_message_backlog_row();
CREATE TRIGGER message_backlog_delete_row AFTER DELETE ON core.message_outbound
 FOR EACH ROW WHEN (OLD.outcome='pending') EXECUTE FUNCTION core.count_message_backlog_row();
