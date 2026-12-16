-- Human invoice decisions are distinct from notification and financial action authority.
CREATE TABLE core.invoice_review_requests (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id), request_id uuid NOT NULL DEFAULT gen_random_uuid(),
 route jsonb NOT NULL, route_key text NOT NULL, event_id uuid NOT NULL,
 record_key text NOT NULL, target_kind text NOT NULL CHECK(target_kind IN ('processing','intake')),
 target jsonb NOT NULL, target_sha256 bytea NOT NULL CHECK(octet_length(target_sha256)=32),
 expected_version integer NOT NULL CHECK(expected_version>0), nonce text NOT NULL CHECK(nonce ~ '^[A-Za-z0-9_-]{43}$'),
 allowed_verbs jsonb NOT NULL, context jsonb NOT NULL, prepared_by uuid NOT NULL REFERENCES core.principals(principal_id),
 created_at timestamptz NOT NULL DEFAULT core.now(), expires_at timestamptz NOT NULL,
 PRIMARY KEY(tenant_id,request_id), FOREIGN KEY(event_id) REFERENCES core.events(event_id)
);
CREATE INDEX invoice_review_target_idx ON core.invoice_review_requests(tenant_id,route_key,record_key,created_at DESC);
CREATE TABLE core.invoice_review_receipts (
 tenant_id uuid NOT NULL, review_id uuid NOT NULL DEFAULT gen_random_uuid(), request_id uuid NOT NULL,
 transport_receipt_id text NOT NULL CHECK(transport_receipt_id ~ '^[0-9a-f]{64}$'),
 attestation_sha256 bytea NOT NULL CHECK(octet_length(attestation_sha256)=32), attestation_key_id text NOT NULL,
 attestation jsonb NOT NULL CHECK(jsonb_typeof(attestation)='object' AND octet_length(attestation::text)<=20000),
 relay_principal_id uuid NOT NULL REFERENCES core.principals(principal_id), human_principal_id uuid REFERENCES core.principals(principal_id),
 entra_tenant_id uuid NOT NULL, actor_object_id uuid NOT NULL, bot_app_id uuid NOT NULL,
 activity_id text NOT NULL, channel_id text NOT NULL, message_id text NOT NULL,
 decision text NOT NULL CHECK(decision IN ('approve','correct','resume')),
 disposition text NOT NULL CHECK(disposition IN ('applied','rejected')), reason_code text NOT NULL,
 invoice jsonb, attachment_id text, decided_at timestamptz NOT NULL DEFAULT core.now(), outcome jsonb NOT NULL,
 PRIMARY KEY(tenant_id,review_id), UNIQUE(tenant_id,transport_receipt_id),
 FOREIGN KEY(tenant_id,request_id) REFERENCES core.invoice_review_requests(tenant_id,request_id)
);
CREATE UNIQUE INDEX invoice_review_one_applied_idx ON core.invoice_review_receipts(tenant_id,request_id) WHERE disposition='applied';
CREATE INDEX invoice_review_receipt_request_idx ON core.invoice_review_receipts(tenant_id,request_id,decided_at DESC);
ALTER TABLE core.invoice_review_requests OWNER TO agentdb_owner;
ALTER TABLE core.invoice_review_receipts OWNER TO agentdb_owner;
REVOKE ALL ON core.invoice_review_requests,core.invoice_review_receipts FROM PUBLIC,agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.invoice_review_requests');
SELECT core.apply_forced_rls('core.invoice_review_receipts');
CREATE POLICY invoice_review_requests_isolation ON core.invoice_review_requests USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY invoice_review_receipts_isolation ON core.invoice_review_receipts USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER invoice_review_requests_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_requests FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();
CREATE TRIGGER invoice_review_receipts_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_receipts FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();
INSERT INTO core.event_types(type_key,display_name) VALUES('invoice.review.prepared','Invoice review prepared'),('invoice.review.decided','Invoice review decided') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES
 ('invoice.review.prepared',1,'{"version":1,"typeKey":"invoice.review.prepared"}'),
 ('invoice.review.decided',1,'{"version":1,"typeKey":"invoice.review.decided"}') ON CONFLICT DO NOTHING;

CREATE FUNCTION core.invoice_review_human_authorized(t uuid,a uuid,p jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.principals q JOIN core.memberships m USING(principal_id)
 JOIN core.capability_grants g ON g.tenant_id=m.tenant_id AND g.principal_id=m.principal_id
 WHERE q.principal_id=a AND q.kind='user' AND q.status='active' AND m.tenant_id=t AND m.revoked_at IS NULL
 AND m.valid_from<=core.now() AND (m.valid_until IS NULL OR m.valid_until>core.now())
 AND g.capability='invoice.review.decide' AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey')
 AND core.operational_attention_route_key(g.scope)=core.operational_attention_route_key(p));
$$;
ALTER FUNCTION core.invoice_review_human_authorized(uuid,uuid,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_human_authorized(uuid,uuid,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Pin the existing document revision so omitted optional facts cannot be silently erased.
CREATE FUNCTION core.invoice_review_document(p jsonb,item core.processing_items) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE schema_name name; invoice_id uuid; doc jsonb;
BEGIN
 SELECT d.schema_name INTO schema_name FROM core.tenant_domain_schemas d WHERE d.tenant_id=item.tenant_id;
 IF schema_name IS NULL OR to_regclass(format('%I.invoice_documents',schema_name)) IS NULL THEN RETURN '{}'::jsonb; END IF;
 EXECUTE format('SELECT invoice_id FROM %I.invoice_documents WHERE tenant_id=$1 AND processing_id=$2 AND installation_id=$3 AND source_artifact_id=$4 AND content_sha256=$5',schema_name)
 INTO invoice_id USING item.tenant_id,item.processing_id,(p->>'installationId')::uuid,item.source_artifact_id,item.content_sha256;
 IF invoice_id IS NULL THEN RETURN '{}'::jsonb; END IF;
 doc:=core.invoice_document_json(schema_name,item.tenant_id,invoice_id);
 RETURN jsonb_build_object('baselineInvoiceId',invoice_id,'baselineInvoiceVersion',doc->'version',
  'baselineResultArtifactId',doc->>'resultArtifactId','baselineResultSha256',doc->>'resultSha256','baselineInvoice',doc->'invoice');
END; $$;
ALTER FUNCTION core.invoice_review_document(jsonb,core.processing_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_document(jsonb,core.processing_items) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.invoice_review_merge_fields(baseline jsonb,patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.domain_assert_request(patch,ARRAY['supplier','invoiceNumber','invoiceDate','grossAmount','currency'],
  ARRAY['supplier','invoiceNumber','invoiceDate','grossAmount','currency','dueDate','netAmount','taxAmount']);
 result:=coalesce(baseline,'{}'::jsonb)||patch;
 PERFORM core.validate_invoice_domain_fields(result);
 RETURN result;
EXCEPTION WHEN SQLSTATE 'P0001' THEN
 IF SQLERRM='validation_failed' THEN RETURN NULL; END IF;
 RAISE;
END; $$;
ALTER FUNCTION core.invoice_review_merge_fields(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_merge_fields(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- A target is recomputed under row lock at prepare and decision; no caller supplies its source pins.
CREATE FUNCTION core.invoice_review_target(p jsonb,record_key text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); src core.mailbox_queue_sources; item core.processing_items;
 c core.discovery_checkpoints; triage core.discovery_checkpoints; digest text;
BEGIN
 SELECT * INTO src FROM core.mailbox_queue_sources WHERE tenant_id=t AND source_id=(p->>'sourceId')::uuid AND namespace=p->>'namespace';
 IF src.source_id IS NULL OR NOT src.active THEN RETURN NULL; END IF;
 IF record_key ~ '^processing:[0-9a-f-]{36}$' THEN
  SELECT x.* INTO item FROM core.processing_items x JOIN core.runs r USING(tenant_id,run_id)
   JOIN core.case_intakes i ON i.tenant_id=x.tenant_id AND i.intake_id=x.intake_id AND i.source=src.source
   WHERE x.tenant_id=t AND x.processing_id=substring(record_key FROM 12)::uuid
   AND x.namespace=p->>'namespace' AND x.configuration_sha256=decode(p->>'configurationSha256','hex')
   AND r.installation_id=(p->>'installationId')::uuid;
  IF item.processing_id IS NULL OR item.state NOT IN ('review_required','paused') THEN RETURN NULL; END IF;
  -- Ordinary settlement clears this pointer atomically before exposing a held state.
  -- Refuse inconsistent/live ownership as well; worker commands fence on this pointer.
  IF NOT EXISTS(SELECT 1 FROM core.work_items w WHERE w.tenant_id=t
   AND w.work_item_id=item.work_item_id AND w.current_attempt_id IS NULL) THEN RETURN NULL; END IF;
  IF core.invoice_review_unresolved_action(t,item.work_item_id) THEN RETURN NULL; END IF;
  IF item.awaited_action_id IS NOT NULL AND EXISTS(SELECT 1 FROM core.actions WHERE tenant_id=t
   AND action_id=item.awaited_action_id AND lifecycle NOT IN ('succeeded','failed','cancelled','rejected')) THEN RETURN NULL; END IF;
  IF EXISTS(SELECT 1 FROM core.human_decision_requests h WHERE h.tenant_id=t AND h.processing_id=item.processing_id AND h.state<>'continued') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('processingId',item.processing_id,'expectedProcessingVersion',item.version,
   'sourceArtifactId',item.source_artifact_id,'sourceSha256',encode(item.content_sha256,'hex'),
   'runId',item.run_id,'workItemId',item.work_item_id,'state',item.state,'reasonCode',item.reason_code,
   'financialActionExists',core.invoice_review_has_action(t,item.work_item_id)) || core.invoice_review_document(p,item);
 ELSIF record_key LIKE 'intake:mail-triage:%' THEN
  SELECT * INTO c FROM core.discovery_checkpoints WHERE tenant_id=t AND namespace=p->>'namespace'
   AND checkpoint_key=substring(record_key FROM 8) AND state->>'source'=src.source;
  IF c.checkpoint_key IS NULL OR NOT ((c.checkpoint_key LIKE 'mail-triage:%' AND coalesce(c.state->>'scan_generation','1')=p->>'scanGeneration')
   OR (c.checkpoint_key LIKE 'source-review:%' AND c.state->>'configuration_sha256'=p->>'configurationSha256')) THEN RETURN NULL; END IF;
  IF NOT coalesce(c.state->>'state'='review_required' OR c.state#>>'{decision,outcome}' IN ('review','retry') OR c.state->>'fetch_error_code' IS NOT NULL,false) THEN RETURN NULL; END IF;
  IF EXISTS(SELECT 1 FROM core.case_intakes i JOIN core.processing_receipts pr USING(tenant_id,intake_id)
   WHERE i.tenant_id=t AND i.source=src.source AND (i.external_event_id=c.state->>'event_id'
    OR i.source_metadata->>'message_id'=c.state->>'message_id')) THEN RETURN NULL; END IF;
  digest:=c.state->>'message_sha256';
  IF digest IS NULL THEN
   SELECT * INTO triage FROM core.discovery_checkpoints WHERE tenant_id=t AND namespace=p->>'namespace'
    AND checkpoint_key LIKE 'mail-triage:%' AND state->>'source'=src.source AND state->>'message_id'=c.state->>'message_id'
    AND coalesce(state->>'scan_generation','1')=p->>'scanGeneration' ORDER BY version DESC,checkpoint_key LIMIT 1;
   digest:=triage.state->>'message_sha256';
  END IF;
  IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' OR length(coalesce(c.state->>'message_id','')) NOT BETWEEN 1 AND 512 THEN RETURN NULL; END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('checkpointKey',c.checkpoint_key,'checkpointVersion',c.version,
   'checkpointSha256',encode(sha256(convert_to(core.rfc8785_jsonb(c.state),'UTF8')),'hex'),
   'messageId',c.state->>'message_id','messageSha256',digest,'source',src.source,
   'triageCheckpointKey',triage.checkpoint_key,'triageCheckpointVersion',triage.version));
 END IF;
 RETURN NULL;
END; $$;
ALTER FUNCTION core.invoice_review_target(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_target(jsonb,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Writers lock first; notification reads share the same complete target predicate without locks.
CREATE FUNCTION core.lock_invoice_review_target(p jsonb,record_key text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); src core.mailbox_queue_sources; item core.processing_items;
 schema_name name; invoice_id uuid;
BEGIN
 SELECT * INTO src FROM core.mailbox_queue_sources WHERE tenant_id=t AND source_id=(p->>'sourceId')::uuid
  AND namespace=p->>'namespace' FOR SHARE;
 IF src.source_id IS NULL THEN RETURN; END IF;
 IF record_key ~ '^processing:[0-9a-f-]{36}$' THEN
  SELECT x.* INTO item FROM core.processing_items x JOIN core.runs r USING(tenant_id,run_id)
   JOIN core.case_intakes i ON i.tenant_id=x.tenant_id AND i.intake_id=x.intake_id AND i.source=src.source
   WHERE x.tenant_id=t AND x.processing_id=substring(record_key FROM 12)::uuid
   AND x.namespace=p->>'namespace' AND x.configuration_sha256=decode(p->>'configurationSha256','hex')
   AND r.installation_id=(p->>'installationId')::uuid FOR UPDATE OF x;
  IF item.processing_id IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||(p->>'installationId')||encode(item.content_sha256,'hex'),158));
  SELECT d.schema_name INTO schema_name FROM core.tenant_domain_schemas d WHERE d.tenant_id=t;
  IF schema_name IS NOT NULL AND to_regclass(format('%I.invoice_documents',schema_name)) IS NOT NULL THEN
   EXECUTE format('SELECT invoice_id FROM %I.invoice_documents WHERE tenant_id=$1 AND processing_id=$2 AND installation_id=$3 FOR UPDATE',schema_name)
    INTO invoice_id USING t,item.processing_id,(p->>'installationId')::uuid;
  END IF;
 ELSIF record_key LIKE 'intake:mail-triage:%' THEN
  PERFORM 1 FROM core.discovery_checkpoints WHERE tenant_id=t AND namespace=p->>'namespace'
   AND checkpoint_key=substring(record_key FROM 8) AND state->>'source'=src.source FOR UPDATE;
 END IF;
END; $$;
ALTER FUNCTION core.lock_invoice_review_target(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_invoice_review_target(jsonb,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.invoice_review_request_json(q core.invoice_review_requests) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('requestId',q.request_id,'nonce',q.nonce,'expectedVersion',q.expected_version,
 'expiresAt',to_char(q.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'targetKind',q.target_kind,'allowedVerbs',q.allowed_verbs,'context',q.context);
$$;
ALTER FUNCTION core.invoice_review_request_json(core.invoice_review_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_request_json(core.invoice_review_requests) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.invoice_review_has_action(t uuid,work_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.actions a JOIN core.executions e USING(tenant_id,execution_id)
 JOIN core.work_items w USING(tenant_id,work_item_id)
 JOIN core.work_items target ON target.tenant_id=w.tenant_id AND target.work_item_id=work_id
 WHERE a.tenant_id=t AND w.root_work_item_id=target.root_work_item_id);
$$;
ALTER FUNCTION core.invoice_review_has_action(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_has_action(uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- New finite human-review explanations affect only future canonical observations.
ALTER FUNCTION core.attention_reason(text) RENAME TO attention_reason_before_human_review;
REVOKE ALL ON FUNCTION core.attention_reason_before_human_review(text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.attention_reason(code text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE human text;
BEGIN
 human:=CASE code
 WHEN 'human_review_pdf_missing' THEN 'The email was approved as an invoice, but it has no usable PDF. Provide the invoice PDF before processing can continue.'
 WHEN 'human_review_pdf_selection_required' THEN 'The email contains more than one PDF. Choose the invoice attachment before processing can continue.'
 WHEN 'human_review_pdf_selection_invalid' THEN 'The selected invoice attachment is no longer available. Open a new review and choose a current PDF.'
 WHEN 'human_review_invalid' THEN 'The reviewed information could not be verified against the original invoice PDF. Check the corrected fields and source document.'
 WHEN 'human_review_authorization_required' THEN 'The agent could not confirm the human review authorization. Processing is held until authorization is restored.'
 WHEN 'human_review_unavailable' THEN 'The review service is temporarily unavailable. The agent will retry without changing the invoice.'
 ELSE NULL END;
 IF human IS NULL THEN RETURN core.attention_reason_before_human_review(code); END IF;
 RETURN jsonb_build_object('code',code,'human_reason',human);
END; $$;
ALTER FUNCTION core.attention_reason(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_reason(text) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.invoice_review_unresolved_action(t uuid,work_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.actions a JOIN core.executions e USING(tenant_id,execution_id)
 JOIN core.work_items w USING(tenant_id,work_item_id)
 JOIN core.work_items target ON target.tenant_id=w.tenant_id AND target.work_item_id=work_id
 WHERE a.tenant_id=t AND w.root_work_item_id=target.root_work_item_id
 AND a.lifecycle NOT IN ('succeeded','failed','cancelled','rejected'));
$$;
ALTER FUNCTION core.invoice_review_unresolved_action(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_unresolved_action(uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;
