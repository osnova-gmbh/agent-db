-- Skip the backlog counter on updates that do not change the outcome.
--
-- Migration 260 counts pending obligations with a statement trigger on UPDATE, which
-- runs core.count_message_backlog (a transition-table scan and an upsert) for every
-- claim, although a claim changes only attempted. PostgreSQL does not allow transition
-- tables on a trigger with a column list, so the update trigger becomes a row-level
-- trigger with WHEN (OLD.outcome IS DISTINCT FROM NEW.outcome): a claim-only update
-- fires nothing and does not touch core.message_caller_backlog. Settlement and
-- cancellation still change outcome, and the counter stays exact.
--
-- The row function applies the same net change as the statement function (migration
-- 280): +1 to the backlog row when a row enters 'pending', +1 to the released row (with
-- the same overdraw check) when it leaves it. It runs as the invoker, like the statement
-- function, so row-level security on core.message_caller_backlog applies unchanged.
-- Insert and delete triggers, and the statement function, are not changed.
CREATE FUNCTION core.count_message_backlog_row() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
 d integer := (CASE WHEN NEW.outcome='pending' THEN 1 ELSE 0 END)
            - (CASE WHEN OLD.outcome='pending' THEN 1 ELSE 0 END);
 released bigint;
 admitted bigint;
BEGIN
 IF d>0 THEN
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   VALUES(NEW.tenant_id,NEW.principal_id,d)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending;
 ELSIF d<0 THEN
  INSERT INTO core.message_caller_released AS r(tenant_id,principal_id,released)
   VALUES(NEW.tenant_id,NEW.principal_id,-d)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET released=r.released+EXCLUDED.released
   RETURNING r.released INTO released;
  SELECT b.pending INTO admitted FROM core.message_caller_backlog b
   WHERE b.tenant_id=NEW.tenant_id AND b.principal_id=NEW.principal_id;
  IF released>coalesce(admitted,0) THEN
   PERFORM core.fail_closed('invalid_transition','message backlog released more than admitted');
  END IF;
 END IF;
 RETURN NULL;
END; $$;
ALTER FUNCTION core.count_message_backlog_row() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.count_message_backlog_row() FROM PUBLIC;

DROP TRIGGER message_backlog_update ON core.message_outbound;
CREATE TRIGGER message_backlog_update AFTER UPDATE ON core.message_outbound
 FOR EACH ROW WHEN (OLD.outcome IS DISTINCT FROM NEW.outcome)
 EXECUTE FUNCTION core.count_message_backlog_row();
