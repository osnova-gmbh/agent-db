-- One authorized, set-based read; unavailable IDs do not distinguish absence from denial.
CREATE FUNCTION core.get_processing_batch(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id(); actor uuid:=core.current_principal_id(); result jsonb;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(tenant);
 IF p->>'tenantId' IS DISTINCT FROM tenant::text THEN
  PERFORM core.fail_closed('not_found','tenant');
 END IF;
 IF jsonb_typeof(p->'processingIds') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p->'processingIds') NOT BETWEEN 1 AND 50 THEN
  PERFORM core.fail_closed('validation_failed','processing batch');
 END IF;
 IF (SELECT count(DISTINCT value) FROM jsonb_array_elements_text(p->'processingIds'))
    <>jsonb_array_length(p->'processingIds') THEN
  PERFORM core.fail_closed('validation_failed','processing batch duplicate');
 END IF;
 WITH requested AS (
  SELECT value::uuid AS processing_id,ordinality FROM jsonb_array_elements_text(p->'processingIds') WITH ORDINALITY
 )
 SELECT jsonb_agg(jsonb_build_object('processingId',q.processing_id,
  'status',CASE WHEN pi.processing_id IS NULL THEN 'unavailable' ELSE 'available' END,
  'processing',CASE WHEN pi.processing_id IS NULL THEN NULL ELSE core.processing_item_json(pi) END,
  'run',CASE WHEN pi.processing_id IS NULL THEN NULL ELSE jsonb_build_object(
   'runId',r.run_id,'installationId',r.installation_id,'versionId',r.version_id) END) ORDER BY q.ordinality)
 INTO result FROM requested q LEFT JOIN core.processing_items pi
 ON pi.processing_id=q.processing_id AND pi.tenant_id=tenant
 AND EXISTS(SELECT 1 FROM core.run_access_grants g
   WHERE g.tenant_id=tenant AND g.run_id=pi.run_id AND g.principal_id=actor
    AND g.revoked_at IS NULL AND 'run.read'=ANY(g.permissions))
 LEFT JOIN core.runs r ON r.tenant_id=pi.tenant_id AND r.run_id=pi.run_id;
 RETURN jsonb_build_object('contractVersion',1,'items',result,'generatedAt',clock_timestamp());
END $$;
ALTER FUNCTION core.get_processing_batch(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_processing_batch(jsonb) FROM PUBLIC,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
GRANT EXECUTE ON FUNCTION core.get_processing_batch(jsonb) TO agentdb_api;

-- Keep the established schema compatibility surface; record this API cohort's
-- exact generated contract so packaged runtime readiness accepts the release.
UPDATE core.component_versions
 SET version='77d273826d810d523f8d1a19db4929ecf94d052178e4d0e2b1694c7356e0c72f',
     recorded_at=clock_timestamp()
 WHERE component='openapi';
