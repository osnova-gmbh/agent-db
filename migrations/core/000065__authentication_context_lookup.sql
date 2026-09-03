-- Narrow authentication-context lookup for OIDC edge resolution without tenant DML.

CREATE FUNCTION core.list_active_memberships(p_principal_id uuid)
RETURNS TABLE (tenant_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT m.tenant_id
    FROM core.memberships m
    JOIN core.tenants t ON t.tenant_id = m.tenant_id
   WHERE m.principal_id = p_principal_id
     AND m.revoked_at IS NULL
     AND m.valid_from <= clock_timestamp()
     AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
     AND t.lifecycle = 'active'
   ORDER BY m.tenant_id;
$$;
ALTER FUNCTION core.list_active_memberships(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.list_active_memberships(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.list_active_memberships(uuid) TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000065__authentication_context_lookup',
       recorded_at = now()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = '69259d69986a7dfd7057ab90e4e4d5d94b0aeaffcb3e4958997432d853bdf308',
       recorded_at = now()
 WHERE component = 'openapi';
