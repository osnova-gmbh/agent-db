-- API may inspect only the immutable provider receipts authorized for this work.
CREATE FUNCTION core.get_invoice_booking_material(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; a core.actions; i core.artifacts; e core.artifacts;
BEGIN
 v:=core.invoice_domain_attempt(p);
 SELECT a1.* INTO a FROM core.actions a1 JOIN core.action_work_bindings b USING(tenant_id,action_id)
 WHERE a1.tenant_id=v.tenant_id AND a1.action_id=(p->>'actionId')::uuid AND b.work_item_id=v.work_item_id
   AND a1.provider='lexware' AND a1.operation='voucher_assignment' AND a1.lifecycle='succeeded' AND a1.input_artifact_id IS NOT NULL;
 IF a.action_id IS NULL THEN PERFORM core.fail_closed('invalid_transition','canonical successful assignment required'); END IF;
 SELECT ar.* INTO e FROM core.action_evidence_artifacts ae JOIN core.action_attempts at1 USING(tenant_id,attempt_id)
 JOIN core.artifacts ar USING(tenant_id,artifact_id)
 WHERE ae.tenant_id=v.tenant_id AND ae.action_id=a.action_id AND ae.artifact_id=(p->>'evidenceArtifactId')::uuid
   AND at1.action_id=a.action_id AND at1.lifecycle='succeeded' AND at1.outcome='applied' AND ar.media_type='application/json';
 IF e.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found','applied provider evidence'); END IF;
 SELECT * INTO i FROM core.artifacts WHERE tenant_id=v.tenant_id AND artifact_id=a.input_artifact_id;
 PERFORM core.lock_finalized_artifact(v.tenant_id,i.artifact_id,i.sha256);
 PERFORM core.lock_finalized_artifact(v.tenant_id,e.artifact_id,e.sha256);
 RETURN jsonb_build_object('tenantId',v.tenant_id,'contentSha256',encode(v.content_sha256,'hex'),
 'inputSha256',encode(a.input_sha256,'hex'),'actionId',a.action_id,
 'manifest',core.artifact_commitment(v.tenant_id,i.artifact_id)||jsonb_build_object('handle',i.storage_uri),
 'receipt',core.artifact_commitment(v.tenant_id,e.artifact_id)||jsonb_build_object('handle',e.storage_uri));
END; $$;
ALTER FUNCTION core.get_invoice_booking_material(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_invoice_booking_material(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_invoice_booking_material(jsonb) TO agentdb_api;
