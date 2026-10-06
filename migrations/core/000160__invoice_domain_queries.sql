CREATE FUNCTION core.get_worker_invoice_document(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; r core.runs; s name; i uuid;
BEGIN
 v:=core.invoice_domain_attempt(p);
 SELECT * INTO r FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
 SELECT schema_name INTO s FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 IF s IS NULL THEN PERFORM core.fail_closed('capability_not_installed','invoice module'); END IF;
 EXECUTE format('SELECT invoice_id FROM %I.invoice_documents WHERE tenant_id=$1 AND installation_id=$2 AND content_sha256=$3',s) INTO i USING v.tenant_id,r.installation_id,v.content_sha256;
 RETURN jsonb_build_object('invoice',CASE WHEN i IS NULL THEN NULL ELSE core.invoice_document_json(s,v.tenant_id,i) END);
END; $$;
CREATE FUNCTION core.get_invoice_document(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s name; i uuid; installation uuid; v_tenant uuid:=core.current_tenant_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 SELECT schema_name INTO s FROM core.tenant_domain_schemas WHERE tenant_id=v_tenant;
 IF s IS NULL THEN PERFORM core.fail_closed('not_found','invoice'); END IF;
 IF p ? 'invoiceId' THEN
   EXECUTE format('SELECT invoice_id,installation_id FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=$2',s) INTO i,installation USING v_tenant,(p->>'invoiceId')::uuid;
 ELSE
   installation:=(p->>'installationId')::uuid;
   EXECUTE format('SELECT invoice_id FROM %I.invoice_documents WHERE tenant_id=$1 AND installation_id=$2 AND content_sha256=$3',s) INTO i USING v_tenant,installation,core.require_sha256(p->>'contentSha256');
 END IF;
 IF i IS NULL OR NOT core.specialization_visible(v_tenant,installation) THEN PERFORM core.fail_closed('not_found','invoice'); END IF;
 RETURN core.invoice_document_json(s,v_tenant,i);
END; $$;
CREATE FUNCTION core.get_invoice_document_history(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb; s name; result jsonb; has_more boolean; next_revision integer; after_revision integer; page_limit integer;
BEGIN
 PERFORM core.domain_assert_request(p,ARRAY['invoiceId'],ARRAY['invoiceId','afterRevision','limit']);
 IF p ? 'afterRevision' THEN
   IF jsonb_typeof(p->'afterRevision')<>'number' OR (p->>'afterRevision')!~'^(0|[1-9][0-9]{0,9})$' THEN
     PERFORM core.fail_closed('validation_failed','history after revision');
   END IF;
   IF (p->>'afterRevision')::numeric>2147483647 THEN PERFORM core.fail_closed('validation_failed','history after revision bound'); END IF;
 END IF;
 IF p ? 'limit' THEN
   IF jsonb_typeof(p->'limit')<>'number' OR (p->>'limit')!~'^[1-9][0-9]{0,2}$' THEN
     PERFORM core.fail_closed('validation_failed','history page limit');
   END IF;
   IF (p->>'limit')::numeric>100 THEN PERFORM core.fail_closed('validation_failed','history page bound'); END IF;
 END IF;
 after_revision:=coalesce((p->>'afterRevision')::integer,0);
 page_limit:=coalesce((p->>'limit')::integer,100);
 v:=core.get_invoice_document(p);
 SELECT schema_name INTO s FROM core.tenant_domain_schemas WHERE tenant_id=core.current_tenant_id();
 EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''revision'',revision,''specializationVersionId'',specialization_version_id,''resultArtifactId'',result_artifact_id,''resultSha256'',encode(result_sha256,''hex''),''fields'',fields,''attemptId'',attempt_id,''createdAt'',created_at) ORDER BY revision) FILTER (WHERE ordinal<=$4),''[]''::jsonb),count(*)>$4,max(revision) FILTER (WHERE ordinal<=$4) FROM (SELECT *,row_number() OVER(ORDER BY revision) AS ordinal FROM (SELECT * FROM %I.invoice_observations WHERE tenant_id=$1 AND invoice_id=$2 AND revision>$3 ORDER BY revision LIMIT $4+1) candidates) h',s)
 INTO result,has_more,next_revision USING core.current_tenant_id(),(v->>'invoiceId')::uuid,after_revision,page_limit;
 RETURN jsonb_build_object('invoiceId',v->>'invoiceId','observations',result,'hasMore',has_more,'nextAfterRevision',CASE WHEN has_more THEN next_revision ELSE NULL END);
END; $$;
ALTER FUNCTION core.get_worker_invoice_document(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_invoice_document(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_invoice_document_history(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_worker_invoice_document(jsonb),core.get_invoice_document(jsonb),core.get_invoice_document_history(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_worker_invoice_document(jsonb),core.get_invoice_document(jsonb),core.get_invoice_document_history(jsonb) TO agentdb_api;
CREATE FUNCTION core.get_agent_specialization_catalog(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb; result jsonb; module_contract jsonb;
BEGIN
 v:=core.get_agent_specialization(p);
 SELECT contract INTO module_contract FROM core.domain_module_versions WHERE module_key=v->>'moduleKey';
 SELECT jsonb_agg(jsonb_build_object('schemaName',schema_name,'tableName',table_name,'purpose',purpose,'mutability',mutability,'columns',columns) ORDER BY table_name)
 INTO result FROM core.domain_schema_catalog WHERE tenant_id=core.current_tenant_id() AND module_key=v->>'moduleKey';
 RETURN jsonb_build_object('specialization',v,'moduleContract',module_contract,'tables',result);
END; $$;
ALTER FUNCTION core.get_agent_specialization_catalog(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_specialization_catalog(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_specialization_catalog(jsonb) TO agentdb_api;
