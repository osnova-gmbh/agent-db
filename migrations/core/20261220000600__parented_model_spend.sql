-- Restore the model.spend.v1 ledger from 000190 against the timestamp baseline.
-- Serialize the first insert as well as retries. claim_idempotency only locks
-- rows that already exist, so two simultaneous first submissions can race.
CREATE FUNCTION core.lock_request_key(t uuid, actor uuid, op text, k text)
RETURNS void LANGUAGE sql SET search_path=pg_catalog AS $$
  SELECT pg_advisory_xact_lock(hashtextextended(t::text || actor::text || op || ':' || k, 190));
$$;
REVOKE ALL ON FUNCTION core.lock_request_key(uuid,uuid,text,text) FROM PUBLIC;

-- The case creator is the initial owner. Legacy cases without a known owner
-- cannot acquire new tasks through this path.
ALTER TABLE core.cases ADD COLUMN owner_principal_id uuid REFERENCES core.principals(principal_id);
ALTER TABLE core.tasks ADD COLUMN required boolean NOT NULL DEFAULT true;

CREATE FUNCTION core.require_case_writer(t uuid, actor uuid, parent uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.memberships m JOIN core.workspaces w USING(tenant_id)
    WHERE m.tenant_id=t AND m.principal_id=actor AND m.role_name IN ('member','tenant_admin')
      AND w.is_default AND w.lifecycle='active' AND (m.workspace_id IS NULL OR m.workspace_id=w.workspace_id)
      AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied','case writer');
  END IF;
  IF parent IS NOT NULL THEN
    PERFORM 1 FROM core.cases c JOIN core.workspaces w USING(tenant_id,workspace_id)
      WHERE c.tenant_id=t AND c.case_id=parent AND c.owner_principal_id=actor
        AND w.is_default AND w.lifecycle='active' AND c.lifecycle IN ('open','in_progress')
      FOR SHARE OF c;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found','writable case'); END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION core.require_case_writer(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_create_case(id uuid, title_text text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  PERFORM core.require_case_writer(t,actor);
  PERFORM core.lock_request_key(t,actor,'cases.create',k);
  result := core.claim_idempotency(t,actor,'cases.create',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF coalesce(length(btrim(title_text)),0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed','case title');
  END IF;
  INSERT INTO core.cases(tenant_id,case_id,workspace_id,owner_principal_id,title)
    SELECT t,id,workspace_id,actor,btrim(title_text) FROM core.workspaces
    WHERE tenant_id=t AND is_default AND lifecycle='active';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','default workspace'); END IF;
  result := jsonb_build_object('caseId',id,'title',btrim(title_text),'lifecycle','open',
    'version',1,'completionPolicyVersion',1,'outcome',NULL,'priorOutcome',NULL);
  PERFORM core.record_tenant_event(t,'case.created',result);
  PERFORM core.finish_idempotency(t,actor,'cases.create',k,201,result,'case',id);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION core.cmd_create_case(uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_case(uuid,text,text,bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_task(id uuid, parent uuid, title_text text, mandatory boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); result jsonb;
BEGIN
  IF parent IS NULL OR coalesce(length(btrim(title_text)),0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed','task parent and title');
  END IF;
  PERFORM core.require_case_writer(t,actor,parent);
  PERFORM core.lock_request_key(t,actor,'tasks.create',k);
  result := core.claim_idempotency(t,actor,'tasks.create',k,h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.tasks(tenant_id,task_id,case_id,title,required,lifecycle)
    VALUES(t,id,parent,btrim(title_text),coalesce(mandatory,true),'ready');
  result := jsonb_build_object('caseId',parent,'taskId',id,'title',btrim(title_text),
    'required',coalesce(mandatory,true),'lifecycle','ready','version',1);
  PERFORM core.record_tenant_event(t,'task.created',result);
  PERFORM core.finish_idempotency(t,actor,'tasks.create',k,201,result,'task',id);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION core.cmd_create_task(uuid,uuid,text,boolean,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_task(uuid,uuid,text,boolean,text,bytea) TO agentdb_api;

CREATE FUNCTION core.assert_jsonb_exact_keys(p jsonb, keys text[]) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT (p ?& keys) OR p - keys <> '{}'::jsonb THEN
    PERFORM core.fail_closed('validation_failed','model spend fields');
  END IF;
END $$;
REVOKE ALL ON FUNCTION core.assert_jsonb_exact_keys(jsonb,text[]) FROM PUBLIC;

CREATE FUNCTION core.assert_jsonb_int_range(v jsonb, lo integer, hi integer, field text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v::text !~ '^[0-9]+$'
     OR v::numeric NOT BETWEEN lo AND hi THEN
    PERFORM core.fail_closed('validation_failed',field);
  END IF;
END $$;
REVOKE ALL ON FUNCTION core.assert_jsonb_int_range(jsonb,integer,integer,text) FROM PUBLIC;

CREATE TABLE core.agent_settings_versions (
  tenant_id uuid NOT NULL, installation_id uuid NOT NULL,
  settings_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  settings_key text NOT NULL CHECK(settings_key='model-spend'),
  schema_key text NOT NULL CHECK(schema_key='model.spend.v1'),
  version integer NOT NULL CHECK(version>0), values jsonb NOT NULL,
  actor_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  content_sha256 bytea NOT NULL CHECK(octet_length(content_sha256)=32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,settings_version_id),
  UNIQUE(tenant_id,installation_id,settings_key,version),
  FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id)
);
SELECT core.apply_forced_rls('core.agent_settings_versions');
CREATE POLICY tenant_scope ON core.agent_settings_versions USING(core.tenant_visible(tenant_id));
CREATE TRIGGER settings_immutable BEFORE UPDATE OR DELETE ON core.agent_settings_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
REVOKE ALL ON core.agent_settings_versions FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_put_agent_settings(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  install uuid := (p->>'installationId')::uuid; policy jsonb := p->'values';
  rev integer; v core.agent_settings_versions; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id=t AND m.principal_id=actor
    AND m.role_name='tenant_admin' AND m.workspace_id IS NULL AND m.revoked_at IS NULL
    AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied','model spend policy administrator');
  END IF;
  PERFORM core.lock_request_key(t,actor,'agent.settings.put',p_key);
  PERFORM 1 FROM core.agent_installations WHERE tenant_id=t AND installation_id=install AND lifecycle='active' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','active installation'); END IF;
  result := core.claim_idempotency(t,actor,'agent.settings.put',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','settingsKey','schemaKey','values','expectedVersion']);
  PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
  PERFORM core.assert_jsonb_exact_keys(policy,ARRAY['priceVersion','currency','maxRunCost']);
  IF p->>'settingsKey' IS DISTINCT FROM 'model-spend' OR p->>'schemaKey' IS DISTINCT FROM 'model.spend.v1'
    OR jsonb_typeof(policy->'maxRunCost') <> 'string' OR jsonb_typeof(policy->'priceVersion') <> 'string'
    OR policy->>'maxRunCost' !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$'
    OR NOT EXISTS(SELECT FROM core.model_price_versions WHERE price_version=policy->>'priceVersion'
      AND currency=policy->>'currency') THEN
    PERFORM core.fail_closed('validation_failed','reviewed model spend policy');
  END IF;
  SELECT coalesce(max(version),0) INTO rev FROM core.agent_settings_versions
    WHERE tenant_id=t AND installation_id=install AND settings_key='model-spend';
  IF rev <> (p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','policy revision'); END IF;
  -- All three values are closed ASCII strings. Serialize in canonical key order.
  INSERT INTO core.agent_settings_versions(tenant_id,installation_id,settings_key,schema_key,version,values,
    actor_principal_id,content_sha256)
  VALUES(t,install,'model-spend','model.spend.v1',rev+1,policy,actor,sha256(convert_to(format(
    '{"currency":%s,"maxRunCost":%s,"priceVersion":%s}',policy->'currency',policy->'maxRunCost',policy->'priceVersion'),'UTF8')))
  RETURNING * INTO v;
  result := jsonb_build_object('tenantId',t,'installationId',install,'settingsKey',v.settings_key,
    'settingsVersionId',v.settings_version_id,'version',v.version,'schemaKey',v.schema_key,'values',policy,
    'contentSha256',encode(v.content_sha256,'hex'),'actorPrincipalId',actor,'createdAt',v.created_at);
  PERFORM core.record_tenant_event(t,'agent.settings.changed',(result-'values')||jsonb_build_object('previousVersion',rev));
  PERFORM core.finish_idempotency(t,actor,'agent.settings.put',p_key,200,result,'settings',v.settings_version_id);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION core.cmd_put_agent_settings(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_agent_settings(jsonb,text,bytea) TO agentdb_api;

CREATE TABLE core.run_model_spend (
  tenant_id uuid NOT NULL, run_id uuid NOT NULL, installation_id uuid NOT NULL,
  settings_version_id uuid, settings_sha256 bytea,
  price_version text REFERENCES core.model_price_versions(price_version),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  cap numeric(24,12) NOT NULL CHECK (cap >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id, run_id),
  FOREIGN KEY(tenant_id, run_id) REFERENCES core.runs(tenant_id, run_id),
  FOREIGN KEY(tenant_id, installation_id) REFERENCES core.agent_installations(tenant_id, installation_id),
  FOREIGN KEY(tenant_id, settings_version_id) REFERENCES core.agent_settings_versions(tenant_id, settings_version_id),
  CHECK ((settings_version_id IS NULL) = (settings_sha256 IS NULL)),
  CHECK ((settings_version_id IS NULL) = (price_version IS NULL)),
  CHECK ((settings_version_id IS NULL) = (currency IS NULL)),
  CHECK (settings_version_id IS NOT NULL OR cap = 0)
);
ALTER TABLE core.run_model_spend OWNER TO agentdb_owner;
REVOKE ALL ON core.run_model_spend FROM PUBLIC;
GRANT SELECT ON core.run_model_spend TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.run_model_spend');
CREATE POLICY tenant_scope ON core.run_model_spend
  USING(core.tenant_visible(tenant_id))
  WITH CHECK(core.tenant_visible(tenant_id));
CREATE TRIGGER run_model_spend_immutable BEFORE UPDATE OR DELETE ON core.run_model_spend
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- A pre-upgrade run has no spend authority. Backfill under migration-only visibility.
DO $$ DECLARE prior text := current_setting('agentdb.scope',true);
BEGIN
  PERFORM set_config('agentdb.scope','platform',true);
  INSERT INTO core.run_model_spend(tenant_id,run_id,installation_id,cap)
    SELECT tenant_id,run_id,installation_id,0 FROM core.runs;
  PERFORM set_config('agentdb.scope',coalesce(prior,''),true);
END $$;

CREATE FUNCTION core.snapshot_run_model_spend(t uuid, run uuid, install uuid, request jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE setting core.agent_settings_versions; requested numeric(24,12); cap numeric(24,12);
BEGIN
  IF request IS NOT NULL THEN
    IF jsonb_typeof(request) <> 'object' OR
       (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(request) AS keys(k))
         IS DISTINCT FROM ARRAY['currency','maxCost']::text[] OR
       jsonb_typeof(request->'maxCost') <> 'string' OR
       request->>'maxCost' !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$' OR
       request->>'currency' !~ '^[A-Z]{3}$' THEN
      PERFORM core.fail_closed('validation_failed', 'caller model spend cap');
    END IF;
    requested := (request->>'maxCost')::numeric;
  END IF;
  SELECT * INTO setting FROM core.agent_settings_versions
    WHERE tenant_id=t AND installation_id=install AND settings_key='model-spend'
    ORDER BY version DESC LIMIT 1;
  IF setting.settings_version_id IS NULL THEN
    IF request IS NOT NULL THEN PERFORM core.fail_closed('validation_failed', 'model spend policy absent'); END IF;
    INSERT INTO core.run_model_spend(tenant_id, run_id, installation_id, cap)
      VALUES(t, run, install, 0);
  ELSE
    IF request IS NOT NULL AND request->>'currency' IS DISTINCT FROM setting.values->>'currency' THEN
      PERFORM core.fail_closed('validation_failed', 'model spend currency mismatch');
    END IF;
    cap := (setting.values->>'maxRunCost')::numeric;
    IF requested > cap THEN PERFORM core.fail_closed('validation_failed', 'caller cap exceeds policy'); END IF;
    INSERT INTO core.run_model_spend(tenant_id, run_id, installation_id, settings_version_id,
      settings_sha256, price_version, currency, cap)
    VALUES(t, run, install, setting.settings_version_id,
      setting.content_sha256, setting.values->>'priceVersion', setting.values->>'currency',
      COALESCE(requested, cap));
  END IF;
END $$;
REVOKE ALL ON FUNCTION core.snapshot_run_model_spend(uuid,uuid,uuid,jsonb) FROM PUBLIC;

CREATE TABLE core.model_call_intents (
  tenant_id uuid NOT NULL, run_id uuid NOT NULL, call_id uuid NOT NULL,
  request_id text NOT NULL CHECK (request_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$'),
  execution_id uuid NOT NULL, attempt_id uuid NOT NULL, generation integer NOT NULL CHECK (generation > 0),
  model_key text NOT NULL CHECK (model_key ~ '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$'),
  price_version text NOT NULL REFERENCES core.model_price_versions(price_version),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  max_input_tokens bigint NOT NULL CHECK (max_input_tokens BETWEEN 0 AND 1000000000),
  max_output_tokens bigint NOT NULL CHECK (max_output_tokens BETWEEN 0 AND 1000000000),
  reserved_cost numeric(24,12) NOT NULL CHECK (reserved_cost >= 0),
  commitment jsonb NOT NULL CHECK (jsonb_typeof(commitment) = 'object' AND octet_length(commitment::text) <= 4096),
  request_sha256 bytea NOT NULL CHECK (octet_length(request_sha256) = 32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, run_id, call_id),
  UNIQUE (tenant_id, run_id, request_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.run_model_spend(tenant_id, run_id),
  FOREIGN KEY (tenant_id, execution_id) REFERENCES core.executions(tenant_id, execution_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts(tenant_id, attempt_id)
);
CREATE TABLE core.model_call_uncertainties (
  tenant_id uuid NOT NULL, run_id uuid NOT NULL, call_id uuid NOT NULL,
  reason_sha256 bytea NOT NULL CHECK (octet_length(reason_sha256) = 32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id, run_id, call_id),
  FOREIGN KEY(tenant_id, run_id, call_id) REFERENCES core.model_call_intents(tenant_id, run_id, call_id)
);
CREATE TABLE core.model_call_resolutions (
  tenant_id uuid NOT NULL, run_id uuid NOT NULL, call_id uuid NOT NULL,
  source text NOT NULL CHECK(source IN ('worker', 'reconciliation')),
  outcome text NOT NULL CHECK(outcome IN ('charged', 'not_charged')),
  actual_input_tokens bigint NOT NULL CHECK(actual_input_tokens BETWEEN 0 AND 1000000000),
  actual_output_tokens bigint NOT NULL CHECK(actual_output_tokens BETWEEN 0 AND 1000000000),
  actual_cost numeric(24,12) NOT NULL CHECK(actual_cost >= 0),
  evidence_sha256 bytea NOT NULL CHECK(octet_length(evidence_sha256) = 32),
  evidence_artifact_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id, run_id, call_id),
  FOREIGN KEY(tenant_id, run_id, call_id) REFERENCES core.model_call_intents(tenant_id, run_id, call_id),
  FOREIGN KEY(tenant_id, evidence_artifact_id) REFERENCES core.artifacts(tenant_id, artifact_id),
  CHECK(source <> 'reconciliation' OR evidence_artifact_id IS NOT NULL),
  CHECK(outcome = 'charged' OR (actual_input_tokens = 0 AND actual_output_tokens = 0 AND actual_cost = 0))
);
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['model_call_intents','model_call_uncertainties','model_call_resolutions'] LOOP
    EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner', table_name);
    EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC', table_name);
    EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api,agentdb_coordinator', table_name);
    PERFORM core.apply_forced_rls(('core.' || table_name)::regclass);
    EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(core.tenant_visible(tenant_id)) WITH CHECK(core.tenant_visible(tenant_id))', table_name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()', table_name || '_immutable', table_name);
  END LOOP;
END $$;

CREATE FUNCTION core.model_spend_cost(p_price text, p_model text, p_input bigint, p_output bigint)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE rate jsonb; total numeric;
BEGIN
  SELECT rates->p_model INTO rate FROM core.model_price_versions WHERE price_version = p_price;
  IF rate IS NULL OR p_input NOT BETWEEN 0 AND 1000000000 OR p_output NOT BETWEEN 0 AND 1000000000 THEN
    PERFORM core.fail_closed('validation_failed', 'reviewed model rate and token bounds');
  END IF;
  -- Validate even prices inserted before the upgrade. Round up once, in picounits.
  PERFORM core.assert_jsonb_exact_keys(rate,ARRAY['inputPerMillion','outputPerMillion']);
  IF jsonb_typeof(rate->'inputPerMillion') <> 'string' OR jsonb_typeof(rate->'outputPerMillion') <> 'string'
     OR rate->>'inputPerMillion' !~ '^(0|[1-9][0-9]{0,6})(\.[0-9]{1,12})?$'
     OR rate->>'outputPerMillion' !~ '^(0|[1-9][0-9]{0,6})(\.[0-9]{1,12})?$' THEN
    PERFORM core.fail_closed('validation_failed','model price format');
  END IF;
  IF (rate->>'inputPerMillion')::numeric > 1000000 OR (rate->>'outputPerMillion')::numeric > 1000000 THEN
    PERFORM core.fail_closed('validation_failed','model price range');
  END IF;
  total := p_input * (rate->>'inputPerMillion')::numeric + p_output * (rate->>'outputPerMillion')::numeric;
  RETURN ceil(total * 1000000) * 0.000000000001;
END $$;
ALTER FUNCTION core.model_spend_cost(text,text,bigint,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.model_spend_cost(text,text,bigint,bigint) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.model_spend_balance(p_tenant uuid, p_run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE budget core.run_model_spend; spent numeric(36,12); outstanding numeric(36,12);
BEGIN
  SELECT * INTO budget FROM core.run_model_spend WHERE tenant_id = p_tenant AND run_id = p_run;
  IF budget.run_id IS NULL THEN PERFORM core.fail_closed('not_found', 'run model spend'); END IF;
  SELECT COALESCE(sum(CASE WHEN resolution.call_id IS NULL THEN 0 ELSE resolution.actual_cost END), 0),
         COALESCE(sum(CASE WHEN resolution.call_id IS NULL THEN intent.reserved_cost ELSE 0 END), 0)
    INTO spent, outstanding
    FROM core.model_call_intents intent LEFT JOIN core.model_call_resolutions resolution
      ON resolution.tenant_id = intent.tenant_id AND resolution.run_id = intent.run_id AND resolution.call_id = intent.call_id
    WHERE intent.tenant_id = p_tenant AND intent.run_id = p_run;
  RETURN jsonb_build_object('runId', p_run, 'currency', budget.currency,
    'priceVersion', budget.price_version, 'cap', budget.cap::text,
    'spent', spent::text, 'outstanding', outstanding::text,
    'available', (budget.cap - spent - outstanding)::text,
    'settingsVersionId', budget.settings_version_id);
END $$;
ALTER FUNCTION core.model_spend_balance(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.model_spend_balance(uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.require_worker_execution(id uuid, gen integer, token text)
RETURNS core.executions LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions;
BEGIN
  e := core.live_worker_execution(id,gen);
  PERFORM core.require_active_tenant(e.tenant_id);
  PERFORM core.queue_require_recovery_active();
  PERFORM 1 FROM core.work_attempts a JOIN core.work_items i USING(tenant_id,work_item_id,run_id,generation)
    JOIN core.runs r USING(tenant_id,run_id)
    JOIN core.executions x ON x.tenant_id=a.tenant_id AND x.attempt_id=a.attempt_id
      AND x.execution_id=id AND x.status='running' AND x.work_item_id=i.work_item_id
    WHERE a.tenant_id=e.tenant_id AND a.attempt_id=e.attempt_id AND a.run_id=e.run_id
      AND a.generation=gen AND i.lifecycle='claimed' AND r.lifecycle='running'
      AND a.attempt_token_sha256=sha256(convert_to(token,'UTF8')) FOR UPDATE OF a,x;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','model spend execution'); END IF;
  RETURN e;
END $$;
REVOKE ALL ON FUNCTION core.require_worker_execution(uuid,integer,text) FROM PUBLIC;

CREATE FUNCTION core.cmd_reserve_model_spend(p jsonb, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE execution core.executions; budget core.run_model_spend; intent core.model_call_intents;
  bound numeric(24,12); balance jsonb; v_call_id uuid; digest bytea;
BEGIN
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['executionId','generation','callId','requestId',
    'requestSha256','modelKey','priceVersion','currency','maxInputTokens','maxOutputTokens']);
  PERFORM core.assert_jsonb_int_range(p->'generation',1,2147483647,'generation');
  PERFORM core.assert_jsonb_int_range(p->'maxInputTokens',0,1000000000,'maxInputTokens');
  PERFORM core.assert_jsonb_int_range(p->'maxOutputTokens',0,1000000000,'maxOutputTokens');
  execution := core.require_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer, p_token);
  v_call_id := (p->>'callId')::uuid;
  digest := core.require_sha256(p->>'requestSha256');
  IF p->>'requestId' IS NULL OR p->>'requestId' !~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed','model request identity');
  END IF;
  SELECT * INTO budget FROM core.run_model_spend
    WHERE tenant_id = execution.tenant_id AND run_id = execution.run_id FOR UPDATE;
  IF budget.settings_version_id IS NULL OR budget.price_version IS DISTINCT FROM p->>'priceVersion'
     OR budget.currency IS DISTINCT FROM p->>'currency' THEN
    PERFORM core.fail_closed('validation_failed','run price and currency commitment');
  END IF;
  SELECT * INTO intent FROM core.model_call_intents
    WHERE tenant_id = execution.tenant_id AND run_id = execution.run_id AND call_id = v_call_id;
  IF intent.call_id IS NOT NULL THEN
    IF intent.commitment IS DISTINCT FROM p THEN PERFORM core.fail_closed('idempotency_conflict','model call commitment'); END IF;
    IF EXISTS(SELECT 1 FROM core.model_call_uncertainties WHERE tenant_id=execution.tenant_id
        AND run_id=execution.run_id AND call_id=v_call_id) OR
       EXISTS(SELECT 1 FROM core.model_call_resolutions WHERE tenant_id=execution.tenant_id
        AND run_id=execution.run_id AND call_id=v_call_id) THEN
      PERFORM core.fail_closed('invalid_transition','model call is uncertain or resolved');
    END IF;
    RETURN jsonb_build_object('callId',v_call_id,'reservedCost',intent.reserved_cost::text,
      'currency',intent.currency,'priceVersion',intent.price_version,'balance',core.model_spend_balance(execution.tenant_id,execution.run_id));
  END IF;
  IF EXISTS(SELECT 1 FROM core.model_call_intents WHERE tenant_id=execution.tenant_id
      AND run_id=execution.run_id AND request_id=p->>'requestId') THEN
    PERFORM core.fail_closed('idempotency_conflict','model request identity');
  END IF;
  bound := core.model_spend_cost(budget.price_version,p->>'modelKey',
    (p->>'maxInputTokens')::bigint,(p->>'maxOutputTokens')::bigint);
  balance := core.model_spend_balance(execution.tenant_id,execution.run_id);
  IF bound > (balance->>'available')::numeric THEN
    PERFORM core.fail_closed('policy_denied','model spend cap');
  END IF;
  INSERT INTO core.model_call_intents(tenant_id,run_id,call_id,request_id,execution_id,attempt_id,generation,
    model_key,price_version,currency,max_input_tokens,max_output_tokens,reserved_cost,commitment,request_sha256)
  VALUES(execution.tenant_id,execution.run_id,v_call_id,p->>'requestId',execution.execution_id,
    execution.attempt_id,(p->>'generation')::integer,p->>'modelKey',budget.price_version,budget.currency,
    (p->>'maxInputTokens')::bigint,(p->>'maxOutputTokens')::bigint,bound,p,digest);
  RETURN jsonb_build_object('callId',v_call_id,'reservedCost',bound::text,
    'currency',budget.currency,'priceVersion',budget.price_version,
    'balance',core.model_spend_balance(execution.tenant_id,execution.run_id));
END $$;
ALTER FUNCTION core.cmd_reserve_model_spend(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_reserve_model_spend(jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_reserve_model_spend(jsonb,text) TO agentdb_api;

CREATE FUNCTION core.cmd_settle_model_spend(p jsonb, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE execution core.executions; budget core.run_model_spend; intent core.model_call_intents;
  resolution core.model_call_resolutions; actual numeric(24,12); digest bytea; v_call_id uuid;
BEGIN
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['executionId','generation','callId',
    'actualInputTokens','actualOutputTokens','evidenceSha256']);
  PERFORM core.assert_jsonb_int_range(p->'generation',1,2147483647,'generation');
  PERFORM core.assert_jsonb_int_range(p->'actualInputTokens',0,1000000000,'actualInputTokens');
  PERFORM core.assert_jsonb_int_range(p->'actualOutputTokens',0,1000000000,'actualOutputTokens');
  execution := core.require_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer, p_token);
  v_call_id := (p->>'callId')::uuid;
  digest := core.require_sha256(p->>'evidenceSha256');
  SELECT * INTO budget FROM core.run_model_spend
    WHERE tenant_id=execution.tenant_id AND run_id=execution.run_id FOR UPDATE;
  SELECT * INTO intent FROM core.model_call_intents WHERE tenant_id=execution.tenant_id
    AND run_id=execution.run_id AND call_id=v_call_id;
  IF intent.call_id IS NULL OR intent.execution_id IS DISTINCT FROM execution.execution_id
     OR intent.generation IS DISTINCT FROM (p->>'generation')::integer THEN
    PERFORM core.fail_closed('not_found','model call intent');
  END IF;
  SELECT * INTO resolution FROM core.model_call_resolutions WHERE tenant_id=execution.tenant_id
    AND run_id=execution.run_id AND call_id=v_call_id;
  IF resolution.call_id IS NOT NULL THEN
    IF resolution.source IS DISTINCT FROM 'worker' OR resolution.outcome IS DISTINCT FROM 'charged'
       OR resolution.actual_input_tokens IS DISTINCT FROM (p->>'actualInputTokens')::bigint
       OR resolution.actual_output_tokens IS DISTINCT FROM (p->>'actualOutputTokens')::bigint
       OR resolution.evidence_sha256 IS DISTINCT FROM digest THEN
      PERFORM core.fail_closed('idempotency_conflict','model settlement');
    END IF;
    RETURN jsonb_build_object('callId',v_call_id,'actualCost',resolution.actual_cost::text,
      'balance',core.model_spend_balance(execution.tenant_id,execution.run_id));
  END IF;
  IF EXISTS(SELECT 1 FROM core.model_call_uncertainties WHERE tenant_id=execution.tenant_id
      AND run_id=execution.run_id AND call_id=v_call_id) THEN
    PERFORM core.fail_closed('invalid_transition','uncertain model usage requires reconciliation');
  END IF;
  IF (p->>'actualInputTokens')::bigint > intent.max_input_tokens OR
     (p->>'actualOutputTokens')::bigint > intent.max_output_tokens THEN
    PERFORM core.fail_closed('validation_failed','model usage exceeds commitment');
  END IF;
  actual := core.model_spend_cost(intent.price_version,intent.model_key,
    (p->>'actualInputTokens')::bigint,(p->>'actualOutputTokens')::bigint);
  INSERT INTO core.model_call_resolutions(tenant_id,run_id,call_id,source,outcome,
    actual_input_tokens,actual_output_tokens,actual_cost,evidence_sha256)
  VALUES(execution.tenant_id,execution.run_id,v_call_id,'worker','charged',
    (p->>'actualInputTokens')::bigint,(p->>'actualOutputTokens')::bigint,actual,digest);
  RETURN jsonb_build_object('callId',v_call_id,'actualCost',actual::text,
    'balance',core.model_spend_balance(execution.tenant_id,execution.run_id));
END $$;
ALTER FUNCTION core.cmd_settle_model_spend(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_settle_model_spend(jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_settle_model_spend(jsonb,text) TO agentdb_api;

CREATE FUNCTION core.cmd_mark_model_spend_uncertain(p jsonb, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE execution core.executions; intent core.model_call_intents;
  uncertainty core.model_call_uncertainties; digest bytea; v_call_id uuid;
BEGIN
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['executionId','generation','callId','reasonSha256']);
  PERFORM core.assert_jsonb_int_range(p->'generation',1,2147483647,'generation');
  execution := core.require_worker_execution((p->>'executionId')::uuid, (p->>'generation')::integer, p_token);
  v_call_id := (p->>'callId')::uuid;
  digest := core.require_sha256(p->>'reasonSha256');
  PERFORM 1 FROM core.run_model_spend
    WHERE tenant_id=execution.tenant_id AND run_id=execution.run_id FOR UPDATE;
  SELECT * INTO intent FROM core.model_call_intents
    WHERE tenant_id=execution.tenant_id AND run_id=execution.run_id AND call_id=v_call_id;
  IF intent.call_id IS NULL OR intent.execution_id IS DISTINCT FROM execution.execution_id
     OR intent.generation IS DISTINCT FROM (p->>'generation')::integer THEN
    PERFORM core.fail_closed('not_found','model call intent');
  END IF;
  IF EXISTS(SELECT 1 FROM core.model_call_resolutions WHERE tenant_id=execution.tenant_id
      AND run_id=execution.run_id AND call_id=v_call_id) THEN
    PERFORM core.fail_closed('invalid_transition','model call already settled');
  END IF;
  SELECT * INTO uncertainty FROM core.model_call_uncertainties
    WHERE tenant_id=execution.tenant_id AND run_id=execution.run_id AND call_id=v_call_id;
  IF uncertainty.call_id IS NOT NULL THEN
    IF uncertainty.reason_sha256 IS DISTINCT FROM digest THEN
      PERFORM core.fail_closed('idempotency_conflict','model uncertainty reason');
    END IF;
  ELSE
    INSERT INTO core.model_call_uncertainties(tenant_id,run_id,call_id,reason_sha256)
      VALUES(execution.tenant_id,execution.run_id,v_call_id,digest);
  END IF;
  RETURN jsonb_build_object('callId',v_call_id,'state','uncertain',
    'balance',core.model_spend_balance(execution.tenant_id,execution.run_id));
END $$;
ALTER FUNCTION core.cmd_mark_model_spend_uncertain(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_mark_model_spend_uncertain(jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_mark_model_spend_uncertain(jsonb,text) TO agentdb_api;

-- Only a tenant administrator may adjudicate uncertain usage. A finalized tenant
-- artifact and exact old-attempt/reason fence are required even for no charge.
CREATE FUNCTION core.cmd_reconcile_model_spend(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE tenant uuid; actor uuid; budget core.run_model_spend; intent core.model_call_intents;
  uncertainty core.model_call_uncertainties; resolution core.model_call_resolutions;
  v_run_id uuid; v_call_id uuid; v_attempt_id uuid; digest bytea; reason_digest bytea;
  v_evidence_artifact_id uuid; amount numeric(24,12);
BEGIN
  PERFORM core.require_scope('tenant');
  tenant := core.current_tenant_id(); actor := core.current_principal_id();
  PERFORM core.require_active_tenant(tenant);
  IF NOT EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=tenant AND principal_id=actor
      AND workspace_id IS NULL AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp()
      AND (valid_until IS NULL OR valid_until>clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied','model spend adjudication');
  END IF;
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['runId','callId','attemptId','generation',
    'expectedReasonSha256','outcome','actualInputTokens','actualOutputTokens',
    'evidenceArtifactId','evidenceSha256']);
  PERFORM core.assert_jsonb_int_range(p->'generation',1,2147483647,'generation');
  PERFORM core.assert_jsonb_int_range(p->'actualInputTokens',0,1000000000,'actualInputTokens');
  PERFORM core.assert_jsonb_int_range(p->'actualOutputTokens',0,1000000000,'actualOutputTokens');
  IF jsonb_typeof(p->'evidenceArtifactId') IS DISTINCT FROM 'string'
     OR p->>'evidenceArtifactId' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','model reconciliation evidence identity');
  END IF;
  v_run_id := (p->>'runId')::uuid; v_call_id := (p->>'callId')::uuid;
  v_attempt_id := (p->>'attemptId')::uuid;
  digest := core.require_sha256(p->>'evidenceSha256');
  reason_digest := core.require_sha256(p->>'expectedReasonSha256');
  SELECT artifact_id INTO v_evidence_artifact_id FROM core.artifacts
    WHERE tenant_id=tenant AND artifact_id=(p->>'evidenceArtifactId')::uuid
      AND status='finalized' AND content_sha256=digest FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','finalized evidence'); END IF;
  SELECT * INTO budget FROM core.run_model_spend WHERE tenant_id=tenant AND run_id=v_run_id FOR UPDATE;
  IF budget.run_id IS NULL THEN PERFORM core.fail_closed('not_found','run model spend'); END IF;
  SELECT * INTO intent FROM core.model_call_intents WHERE tenant_id=tenant AND run_id=v_run_id AND call_id=v_call_id;
  IF intent.call_id IS NULL OR intent.attempt_id IS DISTINCT FROM v_attempt_id
     OR intent.generation IS DISTINCT FROM (p->>'generation')::integer THEN
    PERFORM core.fail_closed('version_conflict','uncertain model call fence');
  END IF;
  IF EXISTS(SELECT 1 FROM core.work_attempts WHERE tenant_id=tenant AND attempt_id=v_attempt_id
      AND lifecycle='active') THEN
    PERFORM core.fail_closed('invalid_transition','old attempt still active');
  END IF;
  SELECT * INTO resolution FROM core.model_call_resolutions
    WHERE tenant_id=tenant AND run_id=v_run_id AND call_id=v_call_id;
  IF resolution.call_id IS NOT NULL AND resolution.source IS DISTINCT FROM 'reconciliation' THEN
    PERFORM core.fail_closed('invalid_transition','model call already settled');
  END IF;
  SELECT * INTO uncertainty FROM core.model_call_uncertainties
    WHERE tenant_id=tenant AND run_id=v_run_id AND call_id=v_call_id;
  IF uncertainty.call_id IS NULL THEN
    -- A crashed worker may never have reported the timeout. Keep the bound
    -- until an administrator supplies finalized adjudication and pins a reason.
    INSERT INTO core.model_call_uncertainties(tenant_id,run_id,call_id,reason_sha256)
      VALUES(tenant,v_run_id,v_call_id,reason_digest);
  ELSIF uncertainty.reason_sha256 IS DISTINCT FROM reason_digest THEN
    PERFORM core.fail_closed('version_conflict','uncertain model call reason');
  END IF;
  IF p->>'outcome' NOT IN ('charged','not_charged') OR p->>'outcome' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','model reconciliation outcome');
  END IF;
  IF p->>'outcome'='not_charged' AND
     ((p->>'actualInputTokens')::bigint<>0 OR (p->>'actualOutputTokens')::bigint<>0) THEN
    PERFORM core.fail_closed('validation_failed','no-charge usage');
  END IF;
  IF (p->>'actualInputTokens')::bigint > intent.max_input_tokens OR
     (p->>'actualOutputTokens')::bigint > intent.max_output_tokens THEN
    PERFORM core.fail_closed('validation_failed','model usage exceeds commitment');
  END IF;
  amount := CASE WHEN p->>'outcome'='not_charged' THEN 0 ELSE
    core.model_spend_cost(intent.price_version,intent.model_key,
      (p->>'actualInputTokens')::bigint,(p->>'actualOutputTokens')::bigint) END;
  IF resolution.call_id IS NOT NULL THEN
    IF resolution.source IS DISTINCT FROM 'reconciliation' OR resolution.outcome IS DISTINCT FROM p->>'outcome'
       OR resolution.actual_input_tokens IS DISTINCT FROM (p->>'actualInputTokens')::bigint
       OR resolution.actual_output_tokens IS DISTINCT FROM (p->>'actualOutputTokens')::bigint
       OR resolution.evidence_artifact_id IS DISTINCT FROM v_evidence_artifact_id
       OR resolution.evidence_sha256 IS DISTINCT FROM digest THEN
      PERFORM core.fail_closed('idempotency_conflict','model reconciliation');
    END IF;
  ELSE
    INSERT INTO core.model_call_resolutions(tenant_id,run_id,call_id,source,outcome,
      actual_input_tokens,actual_output_tokens,actual_cost,evidence_sha256,evidence_artifact_id)
    VALUES(tenant,v_run_id,v_call_id,'reconciliation',p->>'outcome',
      (p->>'actualInputTokens')::bigint,(p->>'actualOutputTokens')::bigint,amount,digest,
      v_evidence_artifact_id);
  END IF;
  RETURN jsonb_build_object('callId',v_call_id,'outcome',p->>'outcome','actualCost',amount::text,
    'balance',core.model_spend_balance(tenant,v_run_id));
END $$;
ALTER FUNCTION core.cmd_reconcile_model_spend(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_reconcile_model_spend(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_reconcile_model_spend(jsonb) TO agentdb_api;

CREATE OR REPLACE FUNCTION core.cmd_accept_query(
  p_run_id uuid,
  p_work_item_id uuid,
  p_input_artifact_id uuid,
  p_context_manifest_id uuid,
  p_input_sha256 text,
  p_input_text text,
  p_installation_id uuid,
  p_idempotency_key text,
  p_request_hash bytea,
  p_case_id uuid,
  p_task_id uuid,
  p_input_attachments jsonb,
  p_model_spend jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  result jsonb;
  inst core.agent_installations;
  dep core.agent_deployments;
  installations integer;
  input_bytes bytea;
  input_sha bytea;
  input_media text;
  input_delivery jsonb;
  input_commitment jsonb;
  uploaded core.artifacts;
  snapshot_id uuid := gen_random_uuid();
  snapshot_artifact uuid := gen_random_uuid();
  snapshot_text text := '{"contextVersion":1,"items":[]}';
  snapshot_bytes bytea := convert_to('{"contextVersion":1,"items":[]}', 'UTF8');
  context jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.queue_require_recovery_active();
  PERFORM core.lock_request_key(t,actor,'queries.accept',p_idempotency_key);
  replay := core.claim_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN
    RETURN replay;
  END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed','case and task must be supplied together');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_writer(t,actor,p_case_id);
    PERFORM 1 FROM core.tasks WHERE tenant_id=t AND case_id=p_case_id AND task_id=p_task_id
      AND lifecycle='ready' FOR SHARE;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found','ready case task'); END IF;
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;

  -- Route: the named active installation, or the tenant's only active one.
  IF p_installation_id IS NULL THEN
    SELECT count(*) INTO installations FROM core.agent_installations
     WHERE tenant_id = t AND lifecycle = 'active';
    IF installations <> 1 THEN
      PERFORM core.fail_closed('validation_failed', 'installationId required');
    END IF;
    SELECT * INTO inst FROM core.agent_installations WHERE tenant_id = t AND lifecycle = 'active' FOR SHARE;
  ELSE
    SELECT * INTO inst FROM core.agent_installations
     WHERE tenant_id = t AND installation_id = p_installation_id AND lifecycle = 'active' FOR SHARE;
  END IF;
  IF inst.installation_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'active installation');
  END IF;
  SELECT * INTO dep FROM core.agent_deployments
   WHERE tenant_id = t AND installation_id = inst.installation_id AND lifecycle = 'active' FOR SHARE;
  IF dep.deployment_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'active deployment');
  END IF;

  INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle)
  VALUES (t, p_run_id, p_case_id, p_task_id, inst.installation_id, inst.definition_id, inst.version_id,
          left(p_idempotency_key, 128), inst.config_fingerprint, 'queued');
  PERFORM core.snapshot_run_model_spend(t,p_run_id,inst.installation_id,p_model_spend);
  INSERT INTO core.work_items (tenant_id, case_id, task_id, work_item_id, run_id, definition_id, queue_name,
                               root_work_item_id)
  VALUES (t, p_case_id, p_task_id, p_work_item_id, p_run_id, inst.definition_id, dep.queue_name, NULL);
  UPDATE core.work_items SET root_work_item_id = p_work_item_id
   WHERE tenant_id = t AND work_item_id = p_work_item_id;

  -- Input commitment.
  IF p_input_text IS NOT NULL THEN
    input_bytes := convert_to(p_input_text, 'UTF8');
    IF octet_length(input_bytes) > 65536 THEN
      PERFORM core.fail_closed('validation_failed', 'input exceeds 65536 UTF-8 bytes');
    END IF;
    input_sha := sha256(input_bytes);
    IF p_input_sha256 IS NOT NULL AND lower(p_input_sha256) <> encode(input_sha, 'hex') THEN
      PERFORM core.fail_closed('validation_failed', 'input sha256 does not match text');
    END IF;
    BEGIN
      input_media := CASE WHEN jsonb_typeof(p_input_text::jsonb) = 'object'
                          THEN 'application/json' ELSE 'text/plain' END;
    EXCEPTION WHEN invalid_text_representation THEN
      input_media := 'text/plain';
    END;
    INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                                byte_size, media_type, storage_backend, storage_handle,
                                classification, status, metadata, created_by_principal_id,
                                finalized_at)
    VALUES (t, p_input_artifact_id, p_run_id, p_work_item_id, input_sha,
            octet_length(input_bytes), input_media, 'inline', 'inline:' || p_input_artifact_id,
            'internal', 'finalized',
            jsonb_build_object('purpose', 'query_input', 'inlineUtf8', p_input_text),
            actor, clock_timestamp());
    input_delivery := jsonb_build_object('inlineUtf8', p_input_text);
    input_commitment := jsonb_build_object(
      'artifactId', p_input_artifact_id, 'sha256', encode(input_sha, 'hex'),
      'byteLength', octet_length(input_bytes), 'mediaType', input_media,
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'delivery', input_delivery);
  ELSE
    PERFORM core.require_sha256(p_input_sha256);
    SELECT * INTO uploaded FROM core.artifacts
     WHERE tenant_id = t AND content_sha256 = decode(lower(p_input_sha256), 'hex')
       AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL
     ORDER BY finalized_at DESC LIMIT 1
     FOR UPDATE;
    IF uploaded.artifact_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'finalized input artifact');
    END IF;
    UPDATE core.artifacts SET run_id = p_run_id, work_item_id = p_work_item_id
     WHERE tenant_id = t AND artifact_id = uploaded.artifact_id;
    input_commitment := jsonb_build_object(
      'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
      'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
      'classification', uploaded.classification, 'classificationRegistryVersion', 1,
      'delivery', jsonb_build_object('fetch', jsonb_build_object(
        'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
        'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
        'classification', uploaded.classification, 'classificationRegistryVersion', 1,
        'operationId', 'getClaimArtifactContent', 'authorization', 'attempt',
        'pathTemplate', '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content')));
  END IF;

  -- Compiled context: no items yet, delivered as the canonical empty snapshot.
  INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                              byte_size, media_type, storage_backend, storage_handle,
                              classification, status, metadata, created_by_principal_id,
                              finalized_at)
  VALUES (t, snapshot_artifact, p_run_id, p_work_item_id, sha256(snapshot_bytes),
          octet_length(snapshot_bytes), 'application/json', 'inline',
          'inline:' || snapshot_artifact, 'internal', 'finalized',
          jsonb_build_object('purpose', 'context_snapshot', 'inlineUtf8', snapshot_text,
                             'manifestId', p_context_manifest_id, 'snapshotId', snapshot_id),
          actor, clock_timestamp());
  context := jsonb_build_object(
    'manifest', jsonb_build_object(
      'manifestId', p_context_manifest_id, 'maxClassification', 'internal',
      'classificationRegistryVersion', 1, 'itemCount', 0, 'byteLength', 0,
      'items', '[]'::jsonb),
    'snapshot', jsonb_build_object(
      'artifactId', snapshot_artifact, 'sha256', encode(sha256(snapshot_bytes), 'hex'),
      'byteLength', octet_length(snapshot_bytes), 'mediaType', 'application/json',
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'snapshotId', snapshot_id, 'manifestId', p_context_manifest_id,
      'provenance', jsonb_build_object(
        'compilerVersion', 1,
        'configurationDigest', encode(sha256(convert_to(inst.config_fingerprint::text, 'UTF8')), 'hex'),
        'redactionPolicyVersion', 1),
      'delivery', jsonb_build_object('inlineUtf8', snapshot_text),
      'itemVersions', '[]'::jsonb));

  UPDATE core.runs SET input = jsonb_build_object(
      'artifactId', input_commitment->'artifactId', 'sha256', input_commitment->'sha256',
      'byteLength', input_commitment->'byteLength', 'mediaType', input_commitment->'mediaType')
   WHERE tenant_id = t AND run_id = p_run_id;
  UPDATE core.work_items SET payload = jsonb_build_object(
      'input', input_commitment,
      'context', context,
      'release', core.claim_release_compatibility())
   WHERE tenant_id = t AND work_item_id = p_work_item_id;
  PERFORM core.record_tenant_event(t, 'run.accepted', jsonb_build_object(
    'runId', p_run_id, 'workItemId', p_work_item_id, 'installationId', inst.installation_id));

  result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1, 'parentShape', CASE WHEN p_task_id IS NULL THEN 'run' ELSE 'run_plus_task' END,
    'workItemId', p_work_item_id, 'dispatchId', p_work_item_id,
    'rootWorkItemId', p_work_item_id,
    'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id,
      'events', '/v1/runs/' || p_run_id || '/events',
      'result', '/v1/runs/' || p_run_id || '/result'));
  PERFORM core.finish_idempotency(t, actor, 'queries.accept', p_idempotency_key, 202, result,
                                  'run', p_run_id);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  TO agentdb_api, agentdb_queue_api;

-- Admission runs `queries.accept` on the queue role's transaction, and the command layer
-- reads the recovery mode first.
GRANT EXECUTE ON FUNCTION core.recovery_mode() TO agentdb_queue_api;

-- ClaimResource.leaseExpiresAt is an RFC 3339 UTC timestamp ending in Z; the restored claim
-- emitted PostgreSQL's +00:00 form, which the claim contract (and the worker) reject.
CREATE OR REPLACE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id',true),'')::uuid;
  item core.work_items;
  route jsonb;
  result jsonb;
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline timestamptz := clock_timestamp()+interval '60 seconds';
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT wi.* INTO item FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
    JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    WHERE wi.tenant_id=t AND w.worker_id=worker AND w.principal_id=actor AND w.status='active'
      AND w.revoked_at IS NULL AND d.lifecycle='active' AND wi.lifecycle='queued'
      AND wi.available_at<=clock_timestamp() AND wi.attempt_count<wi.max_attempts
      AND (wi.work_item_id=p_dispatch OR (p_dispatch IS NULL AND wi.job_id IS NULL))
    ORDER BY wi.priority DESC,wi.available_at,wi.created_at LIMIT 1 FOR UPDATE OF wi SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF item.task_id IS NOT NULL OR item.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.tasks task JOIN core.cases c USING(tenant_id,case_id)
      JOIN core.runs r USING(tenant_id,case_id,task_id)
      WHERE task.tenant_id=t AND task.task_id=item.task_id AND task.case_id=item.case_id
        AND r.run_id=item.run_id AND c.lifecycle IN ('open','in_progress')
        AND task.lifecycle IN ('ready','running') FOR SHARE OF task,c;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','claim parents'); END IF;
  END IF;
  SELECT jsonb_build_object('installationId',i.installation_id,'definitionId',i.definition_id,'versionId',i.version_id,
      'deploymentId',d.deployment_id,'poolId',d.pool_id,'agentPrincipalId',i.principal_id,
      'executableSha256',encode(v.artifact_digest,'hex'),'manifestSha256',v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i USING(tenant_id,definition_id,installation_id,version_id)
    JOIN core.agent_versions v USING(tenant_id,definition_id,version_id)
    JOIN core.agent_deployments d USING(tenant_id,definition_id,installation_id)
    WHERE r.tenant_id=t AND r.run_id=item.run_id AND d.lifecycle='active' AND i.lifecycle='active';
  IF route IS NULL THEN PERFORM core.fail_closed('invalid_transition','cohort'); END IF;
  result := core.claim_idempotency(t,actor,'queue_claim',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,run_id,worker_id,generation,attempt_token_sha256,lease_expires_at)
    VALUES(t,p_attempt,item.work_item_id,item.run_id,worker,item.generation,sha256(convert_to(token,'UTF8')),deadline);
  UPDATE core.work_items SET lifecycle='claimed',attempt_count=attempt_count+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND work_item_id=item.work_item_id;
  UPDATE core.runs SET lifecycle='running',started_at=coalesce(started_at,clock_timestamp()),updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=item.run_id;
  result := jsonb_build_object('contractVersion','agentdb.claim-resource.v2','tenantId',t,'tenantDerived',true,
    'principalId',route->'agentPrincipalId','effectiveCapabilities','[]'::jsonb,'route',route,
    'workItemId',item.work_item_id,'dispatchId',item.work_item_id,'attemptId',p_attempt,'generation',item.generation,
    'token',token,'leaseExpiresAt',to_char(deadline AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'runId',item.run_id,'parentShape','run',
    'parents',jsonb_build_object('parentShape','run','runId',item.run_id),
    'input',item.payload->'input','context',item.payload->'context','release',item.payload->'release');
  IF item.task_id IS NOT NULL THEN
    result := result || jsonb_build_object('parentShape','run_plus_task','parents',
      jsonb_build_object('parentShape','run_plus_task','runId',item.run_id,'caseId',item.case_id,'taskId',item.task_id));
  END IF;
  SELECT result || jsonb_build_object('modelSpend',core.model_spend_balance(t,item.run_id) ||
    jsonb_build_object('installationId',b.installation_id,'settingsSha256',encode(b.settings_sha256,'hex')))
    INTO result FROM core.run_model_spend b WHERE b.tenant_id=t AND b.run_id=item.run_id FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','run spend snapshot'); END IF;
  PERFORM core.finish_idempotency(t,actor,'queue_claim',p_key,201,result-'token','attempt',p_attempt);
  RETURN result;
END;
$$;
