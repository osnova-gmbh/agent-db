CREATE FUNCTION {{tenantSchema}}.invoice_lookup(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; id uuid; s name;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,p);
 SELECT invoice_id INTO id FROM {{tenantSchema}}.invoice_document_keys WHERE tenant_id=v.tenant_id AND content_sha256=v.content_sha256;
 SELECT schema_name INTO s FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 RETURN jsonb_build_object('invoice',CASE WHEN id IS NULL THEN NULL ELSE {{tenantSchema}}.invoice_json_private(s,v.tenant_id,id) END);
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_get(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid:=(p->>'objectId')::uuid; s name; result jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.read',ARRAY['tenant_client','fenced_worker']);
 SELECT schema_name INTO s FROM core.tenant_domain_schemas WHERE tenant_id=(ctx->>'tenantId')::uuid;
 result:={{tenantSchema}}.invoice_json_private(s,(ctx->>'tenantId')::uuid,id);
 IF result IS NULL THEN PERFORM core.fail_closed('not_found','invoice'); END IF;
 RETURN result;
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_list(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; page_limit int:=COALESCE((p->>'limit')::int,50); cursor_id uuid:=(p->>'after')::uuid;
 descending boolean:=COALESCE(p#>>'{sort,direction}','asc')='desc'; next_id text; count_rows int;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.read',ARRAY['tenant_client','fenced_worker']);
 IF p ? 'sort' AND p#>>'{sort,field}' IS DISTINCT FROM 'invoiceId' THEN PERFORM core.fail_closed('validation_failed','invoice sort'); END IF;
 WITH candidates AS (
  SELECT invoice_id,jsonb_build_object('invoiceId',invoice_id,'status',status,'version',version,'supplier',supplier,
   'invoiceNumber',invoice_number,'invoiceDate',invoice_date::text,'grossAmount',gross_amount::text,'currency',currency,'contentSha256',encode(content_sha256,'hex')) AS item,
   row_number() OVER(ORDER BY CASE WHEN NOT descending THEN invoice_id END ASC,CASE WHEN descending THEN invoice_id END DESC) AS ordinal
  FROM {{tenantSchema}}.invoice_documents WHERE tenant_id=(ctx->>'tenantId')::uuid
   AND (cursor_id IS NULL OR NOT descending AND invoice_id>cursor_id OR descending AND invoice_id<cursor_id)
   AND (NOT COALESCE(p#>'{filters}','{}'::jsonb) ? 'status' OR status=p#>>'{filters,status,eq}')
   AND (NOT COALESCE(p#>'{filters}','{}'::jsonb) ? 'currency' OR currency=p#>>'{filters,currency,eq}')
   AND (NOT COALESCE(p#>'{filters}','{}'::jsonb) ? 'supplier' OR supplier=p#>>'{filters,supplier,eq}')
   AND (NOT COALESCE(p#>'{filters}','{}'::jsonb) ? 'contentSha256' OR encode(content_sha256,'hex')=p#>>'{filters,contentSha256,eq}')
  ORDER BY CASE WHEN NOT descending THEN invoice_id END ASC,CASE WHEN descending THEN invoice_id END DESC LIMIT page_limit+1
 ) SELECT COALESCE(jsonb_agg(item ORDER BY ordinal) FILTER(WHERE ordinal<=page_limit),'[]'),count(*),
  max(invoice_id::text) FILTER(WHERE ordinal=page_limit) INTO result,count_rows,next_id FROM candidates;
 RETURN jsonb_build_object('items',result,'hasMore',count_rows>page_limit,'nextAfter',CASE WHEN count_rows>page_limit THEN next_id ELSE NULL END);
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_history(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE doc jsonb; result jsonb; n int; page_limit int:=COALESCE((p->>'limit')::int,100); next_revision int;
BEGIN
 doc:={{tenantSchema}}.invoice_get(ctx,jsonb_build_object('objectId',p->>'objectId'));
 WITH candidates AS (
  SELECT *,row_number() OVER(ORDER BY revision) AS ordinal FROM {{tenantSchema}}.invoice_observations
  WHERE tenant_id=(ctx->>'tenantId')::uuid AND invoice_id=(doc->>'invoiceId')::uuid AND revision>COALESCE((p->>'afterRevision')::int,0)
  ORDER BY revision LIMIT page_limit+1
 ) SELECT COALESCE(jsonb_agg(jsonb_build_object('revision',revision,'specializationVersionId',specialization_version_id,
  'resultArtifactId',result_artifact_id,'resultSha256',encode(result_sha256,'hex'),'fields',fields::text,'attemptId',attempt_id,'createdAt',created_at)
  ORDER BY revision) FILTER(WHERE ordinal<=page_limit),'[]'),count(*),max(revision) FILTER(WHERE ordinal<=page_limit)
 INTO result,n,next_revision FROM candidates;
 RETURN jsonb_build_object('invoiceId',doc->>'invoiceId','observations',result,'hasMore',n>page_limit,'nextAfterRevision',CASE WHEN n>page_limit THEN next_revision ELSE NULL END);
END; $$;
