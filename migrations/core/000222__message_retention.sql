-- Bounded retention keeps immutable identities through the accepted retry horizon
-- and for the same retention duration after the last native state update.
CREATE FUNCTION core.guard_message_binding_retention() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expired boolean:=false;
BEGIN
 IF TG_OP='DELETE' AND current_user='agentdb_owner' THEN
  IF TG_TABLE_NAME='message_bindings' THEN
   SELECT r.lifecycle IN('succeeded','failed','cancelled')
    AND r.updated_at+(OLD.retain_until-OLD.created_at)<clock_timestamp()
    AND OLD.retain_until<clock_timestamp() INTO expired
    FROM core.runs r WHERE r.tenant_id=OLD.tenant_id AND r.run_id=OLD.run_id;
  ELSE
   SELECT d.outcome<>'pending' AND d.retain_until<clock_timestamp()
    AND d.updated_at+(d.retain_until-d.created_at)<clock_timestamp() INTO expired
    FROM core.message_outbound d WHERE d.tenant_id=OLD.tenant_id
     AND d.principal_id=OLD.principal_id AND d.delivery_id=OLD.delivery_id;
  END IF;
 END IF;
 IF expired IS NOT TRUE THEN PERFORM core.fail_closed('invalid_transition','message identity retained'); END IF;
 RETURN OLD;
END; $$;
ALTER FUNCTION core.guard_message_binding_retention() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_binding_retention() FROM PUBLIC;
DROP TRIGGER message_bindings_immutable ON core.message_bindings;
CREATE TRIGGER message_bindings_immutable BEFORE UPDATE OR DELETE ON core.message_bindings
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_binding_retention();
DROP TRIGGER external_message_immutable ON core.external_message_bindings;
CREATE TRIGGER external_message_immutable BEFORE UPDATE OR DELETE ON core.external_message_bindings
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_binding_retention();

CREATE FUNCTION core.purge_message_retention(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer:=0; removed integer; t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_limit<1 OR p_limit>100 THEN PERFORM core.fail_closed('validation_failed','retention batch'); END IF;
 DELETE FROM core.external_message_bindings b USING (
  SELECT e.ctid FROM core.external_message_bindings e JOIN core.message_outbound d
   ON d.tenant_id=e.tenant_id AND d.principal_id=e.principal_id AND d.delivery_id=e.delivery_id
  WHERE e.tenant_id=t AND e.principal_id=p AND d.outcome<>'pending'
   AND d.retain_until<clock_timestamp()
   AND d.updated_at+(d.retain_until-d.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_bindings b USING (
  SELECT m.ctid FROM core.message_bindings m JOIN core.runs r USING(tenant_id,run_id)
  WHERE m.tenant_id=t AND m.principal_id=p AND r.lifecycle IN('succeeded','failed','cancelled')
   AND m.retain_until<clock_timestamp()
   AND r.updated_at+(m.retain_until-m.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_outbound d USING (
  SELECT o.ctid FROM core.message_outbound o WHERE o.tenant_id=t AND o.principal_id=p
   AND o.outcome<>'pending' AND o.retain_until<clock_timestamp()
   AND o.updated_at+(o.retain_until-o.created_at)<clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM core.external_message_bindings b WHERE b.tenant_id=o.tenant_id
    AND b.principal_id=o.principal_id AND b.delivery_id=o.delivery_id) LIMIT p_limit
 ) expired WHERE d.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT; RETURN n+removed;
END; $$;
ALTER FUNCTION core.purge_message_retention(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.purge_message_retention(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.purge_message_retention(integer) TO agentdb_api,agentdb_queue_api;
