-- Current complete-set evaluation and the actual approval/dispatch share one transaction.
CREATE FUNCTION core.universal_policy_review(a core.actions,r jsonb,s jsonb,set_sha text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE reviewer uuid:=(r#>>'{parameters,reviewerPrincipalId}')::uuid;req core.human_decision_requests;
 key text;state text:='pending';outcome text:='review';due timestamptz;direct core.action_review_decisions;
BEGIN
 key:='up.'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(a.action_id,r->>'bindingId',r->>'policyVersionId',s->>'factsRevision',set_sha)),'UTF8')),'hex');
 due:=a.created_at+(r#>>'{parameters,deadlineSeconds}')::integer*interval '1 second';
 PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id) JOIN core.capability_grants g USING(tenant_id,principal_id)
 WHERE m.tenant_id=a.tenant_id AND pr.principal_id=reviewer AND g.capability='human.decide' AND g.scope='{}'::jsonb FOR SHARE OF pr,m,g;
 IF reviewer IS NULL OR reviewer=a.principal_id OR NOT core.human_decider_authorized(a.tenant_id,reviewer)
 OR EXISTS(SELECT 1 FROM core.agent_installations WHERE tenant_id=a.tenant_id AND definition_id=(s#>>'{subject,agentId}')::uuid AND agent_principal_id=reviewer) THEN outcome:='unavailable';
 ELSE
  IF a.execution_id IS NULL THEN
   SELECT * INTO direct FROM core.action_review_decisions WHERE tenant_id=a.tenant_id AND principal_id=reviewer AND request_key=key
   AND result->>'factsRevision'=s->>'factsRevision' AND result->>'policySetSha256'=set_sha AND created_at<=due;
   IF direct.request_key IS NOT NULL THEN
    state:=CASE WHEN direct.result->>'decision'='approve' THEN 'approved' ELSE 'rejected' END;
    outcome:=CASE WHEN state='approved' THEN 'pass' ELSE 'deny' END;
    RETURN jsonb_build_object('outcome',outcome,'review',jsonb_build_object('requirementKey',key,'policyVersionId',r->>'policyVersionId','decisionId',direct.result->>'reviewDecisionId','status',state));
   END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM core.human_decision_requests WHERE tenant_id=a.tenant_id AND operation_id=key) AND due>clock_timestamp() THEN
   PERFORM core.ensure_universal_policy_review(a,key,decode(s->>'factsRevision','hex'),reviewer,due);
  END IF;
  SELECT * INTO req FROM core.human_decision_requests WHERE tenant_id=a.tenant_id AND operation_id=key
   AND payload_sha256=decode(s->>'factsRevision','hex') AND authorized_decider_id=reviewer ORDER BY created_at DESC LIMIT 1;
  IF req.request_id IS NOT NULL AND core.accepted_human_decision_receipt(a.tenant_id,req.request_id,decode(s->>'factsRevision','hex'),key,reviewer) THEN state:='approved';outcome:='pass';
  ELSIF req.state='rejected' THEN state:='rejected';outcome:='deny';
  ELSIF req.state='expired' OR req.expires_at<=clock_timestamp() OR due<=clock_timestamp() THEN state:='expired';outcome:='deny'; END IF;
 END IF;
 RETURN jsonb_build_object('outcome',outcome,'expiresAt',CASE WHEN state='approved' THEN NULL ELSE LEAST(due,req.expires_at) END,
 'review',jsonb_build_object('requirementKey',key,'policyVersionId',r->>'policyVersionId','decisionId',req.request_id,'status',state));
END $$;

CREATE FUNCTION core.universal_policy_evaluate_requirement(a core.actions,r jsonb,s jsonb,set_sha text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE outcome text:='unavailable';e core.universal_policy_evidence;best record;ties integer;result jsonb;review jsonb;
BEGIN
 IF r->>'scope'='agent_user' AND s#>>'{subject,representedUserPrincipalId}' IS NULL THEN RETURN jsonb_build_object('outcome','unavailable');END IF;
 IF r->>'evaluatorKey'='deny.v1' THEN outcome:='deny';
 ELSIF r->>'evaluatorKey'='required_capability.v1' THEN
  PERFORM 1 FROM core.capability_grants WHERE tenant_id=a.tenant_id AND principal_id=(s#>>'{subject,actorPrincipalId}')::uuid AND capability=r#>>'{parameters,capability}' FOR SHARE;
  outcome:=CASE WHEN core.universal_policy_has_capability(a.tenant_id,(s#>>'{subject,actorPrincipalId}')::uuid,r#>>'{parameters,capability}') THEN 'pass' ELSE 'deny' END;
 ELSIF r->>'evaluatorKey'='required_review.v1' THEN RETURN core.universal_policy_review(a,r,s,set_sha);
 ELSIF r->>'evaluatorKey'='semantic.v1' THEN
  SELECT * INTO e FROM core.universal_policy_evidence WHERE tenant_id=a.tenant_id AND action_id=a.action_id
   AND policy_version_id=(r->>'policyVersionId')::uuid AND input_sha256=decode(s->>'factsRevision','hex')
   AND observed_at<=clock_timestamp() AND expires_at>clock_timestamp() ORDER BY created_at DESC,evidence_id DESC LIMIT 1;
  IF e.evidence_id IS NOT NULL THEN
   PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id) JOIN core.capability_grants g USING(tenant_id,principal_id)
   WHERE m.tenant_id=a.tenant_id AND pr.principal_id=e.producer_principal_id AND g.capability='universal.policy.evidence' AND g.scope='{}'::jsonb FOR SHARE OF pr,m,g;
  END IF;
  IF e.evidence_id IS NOT NULL AND e.producer_principal_id<>a.principal_id
   AND e.producer_principal_id::text<>s#>>'{subject,actorPrincipalId}'
   AND e.producer_principal_id::text=r#>>'{parameters,producerPrincipalId}'
   AND core.universal_policy_trusted_service(a.tenant_id,e.producer_principal_id,'universal.policy.evidence') THEN
   SELECT ordinality,(value#>>'{}')::numeric AS probability INTO best FROM jsonb_array_elements(e.payload->'probabilities') WITH ORDINALITY ORDER BY (value#>>'{}')::numeric DESC LIMIT 1;
   SELECT count(*) INTO ties FROM jsonb_array_elements(e.payload->'probabilities') x WHERE (x#>>'{}')::numeric=best.probability;
   IF ties=1 AND best.probability>=(r#>>'{parameters,minimumProbability}')::numeric THEN outcome:=r#>>ARRAY['parameters','outcomes',(best.ordinality-1)::text];END IF;
  END IF;
 END IF;
 result:=jsonb_build_object('outcome',outcome,'evidenceId',e.evidence_id,'observedAt',COALESCE(e.observed_at,clock_timestamp()),'expiresAt',e.expires_at);
 IF outcome='review' THEN
  review:=core.universal_policy_review(a,r,s,set_sha);
  result:=result||review||jsonb_build_object('expiresAt',LEAST(e.expires_at,(review->>'expiresAt')::timestamptz));
 END IF;
 RETURN result;
END $$;

CREATE FUNCTION core.evaluate_universal_policy_action(a core.actions) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s jsonb;refs jsonb;public_refs jsonb:='[]';set_sha text;r jsonb;ev jsonb;
 evals jsonb:='[]';reviews jsonb:='[]';outcome text:='allow';decision uuid:=gen_random_uuid();operation uuid;
 expiry timestamptz;result jsonb;observed timestamptz:=clock_timestamp();
BEGIN
 -- Publication/revocation never takes action locks: global then tenant catalogue locks.
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('00000000-0000-4000-8000-000000000204',204));
 PERFORM pg_advisory_xact_lock_shared(hashtextextended(a.tenant_id::text,204));
 s:=core.universal_policy_subject(a);refs:=core.universal_policy_selection(a,s);
 IF jsonb_array_length(refs)>1024 THEN PERFORM core.fail_closed('policy_denied','policy coverage bound exceeded');END IF;
 set_sha:=encode(sha256(convert_to(core.rfc8785_jsonb(refs),'UTF8')),'hex');
 IF jsonb_array_length(refs)>0 AND s->>'trustedTarget' IS DISTINCT FROM 'true' THEN outcome:='unavailable';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(refs) LOOP
  public_refs:=public_refs||jsonb_build_array(r-'parameters'-'policyTenantId'-'bindingVersion'-'contentSha256');
  IF r->>'evaluatorKey'='required_review.v1' AND s->>'trustedTarget' IS DISTINCT FROM 'true' THEN ev:=jsonb_build_object('outcome','unavailable');
  ELSE ev:=core.universal_policy_evaluate_requirement(a,r,s,set_sha);END IF;
  IF ev->>'outcome'='deny' THEN outcome:='deny';
  ELSIF ev->>'outcome'='unavailable' AND outcome<>'deny' THEN outcome:='unavailable';
  ELSIF ev->>'outcome'='review' AND outcome='allow' THEN outcome:='review';END IF;
  evals:=evals||jsonb_build_array(jsonb_build_object('bindingId',r->>'bindingId','policyVersionId',r->>'policyVersionId',
   'evaluationId',gen_random_uuid(),'outcome',COALESCE(ev->>'outcome','unavailable'),'evidenceId',ev->'evidenceId',
   'observedAt',COALESCE((ev->>'observedAt')::timestamptz,observed),'expiresAt',ev->'expiresAt'));
  IF ev->'review' IS NOT NULL THEN reviews:=reviews||jsonb_build_array(ev->'review');END IF;
  expiry:=LEAST(expiry,(ev->>'expiresAt')::timestamptz);
 END LOOP;
 -- Later requirements may themselves wait on authority locks. Earlier evidence
 -- must still be fresh after the entire complete-set evaluation has finished.
 IF outcome='allow' AND expiry IS NOT NULL AND expiry<=clock_timestamp() THEN outcome:='unavailable';END IF;
 SELECT operation_id INTO operation FROM core.universal_policy_operations WHERE tenant_id=a.tenant_id AND operation_key=decode(s#>>'{subject,operationKey}','hex');
 result:=jsonb_build_object('contractVersion','universal-policy.v1','operationId',COALESCE(operation,a.action_id),'decisionId',decision,'outcome',outcome,
  'applicability',CASE WHEN jsonb_array_length(refs)=0 THEN 'no_applicable_policy' ELSE 'policies' END,'subject',s->'subject',
  'policySet',jsonb_build_object('revision',set_sha,'sha256',set_sha,'requirements',public_refs),
  'factsRevision',s->>'factsRevision','evaluations',evals,'reviews',reviews,'evaluatedAt',observed,'expiresAt',expiry);
 INSERT INTO core.universal_policy_decisions(tenant_id,decision_id,action_id,facts_sha256,policy_set_sha256,payload)
 VALUES(a.tenant_id,decision,a.action_id,decode(s->>'factsRevision','hex'),decode(set_sha,'hex'),result);
 RETURN result;
END $$;

CREATE FUNCTION core.cmd_evaluate_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid;a core.actions;
BEGIN
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','actionId']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' THEN PERFORM core.fail_closed('validation_failed','policy contract');END IF;
 tenant:=core.require_action_access((p->>'actionId')::uuid);PERFORM core.require_active_tenant(tenant);
 SELECT * INTO a FROM core.actions WHERE tenant_id=tenant AND action_id=(p->>'actionId')::uuid FOR SHARE;
 -- Deliberately re-evaluate on every request; replaying a cached allow is not authority.
 RETURN core.evaluate_universal_policy_action(a);
END $$;

CREATE FUNCTION core.guard_universal_policy_action() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;op core.universal_policy_operations;key bytea;
BEGIN
 IF NEW.lifecycle IS NOT DISTINCT FROM OLD.lifecycle THEN RETURN NEW;END IF;
 IF NOT (NEW.provider='lexware' AND NEW.operation IN('voucher_ingestion','voucher_assignment'))
 AND NOT EXISTS(SELECT 1 FROM core.universal_policy_targets WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id) THEN RETURN NEW;END IF;
 IF NEW.lifecycle IN('approved','dispatching') THEN
  -- The target identity is immutable. Acquire every reservation lock before
  -- reading time-sensitive evidence, reviews, current scope or policy authority.
  SELECT operation_key INTO key FROM core.universal_policy_targets WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id;
  key:=COALESCE(key,sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(NEW.provider,NEW.credential_account,NEW.operation,NEW.idempotency_key)),'UTF8')));
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text||encode(key,'hex'),206));
  SELECT * INTO op FROM core.universal_policy_operations WHERE tenant_id=NEW.tenant_id AND operation_key=key FOR UPDATE;
  result:=core.evaluate_universal_policy_action(OLD);
  IF result->>'outcome'<>'allow' THEN PERFORM core.fail_closed('policy_denied','current complete policy set holds protected action');END IF;
  IF op.operation_id IS NOT NULL AND (op.action_id<>NEW.action_id OR op.payload_sha256<>NEW.input_sha256 OR op.status IN('completed','unknown','cancelled')) THEN
   PERFORM core.fail_closed('policy_denied','business operation reserved or requires reconciliation');END IF;
  -- Removal of a rule cannot erase an already reserved/uncertain business operation.
  IF result->>'applicability'='no_applicable_policy' AND op.operation_id IS NULL THEN RETURN NEW;END IF;
  INSERT INTO core.universal_policy_operations(tenant_id,operation_id,operation_key,action_id,payload_sha256,decision_id,status)
  VALUES(NEW.tenant_id,NEW.action_id,key,NEW.action_id,NEW.input_sha256,(result->>'decisionId')::uuid,'reserved')
  ON CONFLICT(tenant_id,operation_key) DO UPDATE SET decision_id=EXCLUDED.decision_id,updated_at=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER universal_policy_action_gate BEFORE UPDATE OF lifecycle ON core.actions FOR EACH ROW EXECUTE FUNCTION core.guard_universal_policy_action();

CREATE FUNCTION core.settle_universal_policy_operation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.lifecycle='retry_authorized' AND EXISTS(SELECT 1 FROM core.action_attempts WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id AND kind='reconciliation' AND lifecycle='succeeded' AND outcome='not_applied') THEN
  UPDATE core.universal_policy_operations SET status='reserved',updated_at=clock_timestamp() WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id AND status='unknown';
 ELSIF NEW.lifecycle IN('succeeded','unknown','reconciliation_required','cancelled') THEN
  UPDATE core.universal_policy_operations SET status=CASE NEW.lifecycle WHEN 'succeeded' THEN 'completed' WHEN 'cancelled' THEN 'cancelled' ELSE 'unknown' END,updated_at=clock_timestamp()
  WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id AND status<>'completed';
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER universal_policy_operation_settlement AFTER UPDATE OF lifecycle ON core.actions FOR EACH ROW EXECUTE FUNCTION core.settle_universal_policy_operation();

-- Registered immutable action payload/actor identity cannot be edited between evaluation and effect.
CREATE FUNCTION core.guard_universal_action_commitment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF ROW(NEW.principal_id,NEW.provider,NEW.credential_account,NEW.operation,NEW.idempotency_key,NEW.input_sha256,NEW.execution_id)
 IS DISTINCT FROM ROW(OLD.principal_id,OLD.provider,OLD.credential_account,OLD.operation,OLD.idempotency_key,OLD.input_sha256,OLD.execution_id)
 THEN PERFORM core.fail_closed('invalid_transition','action business commitment immutable');END IF;
 IF ROW(NEW.input_artifact_id,NEW.input_attachments) IS DISTINCT FROM ROW(OLD.input_artifact_id,OLD.input_attachments)
 AND NOT(OLD.input_artifact_id IS NULL AND NEW.input_artifact_id IS NOT NULL AND OLD.lifecycle IN('prepared','awaiting_approval')
 AND NOT EXISTS(SELECT 1 FROM core.universal_policy_targets WHERE tenant_id=OLD.tenant_id AND action_id=OLD.action_id))
 THEN PERFORM core.fail_closed('invalid_transition','action artifact commitment immutable');END IF;RETURN NEW;
END $$;
CREATE TRIGGER universal_action_commitment BEFORE UPDATE ON core.actions FOR EACH ROW EXECUTE FUNCTION core.guard_universal_action_commitment();

CREATE FUNCTION core.cmd_review_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();a core.actions;d jsonb;s jsonb;r jsonb;req jsonb;reviewer uuid;due timestamptz;job uuid;result jsonb;old core.action_review_decisions;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','actionId','requirementKey','decision']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR p->>'decision' IS NULL OR p->>'decision' NOT IN('approve','reject')
 OR NOT core.human_decider_authorized(tenant,actor) THEN PERFORM core.fail_closed('permission_denied','designated policy reviewer');END IF;
 SELECT * INTO a FROM core.actions WHERE tenant_id=tenant AND action_id=(p->>'actionId')::uuid FOR SHARE;
 IF a.action_id IS NULL OR a.execution_id IS NOT NULL OR actor=a.principal_id OR a.lifecycle<>'awaiting_approval' THEN PERFORM core.fail_closed('permission_denied','direct action review subject');END IF;
 d:=core.evaluate_universal_policy_action(a);s:=core.universal_policy_subject(a);
 SELECT value INTO req FROM jsonb_array_elements(d->'reviews') WHERE value->>'requirementKey'=p->>'requirementKey';
 SELECT value INTO r FROM jsonb_array_elements(core.universal_policy_selection(a,s)) WHERE value->>'policyVersionId'=req->>'policyVersionId';
 reviewer:=(r#>>'{parameters,reviewerPrincipalId}')::uuid;due:=a.created_at+(r#>>'{parameters,deadlineSeconds}')::integer*interval '1 second';
 IF reviewer IS DISTINCT FROM actor OR req IS NULL OR due IS NULL OR clock_timestamp()>due THEN PERFORM core.fail_closed('permission_denied','current exact policy review');END IF;
 SELECT * INTO old FROM core.action_review_decisions WHERE tenant_id=tenant AND principal_id=actor AND request_key=p->>'requirementKey';
 IF old.request_key IS NOT NULL THEN
  IF old.result->>'decision' IS DISTINCT FROM p->>'decision' THEN PERFORM core.fail_closed('idempotency_conflict','review immutable');END IF;
  RETURN old.result;
 END IF;
 SELECT pgboss_job_id INTO job FROM core.action_queue_jobs WHERE tenant_id=tenant AND action_id=a.action_id AND kind='review' ORDER BY transition_version DESC LIMIT 1;
 IF job IS NULL THEN PERFORM core.fail_closed('invalid_transition','canonical action review delivery required');END IF;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','reviewDecisionId',gen_random_uuid(),'actionId',a.action_id,'requirementKey',p->>'requirementKey','policyVersionId',req->>'policyVersionId',
 'factsRevision',d->>'factsRevision','policySetSha256',d#>>'{policySet,sha256}','payloadSha256',encode(a.input_sha256,'hex'),'decision',p->>'decision','decidedAt',clock_timestamp(),'deadline',due);
 INSERT INTO core.action_review_decisions(tenant_id,principal_id,request_key,request_hash,job_id,result) VALUES(tenant,actor,p->>'requirementKey',p_hash,job,result);
 RETURN result;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('universal_policy_review','universal_policy_evaluate_requirement','evaluate_universal_policy_action','cmd_evaluate_universal_policy','guard_universal_policy_action','settle_universal_policy_operation','guard_universal_action_commitment','cmd_review_universal_policy') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION core.cmd_evaluate_universal_policy(jsonb,text,bytea),core.cmd_review_universal_policy(jsonb,text,bytea) TO agentdb_api;
