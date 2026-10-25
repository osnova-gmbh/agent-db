-- Fence exact source grants before candidate expansion; preserve all historical events.
CREATE OR REPLACE FUNCTION core.operational_attention_facts(p jsonb)
RETURNS TABLE(record_key text,kind text,attention boolean,reason_code text,facts jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
BEGIN
 RETURN QUERY WITH route AS (SELECT s.*, core.operational_attention_route_key(p) AS route_key, (p->>'configurationSha256') AS config,
  (p->>'installationId')::uuid AS installation,
  coalesce((p->>'processingStaleSeconds')::integer,3600) AS work_age,
  greatest(coalesce((p->>'scanStaleSeconds')::integer,1800),s.poll_interval_seconds*3) AS scan_age
  FROM core.mailbox_queue_sources s WHERE s.tenant_id=core.current_tenant_id()
   AND s.source_id=(p->>'sourceId')::uuid AND s.namespace=p->>'namespace'),
 latest_incidents AS MATERIALIZED (SELECT DISTINCT ON (e.payload->>'recordKey')
  e.payload->>'recordKey' AS record_key,e.payload->>'transitionKind' AS transition_kind
  FROM route JOIN core.events e ON e.tenant_id=route.tenant_id
   AND e.type_key='operational.attention.transition' AND e.payload->>'routeKey'=route.route_key
  ORDER BY e.payload->>'recordKey',e.accepted_at DESC,e.event_id DESC),
 open_incidents AS MATERIALIZED (SELECT record_key FROM latest_incidents WHERE transition_kind='failure'),
 processing_candidates AS MATERIALIZED (
  SELECT x.* FROM route JOIN core.processing_items x ON x.tenant_id=route.tenant_id
   AND x.namespace=route.namespace AND x.configuration_sha256=decode(route.config,'hex')
  JOIN core.case_intakes origin ON origin.tenant_id=x.tenant_id AND origin.intake_id=x.intake_id AND origin.source=route.source
  WHERE x.state<>'completed'
  UNION ALL
  SELECT x.* FROM route JOIN open_incidents o ON o.record_key ~ '^processing:[0-9a-f-]{36}$'
  JOIN core.processing_items x ON x.tenant_id=route.tenant_id
   AND x.processing_id=substring(o.record_key FROM 12)::uuid
   AND x.namespace=route.namespace AND x.configuration_sha256=decode(route.config,'hex')
  JOIN core.case_intakes origin ON origin.tenant_id=x.tenant_id AND origin.intake_id=x.intake_id AND origin.source=route.source
  WHERE x.state='completed'),
 processing AS (SELECT x.*,a.lifecycle AS action_state,a.version AS action_version,
  a.updated_at AS action_updated, a.action_id IS NOT NULL AS action_exists,
  coalesce((SELECT max(e.updated_at) FROM core.executions e WHERE e.tenant_id=x.tenant_id
   AND e.run_id=x.run_id),r.created_at) AS progress_at,route.work_age
  FROM route JOIN processing_candidates x ON x.tenant_id=route.tenant_id
  JOIN core.runs r ON r.tenant_id=x.tenant_id AND r.run_id=x.run_id
   AND r.installation_id=route.installation
  LEFT JOIN core.actions a ON a.tenant_id=x.tenant_id AND a.action_id=x.awaited_action_id),
 processing_reason AS (SELECT *,CASE
  WHEN state='review_required' THEN 'review_required'
  WHEN state='paused' AND (coalesce(reason_code,'')<>'awaiting_action' OR NOT action_exists
   OR action_state IN ('failed','review_required','cancelled','rejected')
   OR coalesce(action_updated,progress_at)<core.now()-make_interval(secs=>work_age)) THEN 'review_required'
  WHEN state='retry' AND coalesce(retry_at,progress_at)<core.now()-make_interval(secs=>work_age) THEN 'retry_overdue'
  WHEN state IN ('queued','processing') AND progress_at<core.now()-make_interval(secs=>work_age) THEN 'processing_stalled'
  ELSE NULL END AS alert_reason FROM processing),
 reviews AS (SELECT c.*,route.source,route.config,route.work_age,
  EXISTS(SELECT 1 FROM core.case_intakes i JOIN core.processing_receipts r USING(tenant_id,intake_id)
   WHERE i.tenant_id=c.tenant_id AND i.source=route.source
    AND (i.external_event_id=c.state->>'event_id'
     OR i.source_metadata->>'message_id'=c.state->>'message_id'
     OR i.source_metadata->>'provider_message_id'=c.state->>'message_id')) AS admitted
  FROM route JOIN core.discovery_checkpoints c ON c.tenant_id=route.tenant_id
   AND c.namespace=route.namespace AND c.state->>'source'=route.source
  WHERE ((c.checkpoint_key LIKE 'mail-triage:%' AND
    coalesce(c.state->>'scan_generation','1')=p->>'scanGeneration')
   OR (c.checkpoint_key LIKE 'source-review:%' AND c.state->>'configuration_sha256'=route.config))
   AND (c.state->>'state'='review_required' OR c.state#>>'{decision,outcome}' IN ('review','retry')
    OR c.state->>'fetch_error_code' IS NOT NULL
    OR 'intake:'||c.checkpoint_key IN (SELECT record_key FROM open_incidents))),
 jobs AS (SELECT a.*,j.state::text AS job_state,EXISTS(SELECT 1 FROM core.case_intakes i
   JOIN core.processing_receipts r USING(tenant_id,intake_id)
   WHERE i.tenant_id=a.tenant_id AND i.source=route.source AND i.external_event_id=a.event_id) AS admitted,
  EXISTS(SELECT 1 FROM core.mailbox_delivery_results d WHERE d.tenant_id=a.tenant_id
    AND d.source_id=a.source_id AND d.job_id=a.job_id AND d.kind='attachment') AS settled
  FROM route JOIN core.mailbox_attachment_jobs a USING(tenant_id,source_id)
  LEFT JOIN pgboss.job j ON j.id=a.job_id
  WHERE ((j.state='failed' OR j.id IS NULL) AND NOT EXISTS(
   SELECT 1 FROM core.mailbox_delivery_results d WHERE d.tenant_id=a.tenant_id
    AND d.source_id=a.source_id AND d.job_id=a.job_id AND d.kind='attachment'))
   OR 'attachment:'||a.job_id IN (SELECT record_key FROM open_incidents)),
 current_facts AS (SELECT 'processing:'||processing_id AS record_key,'processing'::text AS kind,
  alert_reason IS NOT NULL AS attention,coalesce(alert_reason,'recovered') AS reason_code,
  jsonb_strip_nulls(jsonb_build_object('state',state,'reasonCode',reason_code,'version',version,
   'awaitedActionId',awaited_action_id,'awaitedActionState',action_state)) AS facts FROM processing_reason
 UNION ALL
 SELECT 'intake:'||checkpoint_key,CASE WHEN checkpoint_key LIKE 'mail-triage:%' THEN 'intake' ELSE 'source_review' END,
  NOT admitted AND coalesce((state->>'state'='review_required' OR state#>>'{decision,outcome}'='review'
   OR state->>'fetch_error_code' IS NOT NULL OR (state#>>'{decision,outcome}'='retry'
    AND CASE WHEN state->>'evaluated_at' ~ '^[0-9]+(\.[0-9]+)?$'
     THEN to_timestamp((state->>'evaluated_at')::double precision)<core.now()-make_interval(secs=>work_age)
     ELSE true END)),false),
  CASE WHEN checkpoint_key LIKE 'mail-triage:%' THEN 'intake_review' ELSE 'source_review' END,
  jsonb_strip_nulls(jsonb_build_object('version',version,'state',coalesce(state->>'state',state#>>'{decision,outcome}'),
   'reasonCode',coalesce(state->>'fetch_error_code',state->>'reason_code',state#>>'{decision,reason_code}'),
   'admitted',admitted)) FROM reviews
 UNION ALL
 SELECT 'attachment:'||job_id,'attachment',NOT admitted AND NOT settled AND (job_state='failed' OR job_state IS NULL),
  CASE WHEN job_state IS NULL THEN 'status_unavailable' ELSE 'attachment_failed' END,
  jsonb_build_object('state',coalesce(job_state,'missing'),'admitted',admitted,'settled',settled) FROM jobs
 UNION ALL
 SELECT 'source:'||source_id,'source',NOT active OR coalesce(last_scan_completed_at,created_at)<core.now()-make_interval(secs=>scan_age),
  CASE WHEN NOT active THEN 'service_unhealthy' ELSE 'discovery_stale' END,
  jsonb_build_object('active',active,'lastScanCompletedAt',last_scan_completed_at) FROM route
 UNION ALL
 SELECT 'installation:'||i.installation_id,'installation',i.status<>'active','service_unhealthy',
  jsonb_build_object('state',i.status) FROM route JOIN core.agent_installations i ON i.tenant_id=route.tenant_id
   AND i.installation_id=route.installation)
 SELECT f.* FROM current_facts f WHERE f.attention
  OR f.record_key IN (SELECT record_key FROM open_incidents);
END; $$;
ALTER FUNCTION core.operational_attention_facts(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.operational_attention_facts(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Keep the canonical reason while using plain language in new notifications.
CREATE OR REPLACE FUNCTION core.attention_reason(code text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('code',coalesce(core.attention_text(code,128),'review_required'),
 'human_reason',CASE code
 WHEN 'booked_verified' THEN 'The invoice was booked in Lexoffice and matched to its bank transaction. The provider confirmed the assignment.'
 WHEN 'recovered' THEN 'The previous hold has cleared. This does not by itself confirm that the invoice has been booked.'
 WHEN 'invoice_document_unavailable' THEN 'No usable invoice PDF was available. Please obtain the invoice document from the supplier.'
 WHEN 'attachment_evidence_unavailable' THEN 'The attachment evidence needed to check this invoice was unavailable.'
 WHEN 'request_budget_exceeded' THEN 'The email exceeded the configured classification budget and needs review.'
 WHEN 'attachment_count_exceeded' THEN 'The email contains more attachments than the configured reading limit permits.'
 WHEN 'invalid_attachment_identity' THEN 'The attachment identity could not be validated against the source email.'
 WHEN 'attachment_evidence_mismatch' THEN 'The attachment evidence does not match the expected source document.'
 WHEN 'fx_amount_outside_tolerance' THEN 'The converted invoice amount differs from the bank transaction beyond the allowed tolerance.'
 WHEN 'insufficient_counterparty_evidence' THEN 'There is not enough supplier or counterparty evidence to safely match a bank transaction.'
 WHEN 'indistinguishable_transactions' THEN 'Several bank transactions look equally plausible. A specific transaction must be confirmed.'
 WHEN 'conflicting_transaction_evidence' THEN 'The bank transaction evidence conflicts with the invoice. Review the proposed match before proceeding.'
 WHEN 'jev_uncertain' THEN 'The agent could not tell whether this email contains an invoice. Please check the original email and document.'
 WHEN 'supplier_receipt_requires_invoice' THEN 'The source appears to be a receipt. An invoice document is needed before it can be processed.'
 WHEN 'supplier_payment_requires_invoice' THEN 'The source appears to be a payment notice. An invoice document is needed before it can be processed.'
 WHEN 'invoice_link_requires_document' THEN 'The email points to an invoice, but the invoice document still needs to be obtained and checked.'
 WHEN 'action_reconciliation_retry_exhausted' THEN 'The accounting result could not be confirmed after repeated status checks. Check Lexoffice before attempting another action.'
 WHEN 'ambiguous_invoice' THEN 'The email could not be confidently classified as an invoice. Please review the original email.'
 WHEN 'low_confidence' THEN 'The invoice classification was uncertain. Please review the original email.'
 WHEN 'message_not_found' THEN 'The source email could not be found. Please check whether it was moved or deleted.'
 WHEN 'message_malformed_mime' THEN 'The source email could not be read because its attachment structure was invalid.'
 WHEN 'message_limit_exceeded' THEN 'The source email exceeded the configured reading limit and needs review.'
 WHEN 'provider_lookup_retryable' THEN 'The accounting lookup could not finish. The invoice is waiting for a retry or operator review.'
 WHEN 'awaiting_action' THEN 'The accounting action has not completed successfully within the expected time. Its current status needs review.'
 WHEN 'linked_invoice_pdf_changed' THEN 'The linked PDF changed after it was first observed. Please verify the current document before processing it.'
 WHEN 'retry_overdue' THEN 'The scheduled retry has not resumed within the expected time.'
 WHEN 'processing_stalled' THEN 'Invoice processing has made no recorded progress within the expected time.'
 WHEN 'attachment_failed' THEN 'The invoice attachment could not be delivered to the processor.'
 WHEN 'discovery_stale' THEN 'The mailbox scan has not completed within the expected time.'
 WHEN 'service_unhealthy' THEN 'The configured invoice source or installation is inactive.'
 WHEN 'status_unavailable' THEN 'The expected work record is missing, so processing status cannot be confirmed.'
 WHEN 'intake_review' THEN 'The email needs review before it can be admitted for invoice processing.'
 WHEN 'source_review' THEN 'The source document failed a validation check and needs review.'
 ELSE 'The invoice agent stopped for review. Check the source document and recorded reason before resuming.' END);
$$;
ALTER FUNCTION core.attention_reason(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_reason(text) FROM PUBLIC;
