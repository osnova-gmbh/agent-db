-- The request-context readers keep their plans between calls.
--
-- core.current_tenant_id(), core.current_principal_id(), core.current_scope() and the
-- message readers core.message_owner_tenant() and core.message_owner_principal() were
-- SQL functions. They are SECURITY DEFINER, so PostgreSQL never inlines them, and a SQL
-- function that is not inlined parses, analyses and plans its body again in every
-- statement that calls it; the message readers did it twice, once for themselves and once
-- for the core.current_*() they wrapped. Row-level security calls the message readers once
-- per table and statement (migration 250's initplans), and the batch commands, their
-- backlog trigger and the capability checks call the core readers directly: about 30 calls
-- of each per delivered message at four callers. A profile of the whole flow found 27% of
-- PostgreSQL's CPU in SQL-function execution, most of it planning these one-line bodies.
--
-- PL/pgSQL plans a statement once per session and reuses the plan. The readers are now
-- PL/pgSQL with the same signature, volatility, SECURITY DEFINER, search_path, owner and
-- grants, and the same query: the caller's row of core.request_contexts by
-- (backend_pid, xact_id), its primary key. The message readers read that row themselves
-- instead of calling another reader. Results are unchanged, NULL included when there is
-- no request context, so row-level security sees exactly what it saw before.

CREATE OR REPLACE FUNCTION core.current_tenant_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v uuid;
BEGIN
 SELECT c.tenant_id INTO v FROM core.request_contexts c
  WHERE c.backend_pid=pg_backend_pid() AND c.xact_id=pg_current_xact_id();
 RETURN v;
END; $$;

CREATE OR REPLACE FUNCTION core.current_principal_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v uuid;
BEGIN
 SELECT c.principal_id INTO v FROM core.request_contexts c
  WHERE c.backend_pid=pg_backend_pid() AND c.xact_id=pg_current_xact_id();
 RETURN v;
END; $$;

CREATE OR REPLACE FUNCTION core.current_scope() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v text;
BEGIN
 SELECT c.scope INTO v FROM core.request_contexts c
  WHERE c.backend_pid=pg_backend_pid() AND c.xact_id=pg_current_xact_id();
 RETURN v;
END; $$;

CREATE OR REPLACE FUNCTION core.message_owner_tenant() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v uuid;
BEGIN
 SELECT c.tenant_id INTO v FROM core.request_contexts c
  WHERE c.backend_pid=pg_backend_pid() AND c.xact_id=pg_current_xact_id();
 RETURN v;
END; $$;

CREATE OR REPLACE FUNCTION core.message_owner_principal() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v uuid;
BEGIN
 SELECT c.principal_id INTO v FROM core.request_contexts c
  WHERE c.backend_pid=pg_backend_pid() AND c.xact_id=pg_current_xact_id();
 RETURN v;
END; $$;
