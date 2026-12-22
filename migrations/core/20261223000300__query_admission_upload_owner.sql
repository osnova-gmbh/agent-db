-- Follow-up 10: query admission binds an uploaded input only for its creator.
-- cmd_accept_query bound the newest unbound finalized upload with the request's sha256 to the
-- caller's run, whoever created it, so a member who knew the digest of another member's private
-- upload could have it processed in their own run. The search now sees only the caller's own
-- uploads, or for a tenant administrator every upload of the tenant: the rule processing
-- admission applies since 20261223000100. No match fails closed with not_found, and every other
-- upload stays unbound. The anchor must occur exactly once in the released function.
DO $$ DECLARE
  f regprocedure := 'core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)';
  d text := pg_get_functiondef(f);
  anchor text := $a$AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL$a$;
BEGIN
  IF array_length(string_to_array(d, anchor), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', anchor, f; END IF;
  EXECUTE replace(d, anchor, anchor || $b$
       AND (created_by_principal_id = actor OR core.processing_tenant_admin(t, actor))$b$);
END $$;
