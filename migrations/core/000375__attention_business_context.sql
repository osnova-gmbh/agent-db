-- Bounded business snapshots for canonical notifications; no email body or arbitrary links.
CREATE FUNCTION core.attention_text(value text, maximum integer) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT nullif(left(btrim(regexp_replace(value,'[[:cntrl:]]',' ','g')),maximum),'');
$$;
ALTER FUNCTION core.attention_text(text,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_text(text,integer) FROM PUBLIC;

CREATE FUNCTION core.attention_timestamp(value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE stamp timestamptz;
BEGIN
 IF length(value)>40 OR value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$' THEN RETURN NULL; END IF;
 stamp:=value::timestamptz;
 RETURN to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN NULL;
END; $$;
ALTER FUNCTION core.attention_timestamp(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_timestamp(text) FROM PUBLIC;

CREATE FUNCTION core.attention_reason(code text) RETURNS jsonb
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
 WHEN 'jev_uncertain' THEN 'The classifier could not confidently decide whether this email contains an invoice. Please check the original email and document.'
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

CREATE FUNCTION core.operational_attention_context(p jsonb,record_key text,reason text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); item core.processing_items; c core.discovery_checkpoints;
 src core.mailbox_queue_sources; job core.mailbox_attachment_jobs; intake core.case_intakes;
 schema_name name; doc jsonb; output jsonb:='{}'; message jsonb:='{}'; metadata jsonb:='{}';
 code text:=reason; message_id text; triage jsonb; invoice_id uuid;
BEGIN
 SELECT * INTO src FROM core.mailbox_queue_sources WHERE tenant_id=t AND source_id=(p->>'sourceId')::uuid;
 IF record_key ~ '^processing:[0-9a-f-]{36}$' THEN
  SELECT x.* INTO item FROM core.processing_items x JOIN core.runs r USING(tenant_id,run_id)
   WHERE x.tenant_id=t AND x.processing_id=substring(record_key FROM 12)::uuid
   AND x.namespace=p->>'namespace' AND x.configuration_sha256=decode(p->>'configurationSha256','hex')
   AND r.installation_id=(p->>'installationId')::uuid AND EXISTS(SELECT 1 FROM core.case_intakes origin
    WHERE origin.tenant_id=x.tenant_id AND origin.intake_id=x.intake_id AND origin.source=src.source);
 ELSIF record_key ~ '^invoice:[0-9a-f-]{36}$' THEN invoice_id:=substring(record_key FROM 9)::uuid;
 ELSIF record_key LIKE 'intake:%' THEN
  SELECT * INTO c FROM core.discovery_checkpoints WHERE tenant_id=t AND namespace=p->>'namespace'
   AND checkpoint_key=substring(record_key FROM 8) AND state->>'source'=src.source;
  message_id:=c.state->>'message_id'; triage:=CASE WHEN c.checkpoint_key LIKE 'mail-triage:%' THEN c.state ELSE NULL END;
  output:=jsonb_build_object('checkpoint',jsonb_build_object('key',c.checkpoint_key,'version',c.version));
  IF reason<>'recovered' THEN code:=coalesce(c.state->>'fetch_error_code',c.state->>'reason_code',c.state#>>'{decision,reason_code}',reason); END IF;
 ELSIF record_key ~ '^attachment:[0-9a-f-]{36}$' THEN
  SELECT * INTO job FROM core.mailbox_attachment_jobs WHERE tenant_id=t AND source_id=src.source_id
   AND job_id=substring(record_key FROM 12)::uuid;
  message_id:=job.message_id;
 END IF;
 SELECT d.schema_name INTO schema_name FROM core.tenant_domain_schemas d WHERE d.tenant_id=t;
 IF schema_name IS NOT NULL AND to_regclass(format('%I.invoice_documents',schema_name)) IS NOT NULL THEN
  IF invoice_id IS NULL AND item.processing_id IS NOT NULL THEN
   EXECUTE format('SELECT invoice_id FROM %I.invoice_documents WHERE tenant_id=$1 AND processing_id=$2 AND installation_id=$3',schema_name)
    INTO invoice_id USING t,item.processing_id,(p->>'installationId')::uuid;
  END IF;
  IF invoice_id IS NOT NULL THEN
   doc:=core.invoice_document_json(schema_name,t,invoice_id);
   IF doc->>'installationId' IS DISTINCT FROM p->>'installationId' THEN RETURN '{}'::jsonb; END IF;
   IF item.processing_id IS NULL THEN
    SELECT x.* INTO item FROM core.processing_items x WHERE x.tenant_id=t AND x.processing_id=(doc->>'processingId')::uuid
     AND x.namespace=p->>'namespace' AND x.configuration_sha256=decode(p->>'configurationSha256','hex')
     AND EXISTS(SELECT 1 FROM core.case_intakes origin WHERE origin.tenant_id=x.tenant_id AND origin.intake_id=x.intake_id AND origin.source=src.source);
    IF item.processing_id IS NULL THEN RETURN '{}'::jsonb; END IF;
   END IF;
   output:=output||jsonb_build_object('invoice',jsonb_build_object('id',invoice_id,'version',doc->'version',
    'supplier',core.attention_text(doc#>>'{invoice,supplier}',256),'invoice_number',core.attention_text(doc#>>'{invoice,invoiceNumber}',128),
    'invoice_date',doc#>>'{invoice,invoiceDate}','gross_amount',doc#>>'{invoice,grossAmount}','currency',doc#>>'{invoice,currency}'));
   IF doc ? 'booking' THEN output:=output||jsonb_build_object('booking',jsonb_build_object(
    'action_id',doc#>>'{booking,actionId}','evidence_artifact_id',doc#>>'{booking,evidenceArtifactId}',
    'evidence_sha256',doc#>>'{booking,evidenceSha256}','voucher_id',core.attention_text(doc#>>'{booking,voucherId}',128),
    'transaction_id',core.attention_text(doc#>>'{booking,transactionId}',128),'amount',doc#>>'{booking,amount}',
    'currency',doc#>>'{booking,currency}','verified_at',doc#>>'{booking,verifiedAt}')); END IF;
  END IF;
 END IF;
 IF item.processing_id IS NOT NULL THEN
  output:=output||jsonb_build_object('processing',jsonb_build_object('id',item.processing_id,'version',item.version,
   'state',item.state,'reason_code',core.attention_text(item.reason_code,128)));
  IF EXISTS(SELECT 1 FROM core.artifacts WHERE tenant_id=t AND artifact_id=item.source_artifact_id AND media_type='application/pdf' AND sha256=item.content_sha256) THEN
   message:=jsonb_build_object('pdf_artifact_id',item.source_artifact_id,'pdf_sha256',encode(item.content_sha256,'hex')); END IF;
  SELECT i.* INTO intake FROM core.processing_receipts r JOIN core.case_intakes i USING(tenant_id,intake_id)
   WHERE r.tenant_id=t AND r.processing_id=item.processing_id AND i.source=src.source ORDER BY i.received_at,i.intake_id LIMIT 1;
  SELECT j.* INTO job FROM core.mailbox_attachment_jobs j WHERE j.tenant_id=t AND j.source_id=src.source_id
   AND j.event_id=intake.external_event_id;
  metadata:=intake.source_metadata; message_id:=coalesce(job.message_id,metadata->>'messageId',metadata->>'message_id');
  IF reason NOT IN ('booked_verified','recovered') THEN code:=coalesce(item.reason_code,reason); END IF;
 END IF;
 IF message_id IS NOT NULL THEN
  IF triage IS NULL THEN SELECT state INTO triage FROM core.discovery_checkpoints WHERE tenant_id=t AND namespace=p->>'namespace'
   AND checkpoint_key LIKE 'mail-triage:%' AND state->>'source'=src.source AND state->>'message_id'=message_id
   AND coalesce(state->>'scan_generation','1')=p->>'scanGeneration' ORDER BY version DESC,checkpoint_key LIMIT 1; END IF;
  message:=message||jsonb_strip_nulls(jsonb_build_object('message_id',core.attention_text(message_id,512),
   'thread_id',core.attention_text(coalesce(triage->>'thread_id',metadata->>'threadId',metadata->>'thread_id'),512),
   'mailbox',core.attention_text(coalesce(triage->>'mailbox',metadata->>'mailbox'),256),
   'received_at',core.attention_timestamp(coalesce(triage->>'received_at',metadata->>'receivedAt',metadata->>'received_at')),
   'subject',core.attention_text(coalesce(metadata->>'subject',triage->>'subject'),512)));
 END IF;
 IF message<>'{}' THEN output:=output||jsonb_build_object('source',message); END IF;
 RETURN jsonb_strip_nulls(output||jsonb_build_object('reason',core.attention_reason(code)));
END; $$;
ALTER FUNCTION core.operational_attention_context(jsonb,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.operational_attention_context(jsonb,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
