-- Local reviewers use their authenticated AgentDB identity. Teams attestations
-- and their queue remain a separate ingress into the same invoice workflow.
CREATE TABLE core.local_invoice_review_receipts (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  review_id uuid NOT NULL,
  request_id uuid NOT NULL,
  route_key text NOT NULL,
  processing_id uuid NOT NULL,
  processing_version integer NOT NULL CHECK (processing_version > 0),
  source_artifact_id uuid NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
  target_sha256 text NOT NULL CHECK (target_sha256 ~ '^[a-f0-9]{64}$'),
  actor_id uuid NOT NULL REFERENCES core.principals(principal_id),
  decided_at timestamptz NOT NULL,
  decision text NOT NULL CHECK (decision IN ('correct', 'resume')),
  invoice jsonb CHECK (decision <> 'correct' OR invoice IS NOT NULL),
  PRIMARY KEY (tenant_id, review_id),
  UNIQUE (tenant_id, processing_id, processing_version),
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.processing_items(tenant_id, processing_id)
);
ALTER TABLE core.local_invoice_review_receipts OWNER TO agentdb_owner;
REVOKE ALL ON core.local_invoice_review_receipts FROM PUBLIC, agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.local_invoice_review_receipts');
CREATE POLICY local_invoice_review_receipts_isolation ON core.local_invoice_review_receipts
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER local_invoice_review_receipts_immutable BEFORE UPDATE OR DELETE ON core.local_invoice_review_receipts
  FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();

-- Resolve the route from the exact processing record and the current human's
-- grant. The grant binds local review to a worker release that reads the receipt.
-- The browser supplies neither a route nor an identity.
CREATE FUNCTION core.local_invoice_review_route(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); a uuid := core.current_principal_id(); routes jsonb[];
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  SELECT array_agg(DISTINCT jsonb_build_object(
    'namespace', g.scope->>'namespace', 'installationId', g.scope->>'installationId',
    'sourceId', g.scope->>'sourceId', 'configurationSha256', g.scope->>'configurationSha256',
    'scanGeneration', s.scan_generation)) INTO routes
  FROM core.processing_items p
  JOIN core.runs r USING (tenant_id, run_id)
  JOIN core.case_intakes i USING (tenant_id, intake_id)
  JOIN core.mailbox_queue_sources s ON s.tenant_id = p.tenant_id AND s.source = i.source
    AND s.namespace = p.namespace AND s.active
  JOIN core.capability_grants g ON g.tenant_id = p.tenant_id AND g.principal_id = a
    AND g.scope->>'namespace' = p.namespace AND g.scope->>'installationId' = r.installation_id::text
    AND g.scope->>'sourceId' = s.source_id::text
    AND g.scope->>'configurationSha256' = encode(p.configuration_sha256, 'hex')
  WHERE p.tenant_id = t AND p.processing_id = p_id AND g.capability = 'invoice.review.decide'
    AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey')
    AND g.scope->>'localReviewAgentVersionId' = r.version_id::text
    AND g.scope->>'scanGeneration' = s.scan_generation::text;
  IF cardinality(routes) IS DISTINCT FROM 1 OR NOT core.invoice_review_human_authorized(t, a, routes[1]) THEN
    PERFORM core.fail_closed('permission_denied', 'invoice review route');
  END IF;
  RETURN routes[1];
END; $$;
ALTER FUNCTION core.local_invoice_review_route(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.local_invoice_review_route(uuid) FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.local_invoice_review_digest(route jsonb, target jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(route, target)), 'UTF8')), 'hex');
$$;
ALTER FUNCTION core.local_invoice_review_digest(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.local_invoice_review_digest(jsonb,jsonb) FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.get_local_invoice_review(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE route jsonb; target jsonb; fields jsonb;
BEGIN
  route := core.local_invoice_review_route((p->>'processingId')::uuid);
  target := core.invoice_review_target(route, 'processing:' || (p->>'processingId'));
  IF target IS NULL THEN RETURN jsonb_build_object('review', NULL); END IF;
  SELECT jsonb_object_agg(key, value) INTO fields
    FROM jsonb_each(target->'baselineInvoice')
    WHERE key IN ('supplier','invoiceNumber','invoiceDate','grossAmount','currency','dueDate','netAmount','taxAmount');
  RETURN jsonb_build_object('review', jsonb_strip_nulls(jsonb_build_object(
    'expectedVersion', target->'expectedProcessingVersion', 'targetSha256', core.local_invoice_review_digest(route,target),
    'allowedDecisions', CASE WHEN (target->>'financialActionExists')::boolean
      THEN jsonb_build_array('resume') ELSE jsonb_build_array('correct','resume') END,
    'invoice', fields)));
END; $$;
ALTER FUNCTION core.get_local_invoice_review(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_local_invoice_review(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_local_invoice_review(jsonb) TO agentdb_api;

CREATE FUNCTION core.cmd_local_invoice_review(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id(); a uuid := core.current_principal_id();
  processing uuid := (p->>'processingId')::uuid; record_key text := 'processing:' || processing;
  route jsonb; target jsonb; result jsonb; reviewed_invoice jsonb; verb text := p->>'decision';
  prior core.processing_items; current_item core.processing_items; work core.work_items;
  review uuid := gen_random_uuid(); request uuid := gen_random_uuid(); dispatch uuid;
  decided timestamptz := core.now();
BEGIN
  route := core.local_invoice_review_route(processing);
  IF verb IS NULL OR verb NOT IN ('correct','resume') OR ((verb = 'correct') <> (p ? 'corrections')) THEN
    PERFORM core.fail_closed('validation_failed', 'invoice review decision');
  END IF;
  result := core.claim_idempotency(t, a, 'invoice.review.local', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;

  PERFORM core.lock_invoice_review_target(route, record_key);
  target := core.invoice_review_target(route, record_key);
  IF target IS NULL OR target->>'expectedProcessingVersion' IS DISTINCT FROM p->>'expectedVersion'
      OR core.local_invoice_review_digest(route,target) IS DISTINCT FROM p->>'targetSha256' THEN
    PERFORM core.fail_closed('version_conflict','invoice review target changed');
  END IF;
  IF verb = 'correct' THEN
    IF (target->>'financialActionExists')::boolean THEN
      PERFORM core.fail_closed('invalid_transition','invoice already has a financial action');
    END IF;
    reviewed_invoice := core.invoice_review_merge_fields(target->'baselineInvoice', p->'corrections');
    IF reviewed_invoice IS NULL THEN PERFORM core.fail_closed('validation_failed','invoice correction'); END IF;
  ELSE
    -- Preserve saved invoice values if work needs to interpret the PDF again.
    -- With no saved invoice, continue the original work or earlier correction.
    reviewed_invoice := target->'baselineInvoice';
  END IF;

  SELECT * INTO STRICT prior FROM core.processing_items WHERE tenant_id = t AND processing_id = processing FOR UPDATE;
  dispatch := core.processing_schedule(prior, decided);
  IF verb = 'correct' THEN
    -- A changed invoice must be reinterpreted and validated against the PDF.
    UPDATE core.work_items SET resume_checkpoint_id = NULL, prior_execution_id = NULL
      WHERE tenant_id = t AND work_item_id = prior.work_item_id;
  END IF;
  UPDATE core.processing_items SET state = 'queued', attempts = CASE WHEN prior.state = 'paused' THEN attempts ELSE 0 END,
    retry_at = NULL, dispatch_id = dispatch, awaited_action_id = NULL, reason_code = 'human_review_accepted', version = version + 1
    WHERE tenant_id = t AND processing_id = processing RETURNING * INTO current_item;
  INSERT INTO core.local_invoice_review_receipts(tenant_id,review_id,request_id,route_key,processing_id,processing_version,
      source_artifact_id,source_sha256,target_sha256,actor_id,decided_at,decision,invoice)
    VALUES (t,review,request,core.operational_attention_route_key(route),processing,prior.version,
      prior.source_artifact_id,encode(prior.content_sha256,'hex'),p->>'targetSha256',a,decided,verb,reviewed_invoice);

  SELECT * INTO STRICT work FROM core.work_items WHERE tenant_id = t AND work_item_id = prior.work_item_id;
  PERFORM core.append_work_shape_attributed_event(t,gen_random_uuid(),'processing.requeued',jsonb_build_object(
    'actorPrincipalId',a,'reviewId',review,'previous',core.processing_item_json(prior),'current',core.processing_item_json(current_item)),
    work.parent_shape,work.run_id,work.case_id,work.task_id,NULL,NULL,NULL,NULL);
  result := jsonb_build_object('reviewId',review,'requestId',request,'disposition','applied',
    'reasonCode','review_accepted','decision',verb,'decidedAt',decided);
  PERFORM core.append_event(t,gen_random_uuid(),'invoice.review.decided',result||jsonb_build_object(
    'routeKey',core.operational_attention_route_key(route),'humanPrincipalId',a,'targetSha256',p->>'targetSha256',
    'ingress','local_cogit','processingId',processing),NULL,NULL,core.tenant_audit_stream_id(t),
    'invoice-review-decision:'||review,NULL,NULL);
  PERFORM core.finish_idempotency(t,a,'invoice.review.local',p_key,200,result,'invoice-review',review);
  RETURN result;
END; $$;
ALTER FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) TO agentdb_api;

-- Keep the worker contract and exact consume grant. The existing query also
-- resolves the route and confirms the processing record before this lookup.
ALTER FUNCTION core.query_invoice_reviews(jsonb) RENAME TO query_teams_invoice_reviews;
REVOKE ALL ON FUNCTION core.query_teams_invoice_reviews(jsonb) FROM agentdb_api;
CREATE FUNCTION core.query_invoice_reviews(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb; prior jsonb; local_receipt core.local_invoice_review_receipts;
BEGIN
  result := core.query_teams_invoice_reviews(p);
  IF NOT (p ? 'processingId') THEN RETURN result; END IF;
  SELECT l.* INTO local_receipt FROM core.local_invoice_review_receipts l
    JOIN core.processing_items x USING (tenant_id, processing_id)
    WHERE l.tenant_id = core.current_tenant_id() AND l.processing_id = (p->>'processingId')::uuid
      AND l.route_key = core.operational_attention_route_key(p) AND l.invoice IS NOT NULL
      AND l.source_artifact_id = x.source_artifact_id AND l.source_sha256 = encode(x.content_sha256, 'hex')
    ORDER BY l.processing_version DESC LIMIT 1;
  prior := result->'reviews'->0;
  IF local_receipt.review_id IS NULL OR
      coalesce((prior->>'expectedProcessingVersion')::integer, 0) >= local_receipt.processing_version THEN
    RETURN result;
  END IF;
  RETURN jsonb_build_object('reviews',jsonb_build_array(jsonb_build_object(
    'reviewId',local_receipt.review_id,'requestId',local_receipt.request_id,'decision',local_receipt.decision,
    'humanPrincipalId',local_receipt.actor_id,'decidedAt',local_receipt.decided_at,'processingId',local_receipt.processing_id,
    'expectedProcessingVersion',local_receipt.processing_version,'sourceArtifactId',local_receipt.source_artifact_id,
    'sourceSha256',local_receipt.source_sha256,'invoice',local_receipt.invoice)));
END; $$;
ALTER FUNCTION core.query_invoice_reviews(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_invoice_reviews(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.query_invoice_reviews(jsonb) TO agentdb_api;

-- On the canonical path these tables are created after migration 310.
-- The deployed invoice path runs 310 after creating them and already has
-- the same policies. Keep the purge scoped to the coordinator's target.
DO $$
DECLARE
  relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'invoice_review_requests', 'invoice_review_receipts',
    'invoice_review_invocations', 'invoice_review_invocation_redrives',
    'invoice_review_invocation_claims', 'invoice_review_invocation_completions',
    'local_invoice_review_receipts'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON core.%I AS PERMISSIVE FOR SELECT TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(relation_name, 'read'), relation_name);
    EXECUTE format(
      'CREATE POLICY %I ON core.%I AS PERMISSIVE FOR DELETE TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(relation_name, 'delete'), relation_name);
  END LOOP;
END $$;
