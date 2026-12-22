SET LOCAL check_function_bodies = off;
-- T2196: a business rule version or binding a maker proposes takes effect only after a checker (another
-- principal with governance.approve) approves it. Rows written before this file keep their state:
-- published versions and active bindings stay effective; every existing binding counts as approved.
ALTER TABLE core.business_rule_versions DROP CONSTRAINT business_rule_versions_status_check,
  ADD CONSTRAINT business_rule_versions_status_check
    CHECK (status IN ('pending_approval', 'published', 'rejected', 'retired')),
  ALTER COLUMN status SET DEFAULT 'pending_approval', ADD COLUMN decided_by uuid, ADD COLUMN decided_at timestamptz;
ALTER TABLE core.business_rule_bindings ADD COLUMN approval text NOT NULL DEFAULT 'approved',
  ADD COLUMN decided_by uuid, ADD COLUMN decided_at timestamptz;
ALTER TABLE core.business_rule_bindings ALTER COLUMN approval SET DEFAULT 'pending_approval',
  ALTER COLUMN active SET DEFAULT false, ADD CONSTRAINT business_rule_bindings_approval_check
    CHECK (approval IN ('pending_approval', 'approved', 'rejected') AND (approval = 'approved' OR NOT active));
-- Outside the decision function (owner rights) a change starts pending under its maker, and no
-- statement decides it, reopens a decided one, re-activates a binding or rewrites the maker.
CREATE FUNCTION core.guard_business_rule_approval() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
DECLARE k text := CASE TG_TABLE_NAME WHEN 'business_rule_versions' THEN 'status' ELSE 'approval' END;
  m text := CASE TG_TABLE_NAME WHEN 'business_rule_versions' THEN 'published_by' ELSE 'bound_by' END;
  n jsonb := to_jsonb(NEW); o jsonb := to_jsonb(OLD);
BEGIN
  IF current_user = 'agentdb_owner' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND (n ->> k <> 'pending_approval' OR n ->> 'decided_by' IS NOT NULL
       OR n ->> 'decided_at' IS NOT NULL OR (n ->> m)::uuid IS DISTINCT FROM core.current_principal_id()
       OR core.current_principal_id() IS NULL) THEN
    PERFORM core.fail_closed('permission_denied', 'a rule change starts pending_approval under its maker'); END IF;
  IF TG_OP = 'UPDATE' AND (n -> m IS DISTINCT FROM o -> m OR n -> 'decided_by' IS DISTINCT FROM o -> 'decided_by'
       OR n -> 'decided_at' IS DISTINCT FROM o -> 'decided_at' OR (n ->> 'active' = 'true' AND o ->> 'active' = 'false')
       OR (n ->> k IS DISTINCT FROM o ->> k AND (n ->> k IN ('pending_approval', 'rejected')
           OR o ->> k IN ('pending_approval', 'rejected')))) THEN
    PERFORM core.fail_closed('permission_denied', 'a rule change takes effect only through its approval'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER business_rule_versions_approval_guard BEFORE INSERT OR UPDATE ON core.business_rule_versions
  FOR EACH ROW EXECUTE FUNCTION core.guard_business_rule_approval();
CREATE TRIGGER business_rule_bindings_approval_guard BEFORE INSERT OR UPDATE ON core.business_rule_bindings
  FOR EACH ROW EXECUTE FUNCTION core.guard_business_rule_approval();
-- Approve or reject one pending version or binding. The checker holds governance.approve in the row's
-- tenant (the platform scope for system rows) and is not its maker; a row lock (and the set's bind
-- lock for bindings) serializes concurrent decisions, so a change is decided exactly once.
CREATE FUNCTION core.decide_business_rule_change(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $$
DECLARE v_me uuid := core.current_principal_id(); v_approve boolean := p ->> 'decision' = 'approve';
  v core.business_rule_versions; b core.business_rule_bindings; v_gone uuid[] := '{}'; v_state text;
BEGIN
  IF p ->> 'decision' IS NULL OR p ->> 'decision' NOT IN ('approve', 'reject') OR (p ? 'bindingId') = (p ? 'versionId') THEN
    PERFORM core.fail_closed('validation_failed', 'versionId or bindingId, and decision approve or reject'); END IF;
  IF p ? 'bindingId' THEN
    SELECT * INTO b FROM core.business_rule_bindings WHERE binding_id = (p ->> 'bindingId')::uuid;
    IF FOUND THEN PERFORM pg_advisory_xact_lock(hashtextextended(
        (SELECT set_id::text FROM core.business_rule_versions WHERE version_id = b.version_id), 1));
      SELECT * INTO b FROM core.business_rule_bindings WHERE binding_id = b.binding_id FOR UPDATE; END IF;
    SELECT * INTO v FROM core.business_rule_versions WHERE version_id = b.version_id;
  ELSE SELECT * INTO v FROM core.business_rule_versions WHERE version_id = (p ->> 'versionId')::uuid FOR UPDATE; END IF;
  IF v.version_id IS NULL THEN PERFORM core.fail_closed('not_found', 'rule change'); END IF;
  IF (CASE WHEN v.tenant_id IS NULL THEN core.current_scope() IS DISTINCT FROM 'platform'
     ELSE v.tenant_id IS DISTINCT FROM core.current_tenant_id() OR NOT EXISTS (SELECT 1 FROM core.capability_grants g
       JOIN core.principals x ON x.principal_id = g.principal_id AND x.status = 'active'
       WHERE g.tenant_id = v.tenant_id AND g.principal_id = v_me AND g.capability = 'governance.approve'
         AND g.revoked_at IS NULL) END) THEN PERFORM core.fail_closed('permission_denied', 'governance.approve required'); END IF;
  IF COALESCE(b.approval, v.status) <> 'pending_approval' THEN
    PERFORM core.fail_closed('invalid_transition', 'the change is not pending_approval'); END IF;
  IF (CASE WHEN b.binding_id IS NULL THEN v.published_by ELSE b.bound_by END) IS NOT DISTINCT FROM v_me
     OR v_me IS NULL OR (CASE WHEN b.binding_id IS NULL THEN v.published_by ELSE b.bound_by END) IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'the maker of a change cannot approve or reject it'); END IF;
  v_state := CASE WHEN NOT v_approve THEN 'rejected' WHEN b.binding_id IS NULL THEN 'published' ELSE 'approved' END;
  IF b.binding_id IS NULL THEN
    UPDATE core.business_rule_versions SET status = v_state, decided_by = v_me, decided_at = clock_timestamp()
     WHERE version_id = v.version_id RETURNING * INTO v;
    RETURN jsonb_build_object('kind', 'version', 'versionId', v.version_id, 'version', v.version, 'state', v.status,
      'proposedBy', v.published_by, 'proposedAt', v.published_at, 'decidedBy', v.decided_by, 'decidedAt', v.decided_at,
      'supersededBindingIds', '[]'::jsonb); END IF;
  IF v_approve THEN
    IF v.status <> 'published' THEN PERFORM core.fail_closed('invalid_transition', 'the version is not published'); END IF;
    SELECT COALESCE(array_agg(x.binding_id ORDER BY x.bound_at, x.binding_id), '{}') INTO v_gone
      FROM core.business_rule_bindings x JOIN core.business_rule_versions y ON y.version_id = x.version_id
     WHERE x.active AND y.set_id = v.set_id AND x.scope_level = b.scope_level AND x.tenant_id IS NOT DISTINCT FROM b.tenant_id
       AND x.scope_group_id IS NOT DISTINCT FROM b.scope_group_id AND x.scope_agent_id IS NOT DISTINCT FROM b.scope_agent_id
       AND x.scope_user_id IS NOT DISTINCT FROM b.scope_user_id;
    IF NOT v.is_wall AND EXISTS (SELECT 1 FROM core.business_rule_bindings x JOIN core.business_rule_versions y
         ON y.version_id = x.version_id WHERE x.binding_id = ANY (v_gone) AND y.is_wall) THEN
      PERFORM core.fail_closed('permission_denied', 'a wall binding cannot be replaced by a non-wall version'); END IF;
    UPDATE core.business_rule_bindings SET active = false WHERE binding_id = ANY (v_gone); END IF;
  UPDATE core.business_rule_bindings SET approval = v_state, active = v_approve, decided_by = v_me,
    decided_at = clock_timestamp() WHERE binding_id = b.binding_id RETURNING * INTO b;
  RETURN jsonb_build_object('kind', 'binding', 'bindingId', b.binding_id, 'versionId', v.version_id, 'version', v.version,
    'state', b.approval, 'proposedBy', b.bound_by, 'proposedAt', b.bound_at, 'decidedBy', b.decided_by,
    'decidedAt', b.decided_at, 'supersededBindingIds', to_jsonb(v_gone));
END $$;
-- The decision function updates under owner rights; the existing guards still apply to everyone else.
DO $$ DECLARE p text[]; d text; BEGIN FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['core.guard_business_rule_version_update()', 'NEW.status IS DISTINCT FROM OLD.status AND NOT',
     'NEW.status IS DISTINCT FROM OLD.status AND current_user <> ''agentdb_owner'' AND NOT'],
    ['core.guard_governance_publish()', 'IF NOT core.governance_may_publish(NEW.tenant_id) THEN',
     'IF NOT (current_user = ''agentdb_owner'' AND TG_OP = ''UPDATE'' AND TG_TABLE_NAME = ''business_rule_bindings'')'
     || ' AND NOT core.governance_may_publish(NEW.tenant_id) THEN']] LOOP
    d := pg_get_functiondef(p[1]::regprocedure);
    IF array_length(string_to_array(d, p[2]), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', p[2], p[1]; END IF;
    EXECUTE replace(d, p[2], p[3]);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION core.guard_business_rule_approval(), core.decide_business_rule_change(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.decide_business_rule_change(jsonb) TO agentdb_api;
