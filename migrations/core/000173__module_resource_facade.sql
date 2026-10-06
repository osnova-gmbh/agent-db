CREATE FUNCTION core.module_catalog() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(core.current_tenant_id());
 RETURN jsonb_build_object('formatVersion',1,'resources',COALESCE((SELECT jsonb_agg(r.registration||jsonb_build_object('moduleKey',r.module_key,'moduleVersion',r.version,'artifactSha256',t.artifact_sha256,'exports',(SELECT jsonb_agg(x.registration-'functionName') FROM core.module_exports x WHERE x.module_key=r.module_key AND x.version=r.version AND x.registration->'callerKinds' ? 'tenant_client' AND core.module_has_capability(t.tenant_id,core.current_principal_id(),x.registration->>'capability')))) FROM core.tenant_modules t JOIN core.module_resources r ON r.module_key=t.module_key AND r.version=t.version WHERE t.tenant_id=core.current_tenant_id() AND t.status='installed' AND EXISTS(SELECT 1 FROM core.module_exports e WHERE e.module_key=r.module_key AND e.version=r.version AND e.export_key=r.registration->>'get' AND core.module_has_capability(t.tenant_id,core.current_principal_id(),e.registration->>'capability'))),'[]'));
END $$;
CREATE FUNCTION core.module_resource_dispatch(p jsonb,p_key text,p_hash bytea,p_material_only boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r core.module_resources; t core.tenant_modules; operation text:=p->>'operation'; export_key text; input jsonb:=COALESCE(p->'input','{}'); f text; filter jsonb; result jsonb; selected jsonb; fields text[];
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT r1.* INTO r FROM core.module_resources r1 JOIN core.tenant_modules t1 ON t1.module_key=r1.module_key AND t1.version=r1.version WHERE t1.tenant_id=core.current_tenant_id() AND t1.status='installed' AND r1.resource_key=p->>'resourceKey';
 IF r.resource_key IS NULL THEN PERFORM core.fail_closed('not_found','resource'); END IF;
 SELECT * INTO t FROM core.tenant_modules WHERE tenant_id=core.current_tenant_id() AND module_key=r.module_key;
 export_key:=CASE operation WHEN 'list' THEN r.registration->>'list' WHEN 'get' THEN r.registration->>'get' WHEN 'create' THEN r.registration->>'create' WHEN 'action' THEN r.registration->'actions'->>(p->>'actionKey') END;
 IF export_key IS NULL THEN PERFORM core.fail_closed('not_found','resource operation'); END IF;
 IF operation IN('get','action') THEN
  IF NOT EXISTS(SELECT 1 FROM core.objects o WHERE o.tenant_id=t.tenant_id AND o.object_id=(p->>'objectId')::uuid AND o.type_key=r.registration->>'objectType' AND o.type_version=(r.registration->>'objectTypeVersion')::integer) THEN PERFORM core.fail_closed('not_found','resource object'); END IF;
  IF input ? 'objectId' THEN PERFORM core.fail_closed('validation_failed','resource identity'); END IF;
  input:=input||jsonb_build_object('objectId',p->>'objectId');
 ELSIF operation='list' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(input) k WHERE k NOT IN('limit','after','select','filters','sort')) THEN PERFORM core.fail_closed('validation_failed','resource list fields'); END IF;
  IF NOT input ? 'limit' THEN input:=input||jsonb_build_object('limit',LEAST(50,(r.registration->>'maxPageSize')::integer)); END IF;
  IF jsonb_typeof(input->'limit') IS DISTINCT FROM 'number' OR (input->>'limit')::numeric NOT BETWEEN 1 AND (r.registration->>'maxPageSize')::integer OR (input->>'limit')::numeric <> trunc((input->>'limit')::numeric) OR input ? 'after' AND (jsonb_typeof(input->'after')<>'string' OR length(input->>'after')>256) THEN PERFORM core.fail_closed('validation_failed','resource page bounds'); END IF;
  IF input ? 'select' THEN
   IF jsonb_typeof(input->'select')<>'array' OR jsonb_array_length(input->'select') NOT BETWEEN 1 AND 128 THEN PERFORM core.fail_closed('validation_failed','resource select'); END IF;
   fields:=ARRAY(SELECT jsonb_array_elements_text(input->'select'));
   IF EXISTS(SELECT 1 FROM unnest(fields) x WHERE NOT r.registration->'fields' ? x) THEN PERFORM core.fail_closed('validation_failed','resource select field'); END IF;
   input:=input-'select';
  END IF;
  IF input ? 'filters' THEN
   IF jsonb_typeof(input->'filters')<>'object' OR (SELECT count(*) FROM jsonb_object_keys(input->'filters'))>32 THEN PERFORM core.fail_closed('validation_failed','resource filters'); END IF;
   FOR f,filter IN SELECT key,value FROM jsonb_each(input->'filters') LOOP
    IF NOT r.registration->'filters' ? f OR jsonb_typeof(filter)<>'object' OR NOT filter ? 'eq' OR (SELECT count(*) FROM jsonb_object_keys(filter))<>1 THEN PERFORM core.fail_closed('validation_failed','resource filter'); END IF;
    PERFORM core.assert_module_value(r.registration->'fields'->f,filter->'eq');
   END LOOP;
  END IF;
  IF input ? 'sort' AND (jsonb_typeof(input->'sort')<>'object' OR NOT r.registration->'sorts' ? (input#>>'{sort,field}') OR input#>>'{sort,direction}' NOT IN('asc','desc') OR EXISTS(SELECT 1 FROM jsonb_object_keys(input->'sort') x WHERE x NOT IN('field','direction'))) THEN PERFORM core.fail_closed('validation_failed','resource sort'); END IF;
 END IF;
 result:=core.module_dispatch(jsonb_build_object('moduleKey',r.module_key,'moduleVersion',r.version,'artifactSha256',t.artifact_sha256,'exportKey',export_key,'kind',CASE WHEN operation IN('list','get') THEN 'query' ELSE 'command' END,'input',input)||CASE WHEN p ? 'materials' THEN jsonb_build_object('materials',p->'materials') ELSE '{}' END||CASE WHEN p ? 'evidenceLoadFailed' THEN jsonb_build_object('evidenceLoadFailed',p->'evidenceLoadFailed') ELSE '{}' END,p_key,p_hash,p_material_only);
 IF operation='list' AND fields IS NOT NULL THEN
  SELECT jsonb_agg((SELECT jsonb_object_agg(key,value) FROM jsonb_each(item) WHERE key=ANY(fields))) INTO selected FROM jsonb_array_elements(result->'items') item;
  result:=jsonb_set(result,'{items}',COALESCE(selected,'[]'));
 END IF;
 RETURN result;
END $$;
ALTER FUNCTION core.module_catalog() OWNER TO agentdb_owner;
ALTER FUNCTION core.module_resource_dispatch(jsonb,text,bytea,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_catalog(),core.module_resource_dispatch(jsonb,text,bytea,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_catalog(),core.module_resource_dispatch(jsonb,text,bytea,boolean) TO agentdb_api;
