CREATE TABLE core.module_dispatch_contexts(backend_pid integer NOT NULL,xact_id xid8 NOT NULL,context_id uuid NOT NULL,
 context jsonb NOT NULL,attempt_token text,coverage_approved boolean NOT NULL DEFAULT false,PRIMARY KEY(backend_pid,xact_id,context_id));
ALTER TABLE core.module_dispatch_contexts OWNER TO agentdb_owner;
REVOKE ALL ON core.module_dispatch_contexts FROM PUBLIC,agentdb_api,agentdb_coordinator;
ALTER TABLE core.request_contexts ADD COLUMN attempt_token text;
CREATE FUNCTION core.bind_module_attempt_token(p_attempt uuid,p_token text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
 UPDATE core.request_contexts SET attempt_token=p_token WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND scope='worker' AND attempt_id=p_attempt AND principal_id=core.current_principal_id();
 IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','worker request context'); END IF;
END $$;
ALTER FUNCTION core.bind_module_attempt_token(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_module_attempt_token(uuid,text) FROM PUBLIC,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.bind_module_attempt_token(uuid,text) TO agentdb_api;
CREATE FUNCTION core.assert_module_schema(s jsonb,d integer DEFAULT 0) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; c jsonb; typ text; lo numeric; hi numeric;
BEGIN
 IF jsonb_typeof(s->'type')='array' THEN
  IF jsonb_array_length(s->'type')<>2 OR NOT s->'type' ? 'null' OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(s->'type') x)<>2 THEN PERFORM core.fail_closed('validation_failed','nullable schema type'); END IF;
  SELECT x INTO typ FROM jsonb_array_elements_text(s->'type') x WHERE x<>'null';
 ELSE typ:=s->>'type'; END IF;
 IF s IS NULL OR jsonb_typeof(s)<>'object' OR d>12 OR typ IS NULL OR typ NOT IN('object','array','string','integer','number','boolean','null') OR EXISTS(
 SELECT 1 FROM jsonb_object_keys(s) x WHERE x NOT IN('type','properties','required','additionalProperties','items','enum','minLength','maxLength','minimum','maximum','minItems','maxItems','description')) THEN PERFORM core.fail_closed('validation_failed','unsupported module schema'); END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(s) x WHERE x NOT IN('type','enum','description') AND NOT(typ='object' AND x IN('properties','required','additionalProperties') OR typ='array' AND x IN('items','minItems','maxItems') OR typ='string' AND x IN('minLength','maxLength') OR typ IN('integer','number') AND x IN('minimum','maximum'))) THEN PERFORM core.fail_closed('validation_failed','misplaced schema assertion'); END IF;
 IF s ? 'description' AND (jsonb_typeof(s->'description') IS DISTINCT FROM 'string' OR length(s->>'description')>2048) THEN PERFORM core.fail_closed('validation_failed','schema description'); END IF;
 IF s ? 'enum' THEN
  IF jsonb_typeof(s->'enum') IS DISTINCT FROM 'array' THEN PERFORM core.fail_closed('validation_failed','schema enum'); END IF;
  IF jsonb_array_length(s->'enum') NOT BETWEEN 1 AND 128 OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(s->'enum') x)<>jsonb_array_length(s->'enum') OR EXISTS(SELECT 1 FROM jsonb_array_elements(s->'enum') x WHERE jsonb_typeof(x) NOT IN('string','number','boolean','null') OR jsonb_typeof(x)='number' AND abs((x#>>'{}')::numeric)>1.7976931348623157e308 OR jsonb_typeof(x)='string' AND char_length(x#>>'{}')>65536) THEN PERFORM core.fail_closed('validation_failed','schema enum'); END IF;
 END IF;
 FOR k IN SELECT unnest(ARRAY['minLength','maxLength','minItems','maxItems','minimum','maximum']) LOOP
  IF s ? k AND (jsonb_typeof(s->k)<>'number' OR abs((s->>k)::numeric)>1.7976931348623157e308 OR k NOT IN('minimum','maximum') AND ((s->>k)::numeric NOT BETWEEN 0 AND 9007199254740991 OR trunc((s->>k)::numeric)<>(s->>k)::numeric)) THEN PERFORM core.fail_closed('validation_failed','schema bounds'); END IF;
 END LOOP;
 IF s ? 'minLength' AND (s->>'minLength')::numeric>(s->>'maxLength')::numeric OR s ? 'minItems' AND (s->>'minItems')::numeric>(s->>'maxItems')::numeric OR s ? 'minimum' AND s ? 'maximum' AND (s->>'minimum')::numeric>(s->>'maximum')::numeric THEN PERFORM core.fail_closed('validation_failed','contradictory schema bounds'); END IF;
 IF typ='object' THEN
  IF s->'additionalProperties' IS DISTINCT FROM 'false'::jsonb OR jsonb_typeof(s->'properties') IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(s->'properties'))>128 THEN PERFORM core.fail_closed('validation_failed','closed module schema'); END IF;
  FOR k,c IN SELECT key,value FROM jsonb_each(s->'properties') LOOP
   IF k !~ '^[a-zA-Z][a-zA-Z0-9_]{0,95}$' OR k IN('__proto__','constructor','prototype') THEN PERFORM core.fail_closed('validation_failed','module schema field'); END IF;
   PERFORM core.assert_module_schema(c,d+1);
  END LOOP;
  IF s ? 'required' THEN
   IF jsonb_typeof(s->'required') IS DISTINCT FROM 'array' THEN PERFORM core.fail_closed('validation_failed','schema required'); END IF;
   IF (SELECT count(DISTINCT x) FROM jsonb_array_elements(s->'required') x)<>jsonb_array_length(s->'required') OR EXISTS(SELECT 1 FROM jsonb_array_elements(s->'required') x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR NOT s->'properties' ? (x#>>'{}')) THEN PERFORM core.fail_closed('validation_failed','schema required'); END IF;
  END IF;
 ELSIF typ='array' THEN
  IF s->>'maxItems' IS NULL OR (s->>'maxItems')::numeric NOT BETWEEN 0 AND 1000 THEN PERFORM core.fail_closed('validation_failed','bounded schema array'); END IF;
  PERFORM core.assert_module_schema(s->'items',d+1);
 ELSIF typ='string' AND (s->>'maxLength' IS NULL OR (s->>'maxLength')::numeric NOT BETWEEN 0 AND 65536) THEN PERFORM core.fail_closed('validation_failed','bounded schema string'); END IF;
END $$;
CREATE FUNCTION core.assert_module_value(s jsonb,v jsonb,d integer DEFAULT 0) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; c jsonb; t text:=jsonb_typeof(v); n numeric;
BEGIN
 IF v IS NULL OR d>12 OR octet_length(v::text)>262144 OR NOT(t=s->>'type' OR jsonb_typeof(s->'type')='array' AND s->'type' ? t OR (s->>'type'='integer' OR s->'type' ? 'integer') AND t='number' AND trunc((v#>>'{}')::numeric)=(v#>>'{}')::numeric) THEN PERFORM core.fail_closed('validation_failed','module value type'); END IF;
 IF s ? 'enum' AND NOT s->'enum' @> jsonb_build_array(v) THEN PERFORM core.fail_closed('validation_failed','module enum'); END IF;
 IF t='object' THEN
  IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(COALESCE(s->'required','[]'::jsonb)) x WHERE NOT v ? x) THEN PERFORM core.fail_closed('validation_failed','module required field'); END IF;
  FOR k,c IN SELECT key,value FROM jsonb_each(v) LOOP
   IF NOT s->'properties' ? k THEN PERFORM core.fail_closed('validation_failed','module unknown field'); END IF;
   PERFORM core.assert_module_value(s->'properties'->k,c,d+1);
  END LOOP;
 ELSIF t='array' THEN
  IF jsonb_array_length(v)>COALESCE((s->>'maxItems')::integer,0) OR jsonb_array_length(v)<COALESCE((s->>'minItems')::integer,0) THEN PERFORM core.fail_closed('validation_failed','module array bounds'); END IF;
  FOR c IN SELECT value FROM jsonb_array_elements(v) LOOP PERFORM core.assert_module_value(s->'items',c,d+1); END LOOP;
 ELSIF t='string' THEN
  IF char_length(v#>>'{}')>COALESCE((s->>'maxLength')::integer,0) OR char_length(v#>>'{}')<COALESCE((s->>'minLength')::integer,0) THEN PERFORM core.fail_closed('validation_failed','module string bounds'); END IF;
 ELSIF t='number' THEN
  n:=(v#>>'{}')::numeric;
  IF abs(n)>1.7976931348623157e308 OR (s->>'type'='integer' OR s->'type' ? 'integer') AND abs(n)>9007199254740991 OR s ? 'minimum' AND n<(s->>'minimum')::numeric OR s ? 'maximum' AND n>(s->>'maximum')::numeric THEN PERFORM core.fail_closed('validation_failed','module numeric bounds'); END IF;
 END IF;
END $$;
CREATE FUNCTION core.module_has_capability(p_tenant uuid,p_principal uuid,p_capability text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=p_tenant AND principal_id=p_principal AND capability=p_capability AND revoked_at IS NULL);
$$;
CREATE FUNCTION core.require_module_context(ctx jsonb,p_module text,p_capability text,p_callers text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c core.module_dispatch_contexts; a core.work_attempts; principal uuid;
BEGIN
 SELECT * INTO c FROM core.module_dispatch_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND context_id=(ctx->>'contextId')::uuid;
 IF c.context IS DISTINCT FROM ctx OR ctx->>'moduleKey' IS DISTINCT FROM p_module OR NOT(ctx->>'callerKind'=ANY(p_callers)) OR NOT c.coverage_approved OR ctx->>'principalId' IS DISTINCT FROM core.current_principal_id()::text THEN PERFORM core.fail_closed('permission_denied','module context'); END IF;
 PERFORM core.require_active_tenant((ctx->>'tenantId')::uuid);
 principal:=(ctx->>'principalId')::uuid;
 IF ctx->>'callerKind'='fenced_worker' THEN
  a:=core.require_current_attempt((ctx->>'attemptId')::uuid,(ctx->>'generation')::integer);
  PERFORM core.queue_delivery_target(a.attempt_id,core.current_principal_id(),c.attempt_token);
  SELECT agent_principal_id INTO principal FROM core.agent_installations WHERE tenant_id=a.tenant_id AND installation_id=(ctx->>'installationId')::uuid AND status='active';
 ELSE
  PERFORM core.require_scope('tenant');
  IF (ctx->>'tenantId')::uuid IS DISTINCT FROM core.current_tenant_id() THEN PERFORM core.fail_closed('tenant_scope_violation','module context'); END IF;
  IF ctx->>'hookAuthority'='true' THEN
   SELECT agent_principal_id INTO principal FROM core.agent_installations WHERE tenant_id=(ctx->>'tenantId')::uuid AND installation_id=(ctx->>'installationId')::uuid AND status='active';
  END IF;
 END IF;
 IF principal IS NULL OR NOT core.module_has_capability((ctx->>'tenantId')::uuid,principal,p_capability) THEN PERFORM core.fail_closed('permission_denied','module capability'); END IF;
END $$;
CREATE FUNCTION core.module_object_create(ctx jsonb,p_type text,p_version integer,p_natural text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid; c core.module_exports;
BEGIN
 SELECT * INTO c FROM core.module_exports WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion' AND export_key=ctx->>'exportKey' AND kind='command';
 IF c.export_key IS NULL OR p_natural IS NULL OR length(p_natural) NOT BETWEEN 1 AND 512 OR NOT EXISTS(SELECT 1 FROM core.module_resources WHERE module_key=c.module_key AND version=c.version AND registration->>'objectType'=p_type AND (registration->>'objectTypeVersion')::integer=p_version) THEN PERFORM core.fail_closed('validation_failed','module object'); END IF;
 PERFORM core.require_module_context(ctx,c.module_key,c.registration->>'capability',ARRAY(SELECT jsonb_array_elements_text(c.registration->'callerKinds')));
 PERFORM pg_advisory_xact_lock(hashtextextended(ctx->>'tenantId'||p_type||p_natural,169));
 SELECT object_id INTO id FROM core.module_object_keys WHERE tenant_id=(ctx->>'tenantId')::uuid AND object_type=p_type AND natural_key=p_natural;
 IF id IS NOT NULL THEN RETURN id; END IF;
 id:=gen_random_uuid();
 INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES((ctx->>'tenantId')::uuid,id,p_type,p_version);
 INSERT INTO core.module_object_keys VALUES((ctx->>'tenantId')::uuid,p_type,p_version,p_natural,id);
 RETURN id;
END $$;
-- Proof functions receive their own protected export identity. A validator or material
-- query cannot borrow the enclosing command identity to create objects or events.
CREATE FUNCTION core.module_invoke_internal(ctx jsonb,p_export text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE parent core.module_dispatch_contexts; e core.module_exports; child jsonb; schema_name name; result jsonb;
BEGIN
 SELECT * INTO parent FROM core.module_dispatch_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND context_id=(ctx->>'contextId')::uuid;
 IF parent.context IS DISTINCT FROM ctx THEN PERFORM core.fail_closed('permission_denied','internal module context'); END IF;
 SELECT * INTO e FROM core.module_exports WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion' AND export_key=p_export AND (kind IN('validator','evaluator','evidence') OR kind='query' AND registration->>'internal'='true');
 IF e.export_key IS NULL OR NOT e.registration->'callerKinds' ? (ctx->>'callerKind') THEN PERFORM core.fail_closed('permission_denied','internal module export'); END IF;
 child:=ctx||jsonb_build_object('contextId',gen_random_uuid(),'exportKey',e.export_key,'exportVersion',e.export_version,'contractId',e.contract_id);
 SELECT s.schema_name INTO schema_name FROM core.tenant_domain_schemas s WHERE tenant_id=(ctx->>'tenantId')::uuid;
 INSERT INTO core.module_dispatch_contexts VALUES(pg_backend_pid(),pg_current_xact_id(),(child->>'contextId')::uuid,child,parent.attempt_token,true);
 PERFORM core.assert_module_value(e.registration->'inputSchema',p_input);
 EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING child,p_input;
 PERFORM core.assert_module_value(e.registration->'outputSchema',result);
 DELETE FROM core.module_dispatch_contexts WHERE context_id=(child->>'contextId')::uuid;
 RETURN result;
END $$;
DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('assert_module_schema','assert_module_value','module_has_capability','require_module_context','module_object_create','module_invoke_internal') LOOP
 EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator',f); END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION core.require_module_context(jsonb,text,text,text[]),core.module_object_create(jsonb,text,integer,text) TO agentdb_api;
