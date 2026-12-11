-- Backlog accounting only when the outcome changes.
--
-- core.message_backlog_update (migration 260) is a statement trigger with transition
-- tables, so core.count_message_backlog and its CTE ran on every UPDATE of
-- core.message_outbound, including the claim update that sets only `attempted` and nets
-- to zero. PostgreSQL does not allow transition tables on UPDATE OF triggers, and a
-- statement trigger cannot filter rows, so the update trigger becomes a row-level trigger
-- with WHEN (OLD.outcome IS DISTINCT FROM NEW.outcome). A claim update never fires it.
--
-- The pending count moves exactly as in migration 280:
--   pending -> not pending   one more released (checked against the admitted count);
--   not pending -> pending   one more admitted;
--   any other change         no counter change.
-- The insert and delete statement triggers and core.count_message_backlog are unchanged.
CREATE FUNCTION core.count_message_backlog_row() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE overdrawn integer;
BEGIN
 IF OLD.outcome='pending' AND NEW.outcome<>'pending' THEN
  WITH down AS (INSERT INTO core.message_caller_released AS r(tenant_id,principal_id,released)
    VALUES(OLD.tenant_id,OLD.principal_id,1)
    ON CONFLICT(tenant_id,principal_id) DO UPDATE SET released=r.released+EXCLUDED.released
    RETURNING r.tenant_id,r.principal_id,r.released)
  SELECT count(*) INTO overdrawn FROM down LEFT JOIN core.message_caller_backlog b
   ON b.tenant_id=down.tenant_id AND b.principal_id=down.principal_id
   WHERE down.released>coalesce(b.pending,0);
  IF overdrawn>0 THEN PERFORM core.fail_closed('invalid_transition','message backlog released more than admitted'); END IF;
 ELSIF OLD.outcome<>'pending' AND NEW.outcome='pending' THEN
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   VALUES(NEW.tenant_id,NEW.principal_id,1)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending;
 END IF;
 RETURN NULL;
END; $$;
ALTER FUNCTION core.count_message_backlog_row() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.count_message_backlog_row() FROM PUBLIC;

DROP TRIGGER message_backlog_update ON core.message_outbound;
CREATE TRIGGER message_backlog_update AFTER UPDATE ON core.message_outbound
 FOR EACH ROW WHEN (OLD.outcome IS DISTINCT FROM NEW.outcome)
 EXECUTE FUNCTION core.count_message_backlog_row();
