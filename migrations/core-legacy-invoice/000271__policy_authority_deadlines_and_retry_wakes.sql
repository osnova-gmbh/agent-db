-- Correct protected-action authority timing and durable retry wake behavior.
-- This forward-only correction preserves the existing public wire schema211.
CREATE FUNCTION core.universal_policy_principal_deadline(
 p_tenant uuid,p_principal uuid,p_installation uuid DEFAULT NULL) RETURNS timestamptz
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE principal core.principals;member core.memberships;has_history boolean:=false;
 deadline timestamptz:='-infinity'::timestamptz;
BEGIN
 SELECT * INTO principal FROM core.principals
  WHERE principal_id=p_principal AND status='active' FOR SHARE;
 IF principal.principal_id IS NULL THEN RETURN deadline;END IF;
 -- Lock membership history as well as current rows. A recorded revocation or
 -- expiry must never be treated as a new installation with no membership yet.
 FOR member IN SELECT * FROM core.memberships
  WHERE tenant_id=p_tenant AND principal_id=p_principal ORDER BY membership_id FOR SHARE LOOP
  has_history:=true;
  IF member.revoked_at IS NULL AND member.valid_from<=clock_timestamp()
   AND (member.valid_until IS NULL OR member.valid_until>clock_timestamp()) THEN
   deadline:=GREATEST(deadline,COALESCE(member.valid_until,'infinity'::timestamptz));
  END IF;
 END LOOP;
 IF NOT has_history AND principal.kind='agent' AND p_installation IS NOT NULL THEN
  PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
   AND installation_id=p_installation AND agent_principal_id=p_principal AND status='active' FOR SHARE;
  IF FOUND THEN RETURN 'infinity'::timestamptz;END IF;
 END IF;
 RETURN deadline;
END $$;
ALTER FUNCTION core.universal_policy_principal_deadline(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.universal_policy_principal_deadline(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.universal_policy_authority_deadline(a core.actions,s jsonb,
 refs jsonb,reviews jsonb) RETURNS timestamptz
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE deadline timestamptz;delegation core.universal_policy_delegations;
 target core.universal_policy_targets;r jsonb;represented uuid;proposer_kind text;
BEGIN
 -- The logical installed agent is the actor; an execution's authenticated worker
 -- remains a separately checked proposer, without inventing worker memberships.
 SELECT kind INTO proposer_kind FROM core.principals
  WHERE principal_id=a.principal_id AND status='active' FOR SHARE;
 IF proposer_kind IS NULL THEN RETURN '-infinity'::timestamptz;END IF;
 deadline:=core.universal_policy_principal_deadline(a.tenant_id,
  (s#>>'{subject,actorPrincipalId}')::uuid,(s#>>'{subject,installationId}')::uuid);
 -- A tenant request can be made by an independent approver. Its authority must
 -- also cover the final transition, including requests with no policy rows.
 IF core.current_scope()='tenant' THEN
  deadline:=LEAST(deadline,core.universal_policy_principal_deadline(a.tenant_id,
   core.current_principal_id(),CASE WHEN core.current_principal_id()=(s#>>'{subject,actorPrincipalId}')::uuid
    THEN (s#>>'{subject,installationId}')::uuid ELSE NULL END));
 END IF;
 represented:=(s#>>'{subject,representedUserPrincipalId}')::uuid;
 IF represented IS NOT NULL THEN
  deadline:=LEAST(deadline,core.universal_policy_principal_deadline(a.tenant_id,represented));
  IF proposer_kind<>'user' THEN
   SELECT * INTO delegation FROM core.universal_policy_delegations
    WHERE tenant_id=a.tenant_id AND execution_id=a.execution_id
     AND represented_user_principal_id=represented AND active FOR SHARE;
   IF delegation.execution_id IS NULL THEN RETURN '-infinity'::timestamptz;END IF;
   deadline:=LEAST(deadline,delegation.expires_at);
  END IF;
 END IF;
 IF jsonb_array_length(refs)>0 THEN
  SELECT * INTO target FROM core.universal_policy_targets
   WHERE tenant_id=a.tenant_id AND action_id=a.action_id;
  IF target.action_id IS NULL THEN RETURN '-infinity'::timestamptz;END IF;
  deadline:=LEAST(deadline,core.universal_policy_principal_deadline(a.tenant_id,target.producer_principal_id));
 END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(refs) LOOP
  IF r->>'evaluatorKey'='semantic.v1' THEN
   deadline:=LEAST(deadline,core.universal_policy_principal_deadline(a.tenant_id,
    (r#>>'{parameters,producerPrincipalId}')::uuid));
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(reviews) review
   WHERE review->>'policyVersionId'=r->>'policyVersionId' AND review->>'status'='approved') THEN
   deadline:=LEAST(deadline,core.universal_policy_principal_deadline(a.tenant_id,
    (r#>>'{parameters,reviewerPrincipalId}')::uuid));
  END IF;
 END LOOP;
 RETURN deadline;
END $$;
ALTER FUNCTION core.universal_policy_authority_deadline(core.actions,jsonb,jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.universal_policy_authority_deadline(core.actions,jsonb,jsonb,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.universal_policy_subject(a core.actions) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE install core.agent_installations;usr uuid;kind text;key text;facts jsonb;delegation_version bigint;t core.universal_policy_targets;acting uuid;worker uuid;control core.run_access_grants;matches integer:=0;current_matches integer;
BEGIN
 SELECT p.kind INTO kind FROM core.principals p WHERE principal_id=a.principal_id AND status='active';
 IF kind IS NULL THEN PERFORM core.fail_closed('permission_denied','inactive action principal');END IF;
 SELECT i.* INTO install FROM core.executions e JOIN core.runs r USING(tenant_id,run_id)
 JOIN core.agent_installations i ON i.tenant_id=r.tenant_id AND i.installation_id=r.installation_id
 WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id AND i.status='active' FOR SHARE OF i;
 IF a.execution_id IS NOT NULL THEN
  SELECT w.worker_principal_id INTO worker FROM core.executions e JOIN core.work_attempts w USING(tenant_id,attempt_id) WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id;
  IF install.installation_id IS NULL OR (a.principal_id IS DISTINCT FROM install.agent_principal_id AND a.principal_id IS DISTINCT FROM worker) THEN PERFORM core.fail_closed('permission_denied','verified action execution attribution');END IF;
 END IF;
 IF install.installation_id IS NULL AND kind='agent' THEN
  -- Writers already hold their row locks before their trigger takes this key.
  -- Lock candidates in stable order first, then serialize and recheck phantoms.
  FOR install IN SELECT * FROM core.agent_installations WHERE tenant_id=a.tenant_id AND agent_principal_id=a.principal_id AND status='active' ORDER BY installation_id FOR SHARE LOOP matches:=matches+1;END LOOP;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(a.tenant_id::text||a.principal_id::text,205));
  SELECT count(*) INTO current_matches FROM core.agent_installations WHERE tenant_id=a.tenant_id AND agent_principal_id=a.principal_id AND status='active';
  IF matches<>1 OR current_matches<>1 THEN PERFORM core.fail_closed('permission_denied','unique verified agent installation required');END IF;
 END IF;
 acting:=COALESCE(install.agent_principal_id,a.principal_id);
 IF core.universal_policy_principal_deadline(a.tenant_id,acting,install.installation_id)<=clock_timestamp() THEN
  PERFORM core.fail_closed('permission_denied','acting principal membership revoked');END IF;
 IF kind='user' THEN usr:=a.principal_id;
 ELSE
  SELECT d.represented_user_principal_id,d.version INTO usr,delegation_version FROM core.universal_policy_delegations d
  JOIN core.memberships m ON m.tenant_id=d.tenant_id AND m.principal_id=d.represented_user_principal_id
  JOIN core.principals pr ON pr.principal_id=m.principal_id
  WHERE d.tenant_id=a.tenant_id AND d.execution_id=a.execution_id AND d.agent_id=install.definition_id
  AND d.active AND d.expires_at>clock_timestamp() AND pr.status='active' AND m.revoked_at IS NULL
  AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()) FOR SHARE OF d,m,pr;
  IF usr IS NULL AND EXISTS(SELECT 1 FROM core.universal_policy_delegations WHERE tenant_id=a.tenant_id AND execution_id=a.execution_id) THEN PERFORM core.fail_closed('permission_denied','represented user delegation unavailable');END IF;
  IF usr IS NOT NULL AND EXISTS(SELECT 1 FROM core.universal_policy_delegations WHERE tenant_id=a.tenant_id AND execution_id=a.execution_id AND actor_principal_id=represented_user_principal_id) THEN
   SELECT g.* INTO control FROM core.run_access_grants g JOIN core.executions e USING(tenant_id,run_id)
   WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id AND g.principal_id=usr AND g.revoked_at IS NULL AND 'run.grant'=ANY(g.permissions) FOR SHARE OF g;
   IF control.grant_id IS NULL THEN PERFORM core.fail_closed('permission_denied','represented user run controller revoked');END IF;
  END IF;
 END IF;
 SELECT * INTO t FROM core.universal_policy_targets WHERE tenant_id=a.tenant_id AND action_id=a.action_id;
 IF t.action_id IS NOT NULL THEN
  PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id) JOIN core.capability_grants g USING(tenant_id,principal_id)
  WHERE m.tenant_id=a.tenant_id AND pr.principal_id=t.producer_principal_id AND g.capability='universal.policy.target' AND g.scope='{}'::jsonb FOR SHARE OF pr,m,g;
 END IF;
 key:=COALESCE(encode(t.operation_key,'hex'),encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(a.provider,a.credential_account,a.operation,a.idempotency_key)),'UTF8')),'hex'));
 facts:=jsonb_build_object('actionId',a.action_id,'tenantId',a.tenant_id,'actorPrincipalId',acting,'agentId',install.definition_id,
  'representedUserPrincipalId',usr,'installationId',install.installation_id,'action','invoice.approve','operationKey',key,
  'target',jsonb_build_object('kind','action','id',a.action_id,'version',a.version::text),'payloadSha256',encode(a.input_sha256,'hex'));
 RETURN jsonb_build_object('subject',facts,'trustedTarget',t.action_id IS NOT NULL AND t.payload_sha256=a.input_sha256 AND t.producer_principal_id NOT IN(a.principal_id,acting) AND core.universal_policy_trusted_service(a.tenant_id,t.producer_principal_id,'universal.policy.target'),
  'factsRevision',encode(sha256(convert_to(core.rfc8785_jsonb((facts-'target')||jsonb_build_object('delegationVersion',delegation_version,'controlGrantId',control.grant_id,'controlGrantVersion',control.version,'targetVersion',t.target_version,'proposerPrincipalId',a.principal_id,'inputArtifactId',a.input_artifact_id,'inputAttachments',a.input_attachments)),'UTF8')),'hex'));
END $$;

CREATE OR REPLACE FUNCTION core.evaluate_universal_policy_action(a core.actions) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s jsonb;refs jsonb;public_refs jsonb:='[]';set_sha text;r jsonb;ev jsonb;
 evals jsonb:='[]';reviews jsonb:='[]';outcome text:='allow';decision uuid:=gen_random_uuid();operation uuid;
 expiry timestamptz;authority_deadline timestamptz;result jsonb;observed timestamptz:=clock_timestamp();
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
 -- Every authority has to cover the final transition, not just the instant
 -- when its own requirement was evaluated. All revocation rows remain locked.
 IF outcome='allow' THEN
  authority_deadline:=core.universal_policy_authority_deadline(a,s,refs,reviews);
  IF isfinite(authority_deadline) THEN expiry:=LEAST(expiry,authority_deadline);
  ELSIF authority_deadline='-infinity'::timestamptz THEN expiry:=LEAST(expiry,clock_timestamp());END IF;
  -- Infinity is internal only: public expiresAt is always finite or null.
  IF authority_deadline<=clock_timestamp() OR expiry IS NOT NULL AND expiry<=clock_timestamp() THEN
   outcome:='unavailable';END IF;
 END IF;
 SELECT operation_id INTO operation FROM core.universal_policy_operations WHERE tenant_id=a.tenant_id AND operation_key=decode(s#>>'{subject,operationKey}','hex');
 result:=jsonb_build_object('contractVersion','universal-policy.v1','operationId',COALESCE(operation,a.action_id),'decisionId',decision,'outcome',outcome,
  'applicability',CASE WHEN jsonb_array_length(refs)=0 THEN 'no_applicable_policy' ELSE 'policies' END,'subject',s->'subject',
  'policySet',jsonb_build_object('revision',set_sha,'sha256',set_sha,'requirements',public_refs),
  'factsRevision',s->>'factsRevision','evaluations',evals,'reviews',reviews,'evaluatedAt',observed,'expiresAt',expiry);
 INSERT INTO core.universal_policy_decisions(tenant_id,decision_id,action_id,facts_sha256,policy_set_sha256,payload)
 VALUES(a.tenant_id,decision,a.action_id,decode(s->>'factsRevision','hex'),decode(set_sha,'hex'),result);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.guard_universal_policy_action() RETURNS trigger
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
  IF NEW.lifecycle='approved' AND core.current_scope()='tenant' THEN
   -- The command's initial approver check precedes reservation contention. Check
   -- the same authority again and retain its rows through the protected effect.
   PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id)
    JOIN core.capability_grants g USING(tenant_id,principal_id)
    WHERE pr.principal_id=core.current_principal_id() AND pr.status='active'
     AND m.tenant_id=NEW.tenant_id AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
     AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
     AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey') AND g.capability='action.approve'
    FOR SHARE OF pr,m,g;
   IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','current action approver');END IF;
  END IF;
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

CREATE OR REPLACE FUNCTION core.recheck_reconciled_wait_work() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work record;
BEGIN
  IF OLD.lifecycle IN ('dispatching','unknown','reconciliation_required')
    AND NEW.lifecycle IN ('succeeded','failed','cancelled','rejected','retry_authorized') THEN
    FOR v_work IN SELECT DISTINCT work.work_item_id FROM core.work_items work
      JOIN core.wait_requirements requirement ON requirement.tenant_id=work.tenant_id
        AND requirement.predecessor_work_item_id=work.work_item_id
      WHERE work.tenant_id=NEW.tenant_id AND work.lifecycle='parked'
        AND requirement.continuation='pending'
        AND (work.case_id=NEW.case_id OR work.prior_execution_id=NEW.execution_id)
      ORDER BY work.work_item_id LOOP
      PERFORM core.continue_wait_work(NEW.tenant_id,v_work.work_item_id);
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
