-- A managed proposer can finish before the separate approval service requests
-- its first review. Keep that review on the existing exact action receipt path;
-- neither resurrect its execution nor turn a receipt into effect authority.
CREATE FUNCTION core.universal_policy_direct_review_context(a core.actions) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE context jsonb;candidate record;
BEGIN
 IF a.execution_id IS NULL THEN RETURN NULL;END IF;
 IF a.lifecycle<>'awaiting_approval' AND NOT (a.lifecycle='review_required'
  AND a.review_reason='approval_delivery_exhausted') THEN RETURN NULL;END IF;
 FOR candidate IN SELECT p.processing_id,p.run_id,w.case_id,w.task_id,w.work_item_id
  FROM core.executions e JOIN core.work_attempts attempt USING(tenant_id,attempt_id)
  JOIN core.work_items w ON w.tenant_id=attempt.tenant_id AND w.work_item_id=attempt.work_item_id
  JOIN core.action_work_bindings binding ON binding.tenant_id=w.tenant_id
   AND binding.work_item_id=w.work_item_id AND binding.action_id=a.action_id
  JOIN core.processing_items p ON p.tenant_id=w.tenant_id AND p.work_item_id=w.work_item_id
  JOIN core.runs run ON run.tenant_id=p.tenant_id AND run.run_id=p.run_id
  WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id
   AND e.work_item_id=w.work_item_id AND p.run_id=e.run_id AND p.dispatch_id=attempt.dispatch_id
   AND e.lifecycle='interrupted' AND attempt.lifecycle='failed'
   AND w.lifecycle='settled' AND w.settlement_kind='failed' AND w.current_attempt_id IS NULL
   AND p.awaited_action_id=a.action_id AND run.lifecycle='waiting'
   AND ((p.state='paused' AND p.reason_code='awaiting_action' AND a.lifecycle='awaiting_approval')
    OR (p.state='review_required' AND p.reason_code='action_approval_delivery_exhausted'
     AND a.lifecycle='review_required' AND a.review_reason='approval_delivery_exhausted'))
   AND (w.case_id IS NULL OR EXISTS(SELECT 1 FROM core.cases c WHERE c.tenant_id=w.tenant_id
    AND c.case_id=w.case_id AND c.lifecycle IN('open','waiting')))
   AND (w.task_id IS NULL OR EXISTS(SELECT 1 FROM core.tasks t WHERE t.tenant_id=w.tenant_id
    AND t.task_id=w.task_id AND t.lifecycle IN('ready','in_progress','waiting')))
   AND NOT EXISTS(WITH RECURSIVE descendants AS (
    SELECT child.work_item_id,child.lifecycle,1 AS depth FROM core.work_items child
     WHERE child.tenant_id=w.tenant_id AND child.supersedes_work_item_id=w.work_item_id
    UNION ALL SELECT child.work_item_id,child.lifecycle,parent.depth+1 FROM core.work_items child
     JOIN descendants parent ON child.supersedes_work_item_id=parent.work_item_id
     WHERE child.tenant_id=w.tenant_id AND parent.depth<64)
    SELECT 1 FROM descendants WHERE lifecycle IN('queued','claimed','parked') OR depth=64)
  ORDER BY p.processing_id FOR SHARE OF e,attempt,w,p,run LOOP
  IF context IS NOT NULL THEN RETURN NULL;END IF;
  context:=jsonb_build_object('processingId',candidate.processing_id,'runId',candidate.run_id,
   'caseId',candidate.case_id,'taskId',candidate.task_id,'workItemId',candidate.work_item_id);
 END LOOP;
 RETURN context;
END $$;

CREATE FUNCTION core.universal_policy_review_attention(p_action uuid,p_key text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT substr(encode(sha256(convert_to('universal-policy-review:'||p_action::text||':'||p_key,'UTF8')),'hex'),1,32)::uuid;
$$;

CREATE OR REPLACE FUNCTION core.universal_policy_review(a core.actions,r jsonb,s jsonb,set_sha text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE reviewer uuid:=(r#>>'{parameters,reviewerPrincipalId}')::uuid;req core.human_decision_requests;
 key text;state text:='pending';outcome text:='review';due timestamptz;direct core.action_review_decisions;context jsonb;
BEGIN
 key:='up.'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(a.action_id,r->>'bindingId',r->>'policyVersionId',s->>'factsRevision',set_sha)),'UTF8')),'hex');
 due:=a.created_at+(r#>>'{parameters,deadlineSeconds}')::integer*interval '1 second';
 PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id) JOIN core.capability_grants g USING(tenant_id,principal_id)
 WHERE m.tenant_id=a.tenant_id AND pr.principal_id=reviewer AND g.capability='human.decide' AND g.scope='{}'::jsonb FOR SHARE OF pr,m,g;
 IF reviewer IS NULL OR reviewer=a.principal_id OR NOT core.human_decider_authorized(a.tenant_id,reviewer)
 OR EXISTS(SELECT 1 FROM core.agent_installations WHERE tenant_id=a.tenant_id AND definition_id=(s#>>'{subject,agentId}')::uuid AND agent_principal_id=reviewer) THEN outcome:='unavailable';
 ELSE
  -- Admission of an execution-backed direct receipt is checked at creation.
  -- Once accepted, its exact facts/policy key survives approval and dispatch;
  -- current reviewer authority and operation holds are still checked afresh.
  SELECT * INTO direct FROM core.action_review_decisions WHERE tenant_id=a.tenant_id AND principal_id=reviewer AND request_key=key
   AND result->>'factsRevision'=s->>'factsRevision' AND result->>'policySetSha256'=set_sha AND created_at<=due;
  IF direct.request_key IS NOT NULL THEN
   state:=CASE WHEN direct.result->>'decision'='approve' THEN 'approved' ELSE 'rejected' END;
   outcome:=CASE WHEN state='approved' THEN 'pass' ELSE 'deny' END;
   RETURN jsonb_build_object('outcome',outcome,'review',jsonb_build_object('requirementKey',key,'policyVersionId',r->>'policyVersionId','decisionId',direct.result->>'reviewDecisionId','status',state));
  END IF;
  context:=core.universal_policy_direct_review_context(a);
  IF a.execution_id IS NULL OR context IS NOT NULL THEN
   IF context IS NOT NULL THEN
    INSERT INTO core.attention_items(tenant_id,attention_id,case_id,run_id,reason,lifecycle)
     VALUES(a.tenant_id,core.universal_policy_review_attention(a.action_id,key),
      (context->>'caseId')::uuid,(context->>'runId')::uuid,
      'universal policy review: '||a.action_id::text||':'||key,'open') ON CONFLICT DO NOTHING;
   END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM core.human_decision_requests WHERE tenant_id=a.tenant_id AND operation_id=key) AND due>clock_timestamp() THEN
   PERFORM core.ensure_universal_policy_review(a,key,decode(s->>'factsRevision','hex'),reviewer,due);
  END IF;
  SELECT * INTO req FROM core.human_decision_requests WHERE tenant_id=a.tenant_id AND operation_id=key
   AND payload_sha256=decode(s->>'factsRevision','hex') AND authorized_decider_id=reviewer ORDER BY created_at DESC LIMIT 1;
  IF req.request_id IS NOT NULL AND core.accepted_human_decision_receipt(a.tenant_id,req.request_id,decode(s->>'factsRevision','hex'),key,reviewer) THEN state:='approved';outcome:='pass';
  ELSIF req.state='rejected' THEN state:='rejected';outcome:='deny';
  ELSIF req.state='expired' OR req.expires_at<=clock_timestamp() OR due<=clock_timestamp() THEN state:='expired';outcome:='deny';END IF;
 END IF;
 RETURN jsonb_build_object('outcome',outcome,'expiresAt',CASE WHEN state='approved' THEN NULL ELSE LEAST(due,req.expires_at) END,
  'review',jsonb_build_object('requirementKey',key,'policyVersionId',r->>'policyVersionId','decisionId',req.request_id,'status',state));
END $$;

CREATE FUNCTION core.requeue_universal_policy_review(a core.actions,context jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE current_action core.actions;
BEGIN
 IF a.lifecycle='review_required' AND a.review_reason='approval_delivery_exhausted' THEN
  IF context IS NOT NULL THEN
   UPDATE core.processing_items SET state='paused',reason_code='awaiting_action',version=version+1
    WHERE tenant_id=a.tenant_id AND processing_id=(context->>'processingId')::uuid
     AND state='review_required' AND reason_code='action_approval_delivery_exhausted' AND awaited_action_id=a.action_id;
   IF NOT FOUND THEN PERFORM core.fail_closed('version_conflict','managed policy review hold changed');END IF;
  END IF;
 ELSIF a.lifecycle<>'awaiting_approval' THEN
  PERFORM core.fail_closed('invalid_transition','policy review delivery');
 END IF;
 UPDATE core.actions SET lifecycle='awaiting_approval',review_reason=NULL,version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=a.tenant_id AND action_id=a.action_id RETURNING * INTO current_action;
 -- A lifecycle restoration already captured this intent. An unchanged lifecycle
 -- needs a new delivery version so an exhausted/claimed old job cannot strand it.
 INSERT INTO core.action_queue_jobs(tenant_id,action_id,kind,transition_version,queue_name,queue_transaction_nonce)
  VALUES(a.tenant_id,a.action_id,'review',current_action.version,'agentdb.action.review.'||a.tenant_id::text,
   NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid) ON CONFLICT DO NOTHING;
 PERFORM core.write_outbox_dest(a.tenant_id,'action.review',jsonb_build_object('kind','action.review','actionId',a.action_id));
END $$;

CREATE OR REPLACE FUNCTION core.cmd_review_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();a core.actions;
 d jsonb;s jsonb;r jsonb;req jsonb;context jsonb;reviewer uuid;due timestamptz;job uuid;result jsonb;old core.action_review_decisions;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','actionId','requirementKey','decision']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR p->>'decision' IS NULL OR p->>'decision' NOT IN('approve','reject')
  OR NOT core.human_decider_authorized(tenant,actor) THEN PERFORM core.fail_closed('permission_denied','designated policy reviewer');END IF;
 SELECT * INTO a FROM core.actions WHERE tenant_id=tenant AND action_id=(p->>'actionId')::uuid FOR UPDATE;
 IF a.action_id IS NULL OR actor=a.principal_id OR (a.lifecycle<>'awaiting_approval'
  AND NOT(a.lifecycle='review_required' AND a.review_reason='approval_delivery_exhausted')) THEN
  PERFORM core.fail_closed('permission_denied','direct action review subject');END IF;
 context:=core.universal_policy_direct_review_context(a);
 IF a.execution_id IS NOT NULL AND context IS NULL THEN PERFORM core.fail_closed('permission_denied','managed action review origin');END IF;
 d:=core.evaluate_universal_policy_action(a);s:=core.universal_policy_subject(a);
 SELECT value INTO req FROM jsonb_array_elements(d->'reviews') WHERE value->>'requirementKey'=p->>'requirementKey';
 SELECT value INTO r FROM jsonb_array_elements(core.universal_policy_selection(a,s)) WHERE value->>'policyVersionId'=req->>'policyVersionId';
 reviewer:=(r#>>'{parameters,reviewerPrincipalId}')::uuid;due:=a.created_at+(r#>>'{parameters,deadlineSeconds}')::integer*interval '1 second';
 SELECT * INTO old FROM core.action_review_decisions WHERE tenant_id=tenant AND principal_id=actor AND request_key=p->>'requirementKey';
 IF reviewer IS DISTINCT FROM actor OR actor::text=s#>>'{subject,actorPrincipalId}' OR req IS NULL OR due IS NULL
  OR NOT core.human_decider_authorized(tenant,actor)
  OR core.universal_policy_principal_deadline(tenant,actor)<=clock_timestamp()
  OR (old.request_key IS NULL AND clock_timestamp()>due)
  OR old.created_at>due THEN PERFORM core.fail_closed('permission_denied','current exact policy review');END IF;
 IF old.request_key IS NOT NULL THEN
  IF old.result->>'decision' IS DISTINCT FROM p->>'decision' THEN PERFORM core.fail_closed('idempotency_conflict','review immutable');END IF;
  RETURN old.result;
 END IF;
 SELECT pgboss_job_id INTO job FROM core.action_queue_jobs WHERE tenant_id=tenant AND action_id=a.action_id AND kind='review' ORDER BY transition_version DESC LIMIT 1;
 IF job IS NULL THEN PERFORM core.fail_closed('invalid_transition','canonical action review delivery required');END IF;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','reviewDecisionId',gen_random_uuid(),'actionId',a.action_id,'requirementKey',p->>'requirementKey','policyVersionId',req->>'policyVersionId',
  'factsRevision',d->>'factsRevision','policySetSha256',d#>>'{policySet,sha256}','payloadSha256',encode(a.input_sha256,'hex'),'decision',p->>'decision','decidedAt',clock_timestamp(),'deadline',due);
 INSERT INTO core.action_review_decisions(tenant_id,principal_id,request_key,request_hash,job_id,result) VALUES(tenant,actor,p->>'requirementKey',p_hash,job,result);
 UPDATE core.attention_items SET lifecycle='resolved',version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=tenant AND attention_id=core.universal_policy_review_attention(a.action_id,p->>'requirementKey') AND lifecycle='open';
 IF context IS NOT NULL OR a.lifecycle='review_required' THEN PERFORM core.requeue_universal_policy_review(a,context);END IF;
 RETURN result;
END $$;

DO $$ DECLARE f regprocedure;BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace
  AND proname IN('universal_policy_direct_review_context','universal_policy_review_attention',
   'universal_policy_review','requeue_universal_policy_review','cmd_review_universal_policy') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END $$;
