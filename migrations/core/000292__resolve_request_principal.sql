-- Authentication reads the caller's principal and active memberships in one statement.
--
-- Every authenticated API request called core.lookup_identity and then, for a tenant
-- caller, core.list_active_memberships: two statements on two pool checkouts, and both are
-- SQL functions that PostgreSQL plans again on every call because SECURITY DEFINER keeps
-- them from being inlined. In the message load test that was 0.6 ms of planning per
-- request, beside two round trips.
--
-- core.resolve_request_principal returns both in one call: one row per active membership
-- of the identity's principal, or one row with a NULL tenant when it has none, or no row
-- for an unknown or revoked identity. Its queries are those of the two functions, with the
-- same predicates and ordering, so revocation of an identity, a principal, a membership or
-- a tenant takes effect on the next request exactly as before: nothing is cached between
-- requests. It is PL/pgSQL, so its plan is kept per session. The two functions stay for
-- their other callers.

CREATE FUNCTION core.resolve_request_principal(p_issuer text, p_subject text)
RETURNS TABLE(principal_id uuid, kind text, status text, tenant_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 RETURN QUERY
 SELECT p.principal_id, p.kind, p.status, m.tenant_id
   FROM core.principal_identities i
   JOIN core.principals p ON p.principal_id = i.principal_id
   LEFT JOIN LATERAL (
     SELECT a.tenant_id
       FROM core.memberships a
       JOIN core.tenants t ON t.tenant_id = a.tenant_id
      WHERE a.principal_id = p.principal_id
        AND a.revoked_at IS NULL
        AND a.valid_from <= clock_timestamp()
        AND (a.valid_until IS NULL OR a.valid_until > clock_timestamp())
        AND t.lifecycle = 'active'
   ) m ON true
  WHERE i.issuer = lower(btrim(p_issuer))
    AND i.subject = btrim(p_subject)
    AND i.revoked_at IS NULL
  ORDER BY m.tenant_id;
END; $$;
ALTER FUNCTION core.resolve_request_principal(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_request_principal(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.resolve_request_principal(text,text) TO agentdb_api, agentdb_coordinator;
