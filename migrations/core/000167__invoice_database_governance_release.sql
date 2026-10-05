CREATE FUNCTION core.get_governance_material(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.executions; a core.artifacts; material jsonb:='{}'; selector text;
BEGIN
  e:=core.governance_active_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
  FOREACH selector IN ARRAY ARRAY['input','evidence'] LOOP
    SELECT * INTO a FROM core.artifacts WHERE tenant_id=e.tenant_id
      AND artifact_id=(p->>(selector||'ArtifactId'))::uuid;
    IF a.artifact_id IS NULL OR a.media_type<>'application/json' OR a.byte_length>65536
      OR a.sha256 IS DISTINCT FROM core.require_sha256(p->>(selector||'Sha256'))
      OR NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=e.tenant_id
        AND object_id=e.run_id AND artifact_id=a.artifact_id
        AND rel IN ('input','input_attachment','evidence')) THEN
      PERFORM core.fail_closed('validation_failed','governance evidence commitment');
    END IF;
    PERFORM core.lock_finalized_artifact(e.tenant_id,a.artifact_id,a.sha256);
    material:=material||jsonb_build_object(CASE WHEN selector='input' THEN 'manifest' ELSE 'evidence' END,
      core.artifact_commitment(e.tenant_id,a.artifact_id)||jsonb_build_object('handle',a.storage_uri));
  END LOOP;
  RETURN material;
END; $$;
ALTER FUNCTION core.get_governance_material(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_governance_material(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_governance_material(jsonb) TO agentdb_api;

UPDATE core.component_versions
  SET version='000167__invoice_database_governance_release',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='21c09562b73bcf7d71a7d86b76b1bdf6fb96b2093b3b680233054f2e5e2c1f84',
    recorded_at=clock_timestamp() WHERE component='openapi';
