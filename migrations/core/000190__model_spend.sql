-- Reviewed prices, installation policy, and an admission-time run budget.
-- Money is decimal throughout; no binary floating point value enters this ledger.
CREATE TABLE core.model_price_versions (
  price_version text PRIMARY KEY CHECK (price_version ~ '^[a-z0-9][a-z0-9._-]{0,127}$'),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  rates jsonb NOT NULL CHECK (jsonb_typeof(rates) = 'object' AND octet_length(rates::text) <= 65536),
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),
  reviewed_by text NOT NULL CHECK (reviewed_by ~ '^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$'),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE core.model_price_versions OWNER TO agentdb_owner;
REVOKE ALL ON core.model_price_versions FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE TRIGGER model_price_versions_immutable BEFORE UPDATE OR DELETE ON core.model_price_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.validate_model_price_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE model text; rate jsonb; key text; amount text;
BEGIN
  IF jsonb_typeof(NEW.rates) <> 'object' OR
     (SELECT count(*) FROM jsonb_object_keys(NEW.rates)) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'model price rates');
  END IF;
  FOR model, rate IN SELECT pair.model_key, pair.rate FROM jsonb_each(NEW.rates) AS pair(model_key, rate) LOOP
    IF model !~ '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$' OR jsonb_typeof(rate) <> 'object'
       OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(rate) AS keys(k))
          IS DISTINCT FROM ARRAY['inputPerMillion', 'outputPerMillion']::text[] THEN
      PERFORM core.fail_closed('validation_failed', 'model price identity');
    END IF;
    FOREACH key IN ARRAY ARRAY['inputPerMillion', 'outputPerMillion'] LOOP
      amount := rate->>key;
      IF jsonb_typeof(rate->key) <> 'string' OR amount !~ '^(0|[1-9][0-9]{0,6})(\.[0-9]{1,12})?$'
         OR amount::numeric > 1000000 THEN
        PERFORM core.fail_closed('validation_failed', 'model price rate');
      END IF;
    END LOOP;
  END LOOP;
  NEW.content_sha256 := sha256(convert_to(core.rfc8785_jsonb(
    jsonb_build_object('priceVersion', NEW.price_version, 'currency', NEW.currency, 'rates', NEW.rates)), 'UTF8'));
  RETURN NEW;
END $$;
ALTER FUNCTION core.validate_model_price_version() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_model_price_version() FROM PUBLIC;
CREATE TRIGGER model_price_versions_validate BEFORE INSERT ON core.model_price_versions
  FOR EACH ROW EXECUTE FUNCTION core.validate_model_price_version();

INSERT INTO core.agent_settings_contracts(schema_key, value_schema) VALUES
  ('model.spend.v1', '{"type":"object","additionalProperties":false,"properties":{"currency":{"type":"string","pattern":"^[A-Z]{3}$"},"priceVersion":{"type":"string","minLength":1,"maxLength":128,"pattern":"^[a-z0-9][a-z0-9._-]*$"},"maxRunCost":{"type":"string","minLength":1,"maxLength":40,"pattern":"^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$"}},"required":["currency","priceVersion","maxRunCost"]}'::jsonb);

CREATE FUNCTION core.assert_model_spend_policy(p_values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE price core.model_price_versions;
BEGIN
  PERFORM core.assert_governance_json(p_values,
    (SELECT value_schema FROM core.agent_settings_contracts WHERE schema_key = 'model.spend.v1'));
  IF jsonb_typeof(p_values) <> 'object' OR
     (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_values) AS keys(k))
       IS DISTINCT FROM ARRAY['currency', 'maxRunCost', 'priceVersion']::text[] OR
     jsonb_typeof(p_values->'maxRunCost') <> 'string' OR
     (p_values->>'maxRunCost') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$' THEN
    PERFORM core.fail_closed('validation_failed', 'model spend policy');
  END IF;
  SELECT * INTO price FROM core.model_price_versions WHERE price_version = p_values->>'priceVersion';
  IF price.price_version IS NULL OR price.currency IS DISTINCT FROM p_values->>'currency' THEN
    PERFORM core.fail_closed('validation_failed', 'reviewed price and currency');
  END IF;
END $$;
ALTER FUNCTION core.assert_model_spend_policy(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_model_spend_policy(jsonb) FROM PUBLIC, agentdb_api, agentdb_coordinator;

-- Keep the established invoice settings command intact and add one closed policy schema.
ALTER FUNCTION core.cmd_put_agent_settings(jsonb, text, bytea) RENAME TO put_invoice_agent_settings;
REVOKE ALL ON FUNCTION core.put_invoice_agent_settings(jsonb, text, bytea) FROM agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.cmd_put_agent_settings(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE tenant uuid; install uuid; actor uuid; current_setting_row core.agent_settings;
  previous core.agent_settings_versions; next_version core.agent_settings_versions; result jsonb;
BEGIN
  IF p->>'schemaKey' IS DISTINCT FROM 'model.spend.v1' THEN
    RETURN core.put_invoice_agent_settings(p, p_key, p_hash);
  END IF;
  install := (p->>'installationId')::uuid;
  tenant := core.require_settings_authority(install, true);
  actor := core.current_principal_id();
  IF NOT EXISTS (
    SELECT 1 FROM core.memberships m
     WHERE m.tenant_id = tenant AND m.principal_id = actor
       AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL
       AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'model spend policy administrator');
  END IF;
  result := core.claim_idempotency(tenant, actor, 'agent.settings.put', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.assert_jsonb_exact_keys(p, ARRAY['installationId','settingsKey','schemaKey','values','expectedVersion']);
  IF p->>'settingsKey' IS DISTINCT FROM 'model-spend' OR p->'expectedVersion' IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'model spend settings key');
  END IF;
  PERFORM core.assert_jsonb_int_range(p->'expectedVersion', 0, 2147483646, 'expectedVersion');
  PERFORM core.assert_model_spend_policy(p->'values');
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text || install::text || 'model-spend', 147));
  SELECT * INTO current_setting_row FROM core.agent_settings
   WHERE tenant_id = tenant AND installation_id = install AND settings_key = 'model-spend' FOR UPDATE;
  IF COALESCE(current_setting_row.version, 0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN
    PERFORM core.fail_closed('version_conflict', 'model spend policy revision');
  END IF;
  IF current_setting_row.version IS NOT NULL THEN
    SELECT * INTO previous FROM core.agent_settings_versions
      WHERE tenant_id = tenant AND settings_version_id = current_setting_row.settings_version_id;
    IF previous.schema_key IS DISTINCT FROM 'model.spend.v1' THEN
      PERFORM core.fail_closed('invalid_transition', 'settings schema identity');
    END IF;
  END IF;
  INSERT INTO core.agent_settings_versions(tenant_id, installation_id, settings_key, version,
    schema_key, values, content_sha256, actor_principal_id)
  VALUES(tenant, install, 'model-spend', COALESCE(current_setting_row.version, 0) + 1,
    'model.spend.v1', p->'values', sha256(convert_to(core.rfc8785_jsonb(p->'values'), 'UTF8')), actor)
  RETURNING * INTO next_version;
  INSERT INTO core.agent_settings VALUES(tenant, install, 'model-spend', next_version.settings_version_id, next_version.version)
    ON CONFLICT(tenant_id, installation_id, settings_key) DO UPDATE
      SET settings_version_id = EXCLUDED.settings_version_id, version = EXCLUDED.version;
  result := core.agent_settings_version_json(next_version);
  PERFORM core.append_event(tenant, gen_random_uuid(), 'agent.settings.changed',
    jsonb_build_object('installationId', install, 'settingsKey', 'model-spend',
      'settingsVersionId', next_version.settings_version_id, 'previousVersion', COALESCE(current_setting_row.version, 0),
      'version', next_version.version, 'contentSha256', encode(next_version.content_sha256, 'hex'), 'actorPrincipalId', actor),
    NULL, NULL, NULL, p_key, NULL, NULL);
  PERFORM core.finish_idempotency(tenant, actor, 'agent.settings.put', p_key, 200, result, 'settings', next_version.settings_version_id);
  RETURN result;
END $$;
ALTER FUNCTION core.cmd_put_agent_settings(jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_agent_settings(jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_agent_settings(jsonb, text, bytea) TO agentdb_api;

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
  USING(current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK(current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER run_model_spend_immutable BEFORE UPDATE OR DELETE ON core.run_model_spend
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Historic runs have no defensible admission snapshot, so their spend authority is zero.
INSERT INTO core.run_model_spend(tenant_id, run_id, installation_id, cap)
  SELECT tenant_id, run_id, installation_id, 0 FROM core.runs;

CREATE FUNCTION core.snapshot_run_model_spend() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE setting core.agent_settings_versions; request jsonb; requested numeric(24,12); cap numeric(24,12);
  raw text := NULLIF(current_setting('agentdb.model_spend_request', true), '');
BEGIN
  IF raw IS NOT NULL THEN
    request := raw::jsonb;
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
  SELECT v.* INTO setting FROM core.agent_settings s JOIN core.agent_settings_versions v
    ON v.tenant_id = s.tenant_id AND v.settings_version_id = s.settings_version_id
    WHERE s.tenant_id = NEW.tenant_id AND s.installation_id = NEW.installation_id
      AND s.settings_key = 'model-spend' AND v.schema_key = 'model.spend.v1' FOR SHARE OF s;
  IF setting.settings_version_id IS NULL THEN
    IF request IS NOT NULL THEN PERFORM core.fail_closed('validation_failed', 'model spend policy absent'); END IF;
    INSERT INTO core.run_model_spend(tenant_id, run_id, installation_id, cap)
      VALUES(NEW.tenant_id, NEW.run_id, NEW.installation_id, 0);
  ELSE
    IF request IS NOT NULL AND request->>'currency' IS DISTINCT FROM setting.values->>'currency' THEN
      PERFORM core.fail_closed('validation_failed', 'model spend currency mismatch');
    END IF;
    cap := (setting.values->>'maxRunCost')::numeric;
    IF requested > cap THEN PERFORM core.fail_closed('validation_failed', 'caller cap exceeds policy'); END IF;
    INSERT INTO core.run_model_spend(tenant_id, run_id, installation_id, settings_version_id,
      settings_sha256, price_version, currency, cap)
    VALUES(NEW.tenant_id, NEW.run_id, NEW.installation_id, setting.settings_version_id,
      setting.content_sha256, setting.values->>'priceVersion', setting.values->>'currency',
      COALESCE(requested, cap));
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.snapshot_run_model_spend() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.snapshot_run_model_spend() FROM PUBLIC;
CREATE TRIGGER run_model_spend_admission AFTER INSERT ON core.runs
  FOR EACH ROW EXECUTE FUNCTION core.snapshot_run_model_spend();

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
    EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))', table_name);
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
  total := (p_input * (rate->>'inputPerMillion')::numeric +
            p_output * (rate->>'outputPerMillion')::numeric) / 1000000;
  RETURN ceil(total * 1000000000000) / 1000000000000;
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

-- Claims expose the same immutable admission authority and live ledger across
-- attempts. The wrapper preserves earlier parent/resume guards and claim fields.
ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) RENAME TO claim_assemble_before_model_spend;
REVOKE ALL ON FUNCTION core.claim_assemble_before_model_spend(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.claim_assemble_resource(
  p_tenant uuid,p_work core.work_items,p_dispatch core.queue_dispatches,
  p_attempt_id uuid,p_generation integer,p_token_hex text,p_lease timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE claim jsonb; budget core.run_model_spend;
BEGIN
  claim := core.claim_assemble_before_model_spend(
    p_tenant,p_work,p_dispatch,p_attempt_id,p_generation,p_token_hex,p_lease
  );
  IF p_work.run_id IS NULL THEN RETURN claim; END IF;
  SELECT * INTO budget FROM core.run_model_spend
    WHERE tenant_id=p_tenant AND run_id=p_work.run_id FOR SHARE;
  IF budget.run_id IS NULL THEN PERFORM core.fail_closed('not_found','run model spend'); END IF;
  RETURN claim || jsonb_build_object('modelSpend',
    core.model_spend_balance(p_tenant,p_work.run_id) || jsonb_build_object(
      'installationId',budget.installation_id,
      'settingsSha256',CASE WHEN budget.settings_sha256 IS NULL THEN NULL
        ELSE encode(budget.settings_sha256,'hex') END
    ));
END $$;
ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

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
      AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp()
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
  v_evidence_artifact_id := core.lock_finalized_artifact(
    tenant,(p->>'evidenceArtifactId')::uuid,digest);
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

-- This overload extends query admission without changing the historical SQL signature.
CREATE FUNCTION core.cmd_accept_query(
  p_run_id uuid, p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid,
  p_input_sha256 text, p_input_text text, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea,
  p_case_id uuid, p_task_id uuid, p_input_attachments jsonb, p_model_spend jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  IF p_model_spend IS NOT NULL THEN
    PERFORM set_config('agentdb.model_spend_request', p_model_spend::text, true);
  END IF;
  result := core.cmd_accept_query(p_run_id, p_work_item_id, p_dispatch_id, p_grant_id,
    p_input_sha256, p_input_text, p_installation_id, p_idempotency_key,
    p_request_hash, p_case_id, p_task_id, p_input_attachments);
  PERFORM set_config('agentdb.model_spend_request', '', true);
  RETURN result;
END $$;
ALTER FUNCTION core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;

UPDATE core.component_versions SET version='000190__model_spend',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions
  SET version='12201d114be6e876c6db50e54de71aafe42aa3e7ab540b6a731fde71a49bdf4e',
      recorded_at=clock_timestamp() WHERE component='openapi';
UPDATE core.component_versions SET version='1/0.1.9',
  recorded_at=clock_timestamp() WHERE component='sdk';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('productVersion','0.1.0','apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37','sdkSurface','1/0.1.9',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
