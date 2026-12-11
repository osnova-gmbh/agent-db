-- Contention in the batched outbox: the batch commands find their rows by key instead of
-- scanning the caller's history, and settlement no longer waits for admission on the
-- caller's backlog counter.
--
-- 1. Key lookups.
--
-- Migration 260 matched the jobs, deliveries and messages of a batch to their rows with a
-- join on values read from the jsonb argument (o.job_id=(e->>'id')::uuid and the like).
-- core.message_outbound and core.external_message_bindings force row-level security, so
-- the planner must apply the policy before any condition built from non-leakproof
-- functions such as ->> and the uuid cast. Such a join condition can never become an index
-- key: each statement read every row the caller had ever written (the policy's tenant and
-- principal prefix of the primary key), then hash-joined or nested-loop-filtered the batch
-- against it. The UPDATE of a claim or settlement compared every row of the caller with
-- every row of the batch. The cost grew with retained history, not with the batch.
--
-- Each function now decodes the batch keys into arrays first and finds rows with
-- key = ANY(array) on the unique indexes: message_outbound(job_id), the primary key
-- (tenant_id,principal_id,delivery_id), the unique (tenant_id,principal_id,recipient_id,
-- message_id), the bindings' primary key and pg-boss's (name,id). An array parameter is
-- leakproof, so the index is used under row-level security and in a generic plan, and the
-- cost of a call follows the size of its batch. pg-boss jobs are found the same way.
--
-- The functions also pin the generic plan (plan_cache_mode=force_generic_plan). A key
-- lookup by array is the right plan for every batch size, but the plan cache compared it
-- with custom plans and planned the large statements again on every call: about 0.7 ms per
-- call, more than the lookups themselves at the batch sizes the dispatcher sends.
--
-- Results, statuses, fencing, locking order and capability checks are unchanged. A key
-- given twice in one batch matches its row once, where the join of 260 repeated the row
-- once per copy; the dispatcher never sends a key twice.
--
-- 2. Released obligations are counted apart from admitted ones.
--
-- In 260 the statement trigger added every admission to and subtracted every settlement
-- from one row per caller, core.message_caller_backlog. Admission locks that row for the
-- whole admit transaction, so the caller's settlement batch waited for the caller's
-- admission batch to commit and the other way round: once per batch, but with the small
-- batches of a closed loop the two took turns on the row about once per message. Under
-- load this was the largest wait of both commands.
--
-- The trigger now adds a caller's net increase (admissions) to message_caller_backlog as
-- before and a net decrease (settlement, expiry, reconciliation, purge of a pending
-- obligation) to the caller's row in the new core.message_caller_released. A caller's
-- pending count is backlog.pending - released.released. Admission still locks the backlog
-- row, so admissions of one caller stay serialized and the bound stays exact for them; it
-- reads the released row without a lock. A settlement that has not committed yet is not
-- counted as released, so admission sees at most the true pending count: it may refuse a
-- message a moment early, never admit past the bound. Settlement locks only the released
-- row and no longer waits for admission. Both counters only grow, so they are bigint.

ALTER TABLE core.message_caller_backlog ALTER COLUMN pending TYPE bigint;
CREATE TABLE core.message_caller_released (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 released bigint NOT NULL DEFAULT 0 CHECK(released>=0),
 PRIMARY KEY(tenant_id,principal_id)
);
ALTER TABLE core.message_caller_released OWNER TO agentdb_owner;
REVOKE ALL ON core.message_caller_released FROM PUBLIC;
SELECT core.apply_forced_rls('core.message_caller_released');
CREATE POLICY message_caller_released_scope ON core.message_caller_released
 USING(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()))
 WITH CHECK(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()));

-- Net pending change per caller for one statement: an increase goes to the backlog row,
-- a decrease to the released row. Rows of another caller are not visible under row-level
-- security, so a change to them fails instead of being lost. A caller can never have
-- released more than it admitted; a decrease beyond that fails as 260's CHECK did.
CREATE OR REPLACE FUNCTION core.count_message_backlog() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE overdrawn integer;
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   SELECT tenant_id,principal_id,count(*) FROM message_backlog_new
   WHERE outcome='pending' GROUP BY 1,2
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending;
  RETURN NULL;
 END IF;
 IF TG_OP='UPDATE' THEN
  WITH d AS MATERIALIZED (SELECT tenant_id,principal_id,sum(delta) AS delta FROM (
     SELECT tenant_id,principal_id,1 AS delta FROM message_backlog_new WHERE outcome='pending'
     UNION ALL
     SELECT tenant_id,principal_id,-1 FROM message_backlog_old WHERE outcome='pending') x
    GROUP BY 1,2 HAVING sum(delta)<>0),
   up AS (INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
    SELECT tenant_id,principal_id,delta FROM d WHERE delta>0
    ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending
    RETURNING 1),
   down AS (INSERT INTO core.message_caller_released AS r(tenant_id,principal_id,released)
    SELECT tenant_id,principal_id,-delta FROM d WHERE delta<0
    ON CONFLICT(tenant_id,principal_id) DO UPDATE SET released=r.released+EXCLUDED.released
    RETURNING r.tenant_id,r.principal_id,r.released)
  SELECT count(*) INTO overdrawn FROM down LEFT JOIN core.message_caller_backlog b
   ON b.tenant_id=down.tenant_id AND b.principal_id=down.principal_id
   WHERE down.released>coalesce(b.pending,0);
 ELSE
  WITH down AS (INSERT INTO core.message_caller_released AS r(tenant_id,principal_id,released)
    SELECT tenant_id,principal_id,count(*) FROM message_backlog_old
    WHERE outcome='pending' GROUP BY 1,2
    ON CONFLICT(tenant_id,principal_id) DO UPDATE SET released=r.released+EXCLUDED.released
    RETURNING r.tenant_id,r.principal_id,r.released)
  SELECT count(*) INTO overdrawn FROM down LEFT JOIN core.message_caller_backlog b
   ON b.tenant_id=down.tenant_id AND b.principal_id=down.principal_id
   WHERE down.released>coalesce(b.pending,0);
 END IF;
 IF overdrawn>0 THEN PERFORM core.fail_closed('invalid_transition','message backlog released more than admitted'); END IF;
 RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION core.admit_message_batch(p_batch jsonb,p_max_pending integer,p_max_ttl integer)
RETURNS TABLE(ord integer,status text,reason text,delivery_id uuid,job_id uuid,task_id uuid,
 context_id text,outcome text,receipt jsonb,traceparent text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_generic_plan AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; retention integer; room integer; v_now timestamptz; r text;
 recipients text[]; messages text[]; admitted bigint;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF jsonb_typeof(p_batch) IS DISTINCT FROM 'object' OR jsonb_typeof(p_batch->'messages') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_batch->'messages') NOT BETWEEN 1 AND 1000 THEN
  PERFORM core.fail_closed('validation_failed','message batch'); END IF;
 IF p_max_pending IS NULL OR p_max_pending<1 OR p_max_ttl IS NULL OR p_max_ttl<1 THEN
  PERFORM core.fail_closed('validation_failed','message batch limits'); END IF;
 IF jsonb_typeof(p_batch->'retentionSeconds') IS DISTINCT FROM 'number'
  OR (p_batch->>'retentionSeconds')::numeric<>trunc((p_batch->>'retentionSeconds')::numeric)
  OR (p_batch->>'retentionSeconds')::numeric NOT BETWEEN p_max_ttl AND 2147483647 THEN
  PERFORM core.fail_closed('validation_failed','retention must cover retry horizon'); END IF;
 retention:=(p_batch->>'retentionSeconds')::integer;
 q:='agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex');
 FOR r IN SELECT DISTINCT e->>'recipientId' FROM jsonb_array_elements(p_batch->'messages') e
  WHERE jsonb_typeof(e->'recipientId')='string' AND length(e->>'recipientId') BETWEEN 1 AND 256 LOOP
  PERFORM core.require_message_capability(r,'send');
  PERFORM core.require_message_capability(r,'read');
 END LOOP;
 -- Lookup keys of the stored-message check; malformed entries are judged below as before.
 SELECT coalesce(array_agg(DISTINCT e->>'recipientId'),'{}'),coalesce(array_agg(DISTINCT e->>'messageId'),'{}')
  INTO recipients,messages FROM jsonb_array_elements(p_batch->'messages') e
  WHERE jsonb_typeof(e->'recipientId')='string' AND jsonb_typeof(e->'messageId')='string';
 -- The backlog row serializes this caller's admissions; the released row is read without
 -- a lock, in a statement after the lock, so every settlement committed by then counts.
 SELECT b.pending INTO admitted FROM core.message_caller_backlog b
  WHERE b.tenant_id=t AND b.principal_id=p FOR UPDATE;
 IF NOT FOUND THEN
  INSERT INTO core.message_caller_backlog(tenant_id,principal_id,pending) VALUES(t,p,0)
   ON CONFLICT DO NOTHING;
  SELECT b.pending INTO admitted FROM core.message_caller_backlog b
   WHERE b.tenant_id=t AND b.principal_id=p FOR UPDATE;
 END IF;
 room:=greatest(0,least(p_max_pending::bigint,p_max_pending-admitted+coalesce((SELECT r.released
  FROM core.message_caller_released r WHERE r.tenant_id=t AND r.principal_id=p),0)))::integer;
 v_now:=clock_timestamp();
 RETURN QUERY
 WITH raw AS (
  SELECT i.n::integer AS ord,i.e FROM jsonb_array_elements(p_batch->'messages') WITH ORDINALITY i(e,n)
 ), parsed AS (
  SELECT raw.ord,raw.e->>'recipientId' AS recipient_id,raw.e->>'messageId' AS message_id,
   raw.e->'intent' AS intent,raw.e->>'destinationId' AS destination_id,
   raw.e->>'traceparent' AS trace,raw.e->>'contextId' AS context_id,
   CASE
    WHEN jsonb_typeof(raw.e) IS DISTINCT FROM 'object' THEN 'message batch entry'
    WHEN jsonb_typeof(raw.e->'recipientId') IS DISTINCT FROM 'string'
     OR length(raw.e->>'recipientId') NOT BETWEEN 1 AND 256 THEN 'recipientId'
    WHEN jsonb_typeof(raw.e->'messageId') IS DISTINCT FROM 'string'
     OR length(raw.e->>'messageId') NOT BETWEEN 1 AND 256 THEN 'messageId'
    WHEN jsonb_typeof(raw.e->'intent') IS DISTINCT FROM 'object'
     OR octet_length((raw.e->'intent')::text)>262144 THEN 'intent'
    WHEN jsonb_typeof(raw.e->'sha256') IS DISTINCT FROM 'string'
     OR (raw.e->>'sha256') !~ '^[0-9a-f]{64}$' THEN 'sha256'
    WHEN jsonb_typeof(raw.e->'destinationId') IS DISTINCT FROM 'string'
     OR (raw.e->>'destinationId') !~ '^[a-f0-9]{64}$' THEN 'outbound destination fingerprint required'
    WHEN raw.e ? 'traceparent' AND (jsonb_typeof(raw.e->'traceparent') IS DISTINCT FROM 'string'
     OR (raw.e->>'traceparent') !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$') THEN 'message trace context'
    WHEN raw.e ? 'contextId' AND (jsonb_typeof(raw.e->'contextId') IS DISTINCT FROM 'string'
     OR length(raw.e->>'contextId') NOT BETWEEN 1 AND 256) THEN 'contextId'
    WHEN jsonb_typeof(raw.e->'expiresAt') IS DISTINCT FROM 'string'
     OR NOT pg_input_is_valid(raw.e->>'expiresAt','timestamptz') THEN 'outbound expiry'
   END AS invalid
  FROM raw
 ), valid AS (
  SELECT x.ord,x.recipient_id,x.message_id,x.intent,x.destination_id,x.trace,x.context_id,
   decode(raw.e->>'sha256','hex') AS hash,(raw.e->>'expiresAt')::timestamptz AS expires_at,
   min(x.ord) OVER (PARTITION BY x.recipient_id,x.message_id) AS first_ord
  FROM parsed x JOIN raw ON raw.ord=x.ord WHERE x.invalid IS NULL
 ), found AS MATERIALIZED (
  -- By the unique (tenant_id,principal_id,recipient_id,message_id) keys, never by a scan.
  SELECT o.recipient_id,o.message_id,o.delivery_id,o.job_id,o.intent_sha256,o.destination_id,
   o.outcome,o.receipt,o.traceparent
  FROM core.message_outbound o
  WHERE o.tenant_id=t AND o.principal_id=p AND o.recipient_id=ANY(recipients) AND o.message_id=ANY(messages)
 ), found_bindings AS MATERIALIZED (
  SELECT b.recipient_id,b.message_id,b.task_id,b.context_id FROM core.external_message_bindings b
  WHERE b.tenant_id=t AND b.principal_id=p AND b.recipient_id=ANY(recipients) AND b.message_id=ANY(messages)
 ), stored AS (
  SELECT v.ord,o.delivery_id,o.job_id,o.intent_sha256,o.destination_id,o.outcome,o.receipt,
   o.traceparent,b.task_id,b.context_id
  FROM valid v JOIN found o ON o.recipient_id=v.recipient_id AND o.message_id=v.message_id
  LEFT JOIN found_bindings b ON b.recipient_id=o.recipient_id AND b.message_id=o.message_id
 ), judged AS (
  SELECT v.ord,
   CASE
    WHEN s.ord IS NOT NULL AND s.destination_id IS DISTINCT FROM v.destination_id THEN 'conflict:outbound destination changed'
    WHEN s.ord IS NOT NULL AND s.intent_sha256<>v.hash THEN 'conflict:outbound message changed'
    WHEN s.ord IS NOT NULL THEN 'replay'
    WHEN v.ord<>v.first_ord THEN 'duplicate'
    WHEN v.expires_at<=v_now OR v.expires_at>v_now+p_max_ttl*interval '1 second' THEN 'invalid:outbound expiry'
    ELSE 'new'
   END AS verdict
  FROM valid v LEFT JOIN stored s ON s.ord=v.ord
 ), ranked AS (
  SELECT j.ord,j.verdict,
   CASE WHEN j.verdict='new' THEN row_number() OVER (PARTITION BY j.verdict='new' ORDER BY j.ord) END AS place
  FROM judged j
 ), admitted AS (
  SELECT v.ord,v.recipient_id,v.message_id,v.intent,v.hash,v.expires_at,v.destination_id,v.trace,
   gen_random_uuid() AS delivery_id,gen_random_uuid() AS job_id,gen_random_uuid() AS task_id,
   coalesce(v.context_id,gen_random_uuid()::text) AS context_id
  FROM ranked k JOIN valid v ON v.ord=k.ord WHERE k.verdict='new' AND k.place<=room
 ), inserted AS (
  INSERT INTO core.message_outbound(tenant_id,principal_id,delivery_id,recipient_id,message_id,
   intent,intent_sha256,queue_name,job_id,expires_at,retain_until,destination_id,traceparent)
  SELECT t,p,a.delivery_id,a.recipient_id,a.message_id,a.intent,a.hash,q,a.job_id,a.expires_at,
   v_now+retention*interval '1 second',a.destination_id,a.trace FROM admitted a
  RETURNING 1
 ), bound AS (
  INSERT INTO core.external_message_bindings(tenant_id,principal_id,recipient_id,message_id,
   task_id,context_id,delivery_id)
  SELECT t,p,a.recipient_id,a.message_id,a.task_id,a.context_id,a.delivery_id FROM admitted a
  RETURNING 1
 ), rebound AS (
  -- A stored obligation whose binding the retention purge already removed gets a new one.
  INSERT INTO core.external_message_bindings(tenant_id,principal_id,recipient_id,message_id,
   task_id,context_id,delivery_id)
  SELECT t,p,v.recipient_id,v.message_id,gen_random_uuid(),coalesce(v.context_id,gen_random_uuid()::text),s.delivery_id
  FROM ranked k JOIN valid v ON v.ord=k.ord JOIN stored s ON s.ord=k.ord
  WHERE k.verdict='replay' AND s.task_id IS NULL AND v.ord=v.first_ord
  RETURNING recipient_id,message_id,task_id,context_id
 ), resolved AS (
  -- A later duplicate inside the batch takes the decision of its first occurrence.
  SELECT v.ord,
   CASE
    WHEN k.verdict<>'duplicate' THEN k.verdict
    WHEN fv.destination_id IS DISTINCT FROM v.destination_id THEN 'conflict:outbound destination changed'
    WHEN fv.hash<>v.hash THEN 'conflict:outbound message changed'
    WHEN fk.verdict='new' AND fk.place<=room THEN 'replay'
    WHEN fk.verdict='new' THEN 'overloaded'
    ELSE fk.verdict
   END AS verdict,
   CASE WHEN k.verdict='duplicate' THEN v.first_ord ELSE v.ord END AS source
  FROM ranked k JOIN valid v ON v.ord=k.ord
  JOIN valid fv ON fv.ord=v.first_ord JOIN ranked fk ON fk.ord=v.first_ord
 )
 SELECT x.ord,
  CASE
   WHEN x.invalid IS NOT NULL THEN 'invalid'
   WHEN z.verdict='new' AND k.place<=room THEN 'accepted'
   WHEN z.verdict='new' THEN 'overloaded'
   ELSE split_part(z.verdict,':',1)
  END,
  CASE
   WHEN x.invalid IS NOT NULL THEN x.invalid
   WHEN z.verdict LIKE '%:%' THEN substr(z.verdict,strpos(z.verdict,':')+1)
   WHEN z.verdict='new' AND k.place>room OR z.verdict='overloaded' THEN 'outbound backlog'
  END,
  coalesce(a.delivery_id,s.delivery_id),coalesce(a.job_id,s.job_id),
  coalesce(a.task_id,s.task_id,rb.task_id),coalesce(a.context_id,s.context_id,rb.context_id),
  CASE WHEN a.ord IS NOT NULL THEN 'pending' ELSE s.outcome END,
  s.receipt,coalesce(a.trace,s.traceparent)
 FROM parsed x
 LEFT JOIN valid v ON v.ord=x.ord
 LEFT JOIN resolved z ON z.ord=x.ord
 LEFT JOIN ranked k ON k.ord=x.ord
 LEFT JOIN admitted a ON a.ord=z.source AND z.verdict IN('new','replay')
 LEFT JOIN stored s ON s.ord=z.source AND z.verdict='replay'
 LEFT JOIN rebound rb ON rb.recipient_id=v.recipient_id AND rb.message_id=v.message_id
  AND z.verdict='replay'
 ORDER BY x.ord;
END; $$;

-- Claim: the jobs of the batch, their pg-boss rows and their obligations, all by job id.
CREATE OR REPLACE FUNCTION core.claim_message_batch(p_claim jsonb)
RETURNS TABLE(job_id uuid,status text,delivery_id uuid,recipient_id text,message_id text,
 intent jsonb,receipt jsonb,traceparent text,prior_attempt boolean,expires_at timestamptz,
 deadline timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_generic_plan AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; v_now timestamptz; r text; allowed text[]:='{}'; ids uuid[];
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF jsonb_typeof(p_claim) IS DISTINCT FROM 'object' OR jsonb_typeof(p_claim->'jobs') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_claim->'jobs') NOT BETWEEN 1 AND 1000
  OR jsonb_typeof(p_claim->'destinations') IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_claim->'jobs') e
   WHERE jsonb_typeof(e->'id') IS DISTINCT FROM 'string' OR NOT pg_input_is_valid(e->>'id','uuid')
    OR jsonb_typeof(e->'retryCount') IS DISTINCT FROM 'number'
    OR NOT pg_input_is_valid(e->>'retryCount','integer')) THEN
  PERFORM core.fail_closed('validation_failed','message claim batch'); END IF;
 q:='agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex');
 ids:=ARRAY(SELECT DISTINCT (e->>'id')::uuid FROM jsonb_array_elements(p_claim->'jobs') e);
 -- Capability once per distinct recipient; a refusal marks only that recipient's rows.
 FOR r IN SELECT DISTINCT o.recipient_id FROM core.message_outbound o
  WHERE o.job_id=ANY(ids) AND o.tenant_id=t AND o.principal_id=p AND o.queue_name=q LOOP
  BEGIN
   PERFORM core.require_message_capability(r,'send');
   allowed:=allowed||r;
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'permission_denied' THEN RAISE; END IF;
  END;
 END LOOP;
 v_now:=clock_timestamp();
 RETURN QUERY
 WITH input AS (
  SELECT (e->>'id')::uuid AS id,(e->>'retryCount')::integer AS retry,i.n AS ord
  FROM jsonb_array_elements(p_claim->'jobs') WITH ORDINALITY i(e,n)
 ), jobs AS (
  SELECT j.id,j.retry_count,j.state::text AS state,
   least(j.started_on+j.expire_seconds*interval '1 second',
    CASE WHEN j.heartbeat_seconds IS NULL THEN NULL
     ELSE j.heartbeat_on+j.heartbeat_seconds*interval '1 second' END) AS deadline
  FROM pgboss.job j WHERE j.name=q AND j.id=ANY(ids) FOR UPDATE OF j
 ), rows AS (
  SELECT o.* FROM core.message_outbound o
  WHERE o.job_id=ANY(ids) AND o.tenant_id=t AND o.principal_id=p AND o.queue_name=q FOR UPDATE OF o
 ), decided AS (
  SELECT i.ord,i.id,o.delivery_id,o.recipient_id,o.message_id,o.intent,o.receipt,o.traceparent,
   o.attempted,o.expires_at,jb.deadline,
   CASE
    WHEN jb.id IS NULL OR jb.state<>'active' OR jb.retry_count<>i.retry OR jb.deadline IS NULL
     OR v_now>=jb.deadline THEN 'stale'
    WHEN o.delivery_id IS NULL THEN 'missing'
    WHEN o.outcome<>'pending' THEN 'settled'
    WHEN o.expires_at<=v_now THEN CASE WHEN o.attempted THEN 'uncertain' ELSE 'expired' END
    WHEN NOT o.recipient_id=ANY(allowed) THEN 'denied'
    WHEN o.destination_id IS NULL
     OR o.destination_id IS DISTINCT FROM p_claim->'destinations'->>o.recipient_id THEN 'unpinned'
    ELSE 'claimed'
   END AS status
  FROM input i LEFT JOIN jobs jb ON jb.id=i.id LEFT JOIN rows o ON o.job_id=i.id
 ), changed AS (
  UPDATE core.message_outbound o SET
   attempted=CASE WHEN d.status='claimed' THEN true ELSE o.attempted END,
   outcome=CASE WHEN d.status IN('expired','uncertain') THEN d.status ELSE o.outcome END
  FROM decided d WHERE d.status IN('claimed','expired','uncertain')
   AND o.job_id=ANY(ids) AND o.tenant_id=t AND o.principal_id=p AND o.delivery_id=d.delivery_id
  RETURNING 1
 )
 SELECT d.id,d.status,d.delivery_id,
  CASE WHEN d.status='stale' THEN NULL ELSE d.recipient_id END,
  CASE WHEN d.status='stale' THEN NULL ELSE d.message_id END,
  CASE WHEN d.status='claimed' THEN d.intent END,
  CASE WHEN d.status='claimed' THEN d.receipt END,
  CASE WHEN d.status='stale' THEN NULL ELSE d.traceparent END,
  CASE WHEN d.status='stale' THEN NULL ELSE d.attempted END,
  CASE WHEN d.status='stale' THEN NULL ELSE d.expires_at END,
  d.deadline
 FROM decided d ORDER BY d.ord;
END; $$;

-- Settle: obligations by delivery id, pg-boss rows by job id.
CREATE OR REPLACE FUNCTION core.settle_message_batch(p_settle jsonb)
RETURNS TABLE(delivery_id uuid,job_id uuid,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_generic_plan AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; v_now timestamptz; deliveries uuid[]; jobs_ids uuid[];
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF jsonb_typeof(p_settle) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_settle->'settlements') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_settle->'settlements') NOT BETWEEN 1 AND 1000
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_settle->'settlements') e
   WHERE jsonb_typeof(e->'deliveryId') IS DISTINCT FROM 'string' OR NOT pg_input_is_valid(e->>'deliveryId','uuid')
    OR jsonb_typeof(e->'jobId') IS DISTINCT FROM 'string' OR NOT pg_input_is_valid(e->>'jobId','uuid')
    OR jsonb_typeof(e->'retryCount') IS DISTINCT FROM 'number'
    OR NOT pg_input_is_valid(e->>'retryCount','integer')
    OR (e->>'outcome') IS NULL OR (e->>'outcome') NOT IN('accepted','rejected','uncertain','retry','poll')
    OR (e ? 'receipt' AND jsonb_typeof(e->'receipt') NOT IN('object','null'))) THEN
  PERFORM core.fail_closed('validation_failed','message settle batch'); END IF;
 IF (SELECT count(DISTINCT e->>'deliveryId')<>count(*) FROM jsonb_array_elements(p_settle->'settlements') e) THEN
  PERFORM core.fail_closed('validation_failed','message settle batch'); END IF;
 q:='agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex');
 deliveries:=ARRAY(SELECT (e->>'deliveryId')::uuid FROM jsonb_array_elements(p_settle->'settlements') e);
 jobs_ids:=ARRAY(SELECT DISTINCT (e->>'jobId')::uuid FROM jsonb_array_elements(p_settle->'settlements') e);
 v_now:=clock_timestamp();
 RETURN QUERY
 WITH input AS (
  SELECT (e->>'deliveryId')::uuid AS delivery,(e->>'jobId')::uuid AS job,
   (e->>'retryCount')::integer AS retry,e->>'outcome' AS wanted,
   CASE WHEN jsonb_typeof(e->'receipt')='object' THEN e->'receipt' END AS new_receipt,i.n AS ord
  FROM jsonb_array_elements(p_settle->'settlements') WITH ORDINALITY i(e,n)
 ), jobs AS (
  SELECT j.id,j.retry_count,j.state::text AS state,
   least(j.started_on+j.expire_seconds*interval '1 second',
    CASE WHEN j.heartbeat_seconds IS NULL THEN NULL
     ELSE j.heartbeat_on+j.heartbeat_seconds*interval '1 second' END) AS deadline
  FROM pgboss.job j WHERE j.name=q AND j.id=ANY(jobs_ids) FOR UPDATE OF j
 ), rows AS (
  SELECT o.delivery_id,o.job_id,o.outcome,o.expires_at FROM core.message_outbound o
  WHERE o.tenant_id=t AND o.principal_id=p AND o.delivery_id=ANY(deliveries) AND o.queue_name=q
  FOR UPDATE OF o
 ), decided AS (
  SELECT i.ord,i.delivery,i.job,i.new_receipt,
   CASE
    WHEN o.delivery_id IS NULL OR o.outcome<>'pending' OR o.job_id<>i.job OR jb.id IS NULL
     OR jb.state<>'active' OR jb.retry_count<>i.retry OR jb.deadline IS NULL
     OR v_now>=jb.deadline THEN 'stale'
    WHEN i.wanted IN('retry','poll') AND o.expires_at<=v_now THEN 'uncertain'
    ELSE i.wanted
   END AS status
  FROM input i LEFT JOIN rows o ON o.delivery_id=i.delivery LEFT JOIN jobs jb ON jb.id=i.job
 ), changed AS (
  UPDATE core.message_outbound o SET outcome=d.status,receipt=coalesce(d.new_receipt,o.receipt)
  FROM decided d WHERE d.status IN('accepted','rejected','uncertain')
   AND o.tenant_id=t AND o.principal_id=p AND o.delivery_id=ANY(deliveries) AND o.delivery_id=d.delivery
  RETURNING 1
 )
 SELECT d.delivery,d.job,d.status FROM decided d ORDER BY d.ord;
END; $$;
