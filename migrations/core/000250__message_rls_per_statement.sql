-- Row-level security on the message tables checks the caller once per statement, not once
-- per row. The policies from migrations 219-221 called core.message_owner_visible(tenant_id,
-- principal_id) for every row a statement touched; that function is SECURITY DEFINER with
-- its own search_path, so Postgres cannot inline it, and each call read
-- core.request_contexts twice. A scan of retained messages therefore cost two context
-- lookups per retained row, and the policies could not serve as index conditions.
--
-- The rewritten policies compare tenant_id and principal_id with the caller's context read
-- through uncorrelated scalar subqueries. Postgres evaluates each once per statement (an
-- initplan) and can use the comparison as an index condition. Visibility is unchanged:
-- without a request context both readers return NULL and no row is visible, exactly as
-- message_owner_visible returned NULL before.
--
-- The readers are granted to the same roles as message_owner_visible, so no role gains
-- access to core.current_tenant_id() or core.current_principal_id() themselves.
CREATE FUNCTION core.message_owner_tenant() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT core.current_tenant_id();
$$;
ALTER FUNCTION core.message_owner_tenant() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_owner_tenant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_owner_tenant() TO agentdb_api,agentdb_queue_api;

CREATE FUNCTION core.message_owner_principal() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT core.current_principal_id();
$$;
ALTER FUNCTION core.message_owner_principal() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_owner_principal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_owner_principal() TO agentdb_api,agentdb_queue_api;

ALTER POLICY message_bindings_scope ON core.message_bindings
 USING(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()))
 WITH CHECK(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()));
ALTER POLICY message_outbound_scope ON core.message_outbound
 USING(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()))
 WITH CHECK(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()));
ALTER POLICY external_message_scope ON core.external_message_bindings
 USING(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()))
 WITH CHECK(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()));
