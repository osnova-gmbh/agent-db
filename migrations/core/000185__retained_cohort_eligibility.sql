-- Retained routes are addressable only by already-pinned work. Claiming them is
-- deliberately fail closed until retained readiness and R13 are enabled together.
ALTER TABLE core.agent_installations DROP CONSTRAINT agent_installations_status_check;
ALTER TABLE core.agent_installations ADD CONSTRAINT agent_installations_status_check
  CHECK (status IN ('active','retained','disabled'));
ALTER TABLE core.agent_deployments DROP CONSTRAINT agent_deployments_status_check;
ALTER TABLE core.agent_deployments ADD CONSTRAINT agent_deployments_status_check
  CHECK (status IN ('active','retained','disabled'));

CREATE FUNCTION core.cohort_has_unfinished_work(p_tenant uuid,p_installation uuid,p_pool uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
   SELECT 1 FROM core.runs r
    WHERE r.tenant_id=p_tenant AND r.installation_id=p_installation
      AND (r.lifecycle NOT IN ('succeeded','failed','cancelled')
        OR EXISTS (SELECT 1 FROM core.work_items w
          WHERE w.tenant_id=r.tenant_id AND w.run_id=r.run_id
            AND w.lifecycle NOT IN ('settled','dead'))
        OR EXISTS (SELECT 1 FROM core.processing_items p
          WHERE p.tenant_id=r.tenant_id AND p.run_id=r.run_id
            AND p.state IN ('queued','processing','retry','paused','review_required'))
        OR EXISTS (SELECT 1 FROM core.action_work_bindings b
          JOIN core.work_items w USING(tenant_id,work_item_id)
          JOIN core.actions a USING(tenant_id,action_id)
          WHERE w.tenant_id=r.tenant_id AND w.run_id=r.run_id
            AND a.lifecycle NOT IN ('succeeded','failed','rejected','cancelled')))
 ) OR EXISTS (
   SELECT 1 FROM core.work_items w
    WHERE w.tenant_id=p_tenant AND w.run_id IS NULL AND w.pool_id=p_pool
      AND w.lifecycle NOT IN ('settled','dead')
 );
$$;
ALTER FUNCTION core.cohort_has_unfinished_work(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cohort_has_unfinished_work(uuid,uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE FUNCTION core.guard_installation_cohort_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d core.agent_deployments;
BEGIN
 IF ROW(NEW.definition_id,NEW.version_id,NEW.agent_principal_id,
        NEW.executable_sha256,NEW.manifest_sha256)
    IS DISTINCT FROM ROW(OLD.definition_id,OLD.version_id,OLD.agent_principal_id,
                         OLD.executable_sha256,OLD.manifest_sha256) THEN
   PERFORM core.fail_closed('invalid_transition','installation identity is immutable');
 END IF;
 IF OLD.status='disabled' AND NEW.status<>OLD.status THEN
   PERFORM core.fail_closed('invalid_transition','disabled installation');
 END IF;
 IF OLD.status='retained' AND NEW.status='active' THEN
   PERFORM core.fail_closed('invalid_transition','retained installation');
 END IF;
 IF NEW.status='disabled' AND OLD.status<>'disabled' THEN
   IF core.cohort_has_unfinished_work(OLD.tenant_id,OLD.installation_id,NULL) THEN
     PERFORM core.fail_closed('invalid_transition','retained work remains');
   END IF;
   FOR d IN SELECT * FROM core.agent_deployments
      WHERE tenant_id=OLD.tenant_id AND installation_id=OLD.installation_id LOOP
     IF core.cohort_has_unfinished_work(OLD.tenant_id,OLD.installation_id,d.pool_id) THEN
       PERFORM core.fail_closed('invalid_transition','retained work remains');
     END IF;
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.guard_installation_cohort_update() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_installation_cohort_update() FROM PUBLIC;
CREATE TRIGGER installation_cohort_update BEFORE UPDATE ON core.agent_installations
  FOR EACH ROW EXECUTE FUNCTION core.guard_installation_cohort_update();

CREATE FUNCTION core.guard_deployment_cohort_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF ROW(NEW.installation_id,NEW.pool_id,NEW.definition_id,NEW.version_id)
    IS DISTINCT FROM ROW(OLD.installation_id,OLD.pool_id,OLD.definition_id,OLD.version_id) THEN
   PERFORM core.fail_closed('invalid_transition','deployment identity is immutable');
 END IF;
 IF OLD.status='disabled' AND NEW.status<>OLD.status THEN
   PERFORM core.fail_closed('invalid_transition','disabled deployment');
 END IF;
 IF OLD.status='retained' AND NEW.status='active' THEN
   PERFORM core.fail_closed('invalid_transition','retained deployment');
 END IF;
 IF NEW.status='disabled' AND OLD.status<>'disabled' AND
    core.cohort_has_unfinished_work(OLD.tenant_id,OLD.installation_id,OLD.pool_id) THEN
   PERFORM core.fail_closed('invalid_transition','retained work remains');
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.guard_deployment_cohort_update() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_deployment_cohort_update() FROM PUBLIC;
CREATE TRIGGER deployment_cohort_update BEFORE UPDATE ON core.agent_deployments
  FOR EACH ROW EXECUTE FUNCTION core.guard_deployment_cohort_update();

-- The installation row is the serialization point for admission and retirement.
CREATE FUNCTION core.assert_run_cohort_admission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; d core.agent_deployments; p core.deployment_pools;
BEGIN
 SELECT * INTO i FROM core.agent_installations
  WHERE tenant_id=NEW.tenant_id AND installation_id=NEW.installation_id FOR SHARE;
 SELECT * INTO d FROM core.agent_deployments
  WHERE tenant_id=NEW.tenant_id AND deployment_id=NEW.deployment_id FOR SHARE;
 SELECT * INTO p FROM core.deployment_pools WHERE pool_id=NEW.pool_id FOR SHARE;
 IF i.status IS DISTINCT FROM 'active' OR d.status IS DISTINCT FROM 'active'
    OR p.status IS DISTINCT FROM 'active'
    OR ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256)
       IS DISTINCT FROM ROW(p.definition_id,p.version_id,p.executable_sha256,p.manifest_sha256)
    OR ROW(d.installation_id,d.pool_id,d.definition_id,d.version_id)
       IS DISTINCT FROM ROW(NEW.installation_id,NEW.pool_id,NEW.definition_id,NEW.version_id)
    OR ROW(i.definition_id,i.version_id)
       IS DISTINCT FROM ROW(NEW.definition_id,NEW.version_id) THEN
   PERFORM core.fail_closed('route_not_found','active admission cohort');
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.assert_run_cohort_admission() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_run_cohort_admission() FROM PUBLIC;
CREATE TRIGGER run_route_cohort_admission AFTER INSERT ON core.runs
  FOR EACH ROW EXECUTE FUNCTION core.assert_run_cohort_admission();

-- A claim must compare the route captured at admission, never a rewritten run.
CREATE FUNCTION core.guard_run_route_pin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF ROW(NEW.installation_id,NEW.definition_id,NEW.version_id,NEW.deployment_id,NEW.pool_id)
    IS DISTINCT FROM
    ROW(OLD.installation_id,OLD.definition_id,OLD.version_id,OLD.deployment_id,OLD.pool_id) THEN
   PERFORM core.fail_closed('invalid_transition','run route pin is immutable');
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.guard_run_route_pin() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_run_route_pin() FROM PUBLIC;
CREATE TRIGGER run_route_pin_update BEFORE UPDATE OF
  installation_id,definition_id,version_id,deployment_id,pool_id ON core.runs
  FOR EACH ROW EXECUTE FUNCTION core.guard_run_route_pin();

-- Runless task work has a pool pin but no installation/version pin. It may use
-- an active tenant route only; retained execution requires a run route pin.
CREATE FUNCTION core.require_active_runless_pool(p_tenant uuid,p_pool uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE route record; i core.agent_installations; d core.agent_deployments;
 p core.deployment_pools;
BEGIN
 SELECT deployment_id,installation_id INTO route FROM core.agent_deployments
  WHERE tenant_id=p_tenant AND pool_id=p_pool AND status='active'
  ORDER BY deployment_id LIMIT 1;
 IF NOT FOUND THEN
   PERFORM core.fail_closed('route_not_found','active runless pool cohort');
 END IF;
 SELECT * INTO i FROM core.agent_installations
  WHERE tenant_id=p_tenant AND installation_id=route.installation_id FOR SHARE;
 SELECT * INTO d FROM core.agent_deployments
  WHERE tenant_id=p_tenant AND deployment_id=route.deployment_id FOR SHARE;
 SELECT * INTO p FROM core.deployment_pools WHERE pool_id=p_pool FOR SHARE;
 IF i.status IS DISTINCT FROM 'active' OR d.status IS DISTINCT FROM 'active'
    OR p.status IS DISTINCT FROM 'active'
    OR d.installation_id IS DISTINCT FROM i.installation_id
    OR d.pool_id IS DISTINCT FROM p_pool
    OR ROW(d.definition_id,d.version_id)
       IS DISTINCT FROM ROW(i.definition_id,i.version_id)
    OR ROW(p.definition_id,p.version_id,p.executable_sha256,p.manifest_sha256)
       IS DISTINCT FROM ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256) THEN
   PERFORM core.fail_closed('route_not_found','active runless pool cohort');
 END IF;
END $$;
ALTER FUNCTION core.require_active_runless_pool(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_active_runless_pool(uuid,uuid) FROM PUBLIC;
CREATE FUNCTION core.guard_runless_work_admission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.run_id IS NULL AND NEW.pool_id IS NOT NULL THEN
   PERFORM core.require_active_runless_pool(NEW.tenant_id,NEW.pool_id);
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.guard_runless_work_admission() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_runless_work_admission() FROM PUBLIC;
CREATE TRIGGER runless_work_cohort_admission BEFORE INSERT ON core.work_items
  FOR EACH ROW EXECUTE FUNCTION core.guard_runless_work_admission();

CREATE FUNCTION core.require_claim_cohort(p_tenant uuid,p_work uuid,p_worker uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w core.work_items; r core.runs; i core.agent_installations;
 d core.agent_deployments; p core.deployment_pools; v core.agent_versions; required_pool uuid;
BEGIN
 SELECT * INTO w FROM core.work_items
  WHERE tenant_id=p_tenant AND work_item_id=p_work;
 IF w.work_item_id IS NULL THEN PERFORM core.fail_closed('not_found','work item'); END IF;
 IF w.run_id IS NOT NULL THEN
   SELECT * INTO r FROM core.runs WHERE tenant_id=p_tenant AND run_id=w.run_id;
   SELECT * INTO i FROM core.agent_installations
    WHERE tenant_id=p_tenant AND installation_id=r.installation_id FOR SHARE;
   SELECT * INTO d FROM core.agent_deployments
    WHERE tenant_id=p_tenant AND deployment_id=r.deployment_id FOR SHARE;
   required_pool:=r.pool_id;
   SELECT * INTO v FROM core.agent_versions WHERE version_id=r.version_id;
   IF i.status IS DISTINCT FROM 'active' OR d.status IS DISTINCT FROM 'active'
      OR v.status IS DISTINCT FROM 'published'
      OR ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256)
         IS DISTINCT FROM ROW(r.definition_id,r.version_id,v.executable_sha256,v.manifest_sha256)
      OR ROW(d.installation_id,d.pool_id,d.definition_id,d.version_id)
         IS DISTINCT FROM ROW(r.installation_id,r.pool_id,r.definition_id,r.version_id)
      OR (w.pool_id IS NOT NULL AND w.pool_id IS DISTINCT FROM r.pool_id) THEN
     PERFORM core.fail_closed('permission_denied','worker cohort');
   END IF;
 ELSE
   required_pool:=w.pool_id;
   PERFORM core.require_active_runless_pool(p_tenant,required_pool);
 END IF;
 SELECT * INTO p FROM core.deployment_pools WHERE pool_id=required_pool FOR SHARE;
 IF p.status IS DISTINCT FROM 'active'
    OR (r.run_id IS NOT NULL AND
      ROW(p.definition_id,p.version_id,p.executable_sha256,p.manifest_sha256)
      IS DISTINCT FROM ROW(r.definition_id,r.version_id,i.executable_sha256,i.manifest_sha256))
    OR NOT EXISTS (SELECT 1 FROM core.pool_workers pw WHERE pw.pool_id=required_pool
      AND pw.principal_id=p_worker AND pw.status='active') THEN
   PERFORM core.fail_closed('permission_denied','worker cohort');
 END IF;
END $$;
ALTER FUNCTION core.require_claim_cohort(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_claim_cohort(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.guard_claim_cohort() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' OR (NEW.lifecycle='active' AND NEW.token_hash IS DISTINCT FROM OLD.token_hash) THEN
   PERFORM core.require_claim_cohort(NEW.tenant_id,NEW.work_item_id,NEW.worker_principal_id);
 END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION core.guard_claim_cohort() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_claim_cohort() FROM PUBLIC;
CREATE TRIGGER work_attempt_cohort_insert BEFORE INSERT ON core.work_attempts
  FOR EACH ROW EXECUTE FUNCTION core.guard_claim_cohort();
CREATE TRIGGER work_attempt_cohort_replay BEFORE UPDATE OF token_hash ON core.work_attempts
  FOR EACH ROW EXECUTE FUNCTION core.guard_claim_cohort();

ALTER FUNCTION core.queue_delivery_target(uuid,uuid,text)
  RENAME TO queue_delivery_target_before_cohort_guard;
REVOKE ALL ON FUNCTION core.queue_delivery_target_before_cohort_guard(uuid,uuid,text)
  FROM PUBLIC,agentdb_api,agentdb_queue_api;
CREATE FUNCTION core.queue_delivery_target(p_attempt uuid,p_worker uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; a core.work_attempts;
BEGIN
 result:=core.queue_delivery_target_before_cohort_guard(p_attempt,p_worker,p_token);
 SELECT * INTO a FROM core.work_attempts WHERE attempt_id=p_attempt;
 PERFORM core.require_claim_cohort(a.tenant_id,a.work_item_id,p_worker);
 RETURN result;
END $$;
ALTER FUNCTION core.queue_delivery_target(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_delivery_target(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_delivery_target(uuid,uuid,text)
  TO agentdb_api,agentdb_queue_api;

-- Internal deployment transitions; a public R13 route can wrap these later.
CREATE FUNCTION core.retain_agent_cohort(p_tenant uuid,p_installation uuid,p_deployment uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; d core.agent_deployments;
BEGIN
 SELECT * INTO i FROM core.agent_installations
  WHERE tenant_id=p_tenant AND installation_id=p_installation FOR UPDATE;
 SELECT * INTO d FROM core.agent_deployments
  WHERE tenant_id=p_tenant AND deployment_id=p_deployment FOR UPDATE;
 IF i.status IS DISTINCT FROM 'active' OR d.status IS DISTINCT FROM 'active'
    OR d.installation_id IS DISTINCT FROM i.installation_id
    OR d.definition_id IS DISTINCT FROM i.definition_id
    OR d.version_id IS DISTINCT FROM i.version_id THEN
   PERFORM core.fail_closed('invalid_transition','active cohort required');
 END IF;
 -- Runless task work has a pool pin but no immutable installation/version pin.
 -- Admission takes the installation row FOR SHARE, so this scan and transition
 -- serialize with a racing insertion on the same pool.
 IF EXISTS (SELECT 1 FROM core.work_items w
   WHERE w.tenant_id=p_tenant AND w.run_id IS NULL AND w.pool_id=d.pool_id
     AND w.lifecycle NOT IN ('settled','dead')) THEN
   PERFORM core.fail_closed('invalid_transition','runless work remains');
 END IF;
 UPDATE core.agent_deployments SET status='retained',version=version+1,updated_at=core.now()
  WHERE tenant_id=p_tenant AND deployment_id=p_deployment;
 UPDATE core.agent_installations SET status='retained',version=version+1,updated_at=core.now()
  WHERE tenant_id=p_tenant AND installation_id=p_installation;
 RETURN jsonb_build_object('installationId',p_installation,'deploymentId',p_deployment,
   'status','retained');
END $$;
ALTER FUNCTION core.retain_agent_cohort(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.retain_agent_cohort(uuid,uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE FUNCTION core.retire_agent_cohort(p_tenant uuid,p_installation uuid,p_deployment uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; d core.agent_deployments;
BEGIN
 SELECT * INTO i FROM core.agent_installations
  WHERE tenant_id=p_tenant AND installation_id=p_installation FOR UPDATE;
 SELECT * INTO d FROM core.agent_deployments
  WHERE tenant_id=p_tenant AND deployment_id=p_deployment FOR UPDATE;
 IF i.status IS DISTINCT FROM 'retained' OR d.status IS DISTINCT FROM 'retained'
    OR d.installation_id IS DISTINCT FROM i.installation_id THEN
   PERFORM core.fail_closed('invalid_transition','retained cohort required');
 END IF;
 IF core.cohort_has_unfinished_work(p_tenant,p_installation,d.pool_id) THEN
   PERFORM core.fail_closed('invalid_transition','retained work remains');
 END IF;
 UPDATE core.agent_deployments SET status='disabled',version=version+1,updated_at=core.now()
  WHERE tenant_id=p_tenant AND deployment_id=p_deployment;
 UPDATE core.agent_installations SET status='disabled',version=version+1,updated_at=core.now()
  WHERE tenant_id=p_tenant AND installation_id=p_installation;
 RETURN jsonb_build_object('installationId',p_installation,'deploymentId',p_deployment,
   'status','disabled');
END $$;
ALTER FUNCTION core.retire_agent_cohort(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.retire_agent_cohort(uuid,uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

UPDATE core.component_versions SET version='000185__retained_cohort_eligibility',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions
  SET version='ad797e6d7cdae2bdfd7a19a9711c10d65be62f5e02cb833950b5b5e026cd34ef',
      recorded_at=clock_timestamp() WHERE component='openapi';
