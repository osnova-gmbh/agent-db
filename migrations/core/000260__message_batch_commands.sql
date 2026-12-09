-- Batched outbox commands for external agent messaging.
--
-- Admission, claim and settlement of external messages each take one statement per
-- caller batch instead of a round trip per message. The per-message commands of
-- migrations 224-229 stay unchanged and keep working beside these.
--
-- core.message_caller_backlog keeps each caller's count of pending obligations, so a
-- batch locks one row instead of taking an advisory lock and counting retained rows.
-- A statement-level trigger on core.message_outbound applies the net pending change
-- per caller once per statement, so every existing writer (settle_message_delivery,
-- reconcile_message_outcome, the retention purges) keeps the counter exact unedited.
-- Transition tables cannot be combined with a column list, so the update trigger fires
-- for every update and changes the counter only when the pending count moved.
--
-- The backlog policy reads the caller once per statement (the migration 250 form).
-- Migration 250 adds the two readers; they are created here only when it has not run.
DO $$
BEGIN
 IF to_regprocedure('core.message_owner_tenant()') IS NULL THEN
  EXECUTE $f$CREATE FUNCTION core.message_owner_tenant() RETURNS uuid
   LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
   AS 'SELECT core.current_tenant_id()'$f$;
  ALTER FUNCTION core.message_owner_tenant() OWNER TO agentdb_owner;
  REVOKE ALL ON FUNCTION core.message_owner_tenant() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION core.message_owner_tenant() TO agentdb_api,agentdb_queue_api;
 END IF;
 IF to_regprocedure('core.message_owner_principal()') IS NULL THEN
  EXECUTE $f$CREATE FUNCTION core.message_owner_principal() RETURNS uuid
   LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
   AS 'SELECT core.current_principal_id()'$f$;
  ALTER FUNCTION core.message_owner_principal() OWNER TO agentdb_owner;
  REVOKE ALL ON FUNCTION core.message_owner_principal() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION core.message_owner_principal() TO agentdb_api,agentdb_queue_api;
 END IF;
END $$;

CREATE TABLE core.message_caller_backlog (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 pending integer NOT NULL DEFAULT 0 CHECK(pending>=0),
 PRIMARY KEY(tenant_id,principal_id)
);
ALTER TABLE core.message_caller_backlog OWNER TO agentdb_owner;
REVOKE ALL ON core.message_caller_backlog FROM PUBLIC;

-- Net pending change per caller for one statement. The row of another caller is not
-- visible under row-level security, so a change to it fails instead of being lost.
-- A negative change for a caller without a row violates the CHECK and fails as well.
CREATE FUNCTION core.count_message_backlog() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  WITH d AS (SELECT n.tenant_id,n.principal_id,count(*)::integer AS delta
    FROM message_backlog_new n WHERE n.outcome='pending' GROUP BY 1,2),
   u AS (UPDATE core.message_caller_backlog b SET pending=b.pending+d.delta FROM d
    WHERE b.tenant_id=d.tenant_id AND b.principal_id=d.principal_id
    RETURNING b.tenant_id,b.principal_id)
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   SELECT d.tenant_id,d.principal_id,d.delta FROM d WHERE NOT EXISTS(SELECT 1 FROM u
    WHERE u.tenant_id=d.tenant_id AND u.principal_id=d.principal_id)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending;
 ELSIF TG_OP='UPDATE' THEN
  WITH d AS (SELECT x.tenant_id,x.principal_id,sum(x.delta)::integer AS delta FROM (
     SELECT n.tenant_id,n.principal_id,1 AS delta FROM message_backlog_new n WHERE n.outcome='pending'
     UNION ALL
     SELECT o.tenant_id,o.principal_id,-1 FROM message_backlog_old o WHERE o.outcome='pending') x
    GROUP BY 1,2 HAVING sum(x.delta)<>0),
   u AS (UPDATE core.message_caller_backlog b SET pending=b.pending+d.delta FROM d
    WHERE b.tenant_id=d.tenant_id AND b.principal_id=d.principal_id
    RETURNING b.tenant_id,b.principal_id)
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   SELECT d.tenant_id,d.principal_id,d.delta FROM d WHERE NOT EXISTS(SELECT 1 FROM u
    WHERE u.tenant_id=d.tenant_id AND u.principal_id=d.principal_id)
   ON CONFLICT(tenant_id,principal_id) DO UPDATE SET pending=b.pending+EXCLUDED.pending;
 ELSE
  WITH d AS (SELECT o.tenant_id,o.principal_id,-count(*)::integer AS delta
    FROM message_backlog_old o WHERE o.outcome='pending' GROUP BY 1,2),
   u AS (UPDATE core.message_caller_backlog b SET pending=b.pending+d.delta FROM d
    WHERE b.tenant_id=d.tenant_id AND b.principal_id=d.principal_id
    RETURNING b.tenant_id,b.principal_id)
  INSERT INTO core.message_caller_backlog AS b(tenant_id,principal_id,pending)
   SELECT d.tenant_id,d.principal_id,d.delta FROM d WHERE NOT EXISTS(SELECT 1 FROM u
    WHERE u.tenant_id=d.tenant_id AND u.principal_id=d.principal_id);
 END IF;
 RETURN NULL;
END; $$;
ALTER FUNCTION core.count_message_backlog() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.count_message_backlog() FROM PUBLIC;

-- The table owner reads every caller's pending rows once, under the exclusive lock this
-- statement takes, so no admission can commit between the backfill and the triggers.
ALTER TABLE core.message_outbound NO FORCE ROW LEVEL SECURITY;
CREATE TRIGGER message_backlog_insert AFTER INSERT ON core.message_outbound
 REFERENCING NEW TABLE AS message_backlog_new
 FOR EACH STATEMENT EXECUTE FUNCTION core.count_message_backlog();
CREATE TRIGGER message_backlog_update AFTER UPDATE ON core.message_outbound
 REFERENCING OLD TABLE AS message_backlog_old NEW TABLE AS message_backlog_new
 FOR EACH STATEMENT EXECUTE FUNCTION core.count_message_backlog();
CREATE TRIGGER message_backlog_delete AFTER DELETE ON core.message_outbound
 REFERENCING OLD TABLE AS message_backlog_old
 FOR EACH STATEMENT EXECUTE FUNCTION core.count_message_backlog();
INSERT INTO core.message_caller_backlog(tenant_id,principal_id,pending)
 SELECT tenant_id,principal_id,count(*)::integer FROM core.message_outbound
 WHERE outcome='pending' GROUP BY tenant_id,principal_id;
ALTER TABLE core.message_outbound FORCE ROW LEVEL SECURITY;

SELECT core.apply_forced_rls('core.message_caller_backlog');
CREATE POLICY message_caller_backlog_scope ON core.message_caller_backlog
 USING(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()))
 WITH CHECK(tenant_id=(SELECT core.message_owner_tenant()) AND principal_id=(SELECT core.message_owner_principal()));

-- Admit one caller batch of external messages.
--
-- p_batch: {"retentionSeconds": n, "messages": [{"recipientId", "messageId", "intent",
--  "sha256" (hex of the RFC 8785 intent), "expiresAt", "destinationId", "traceparent"?,
--  "contextId"?}]}. Returns one row per message in input order. status:
--  accepted   a new obligation and binding; outcome 'pending'.
--  replay     the stored obligation of the same message id and content.
--  conflict   the message id is stored with other content or another destination.
--  invalid    malformed, or a new message whose expiry is past or beyond p_max_ttl
--             seconds by the database clock.
--  overloaded the caller's backlog has no room left for a new message.
-- The caller's backlog row is locked once; a batch inserts at most the remaining room,
-- in input order. A later duplicate inside the batch replays or conflicts with the first.
-- A recipient without send and read capability fails the whole batch.
CREATE FUNCTION core.admit_message_batch(p_batch jsonb,p_max_pending integer,p_max_ttl integer)
RETURNS TABLE(ord integer,status text,reason text,delivery_id uuid,job_id uuid,task_id uuid,
 context_id text,outcome text,receipt jsonb,traceparent text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; retention integer; room integer; v_now timestamptz; r text;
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
 SELECT p_max_pending-b.pending INTO room FROM core.message_caller_backlog b
  WHERE b.tenant_id=t AND b.principal_id=p FOR UPDATE;
 IF NOT FOUND THEN
  INSERT INTO core.message_caller_backlog(tenant_id,principal_id,pending) VALUES(t,p,0)
   ON CONFLICT DO NOTHING;
  SELECT p_max_pending-b.pending INTO room FROM core.message_caller_backlog b
   WHERE b.tenant_id=t AND b.principal_id=p FOR UPDATE;
 END IF;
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
 ), stored AS (
  SELECT v.ord,o.delivery_id,o.job_id,o.intent_sha256,o.destination_id,o.outcome,o.receipt,
   o.traceparent,b.task_id,b.context_id
  FROM valid v JOIN core.message_outbound o ON o.tenant_id=t AND o.principal_id=p
   AND o.recipient_id=v.recipient_id AND o.message_id=v.message_id
  LEFT JOIN core.external_message_bindings b ON b.tenant_id=o.tenant_id
   AND b.principal_id=o.principal_id AND b.recipient_id=o.recipient_id AND b.message_id=o.message_id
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

-- Claim the obligations of jobs this transaction fetched from the caller's queue.
--
-- p_claim: {"jobs": [{"id", "retryCount"}], "destinations": {recipientId: fingerprint}}.
-- A job is live while pg-boss holds it active at the fetched retry count and before
-- started_on + expire_seconds (and its heartbeat deadline). Returns one row per job:
--  claimed    marked attempted before any I/O; prior_attempt is the earlier mark.
--  expired    past its expiry by the database clock and never attempted: settled expired.
--  uncertain  past its expiry after an attempt: settled uncertain.
--  settled    already settled; the job only needs completing.
--  missing    the job carries no obligation of this caller.
--  denied     the caller lost send capability for the recipient; nothing changes.
--  unpinned   the enrolled destination differs or the row has none; nothing changes.
--  stale      the job is not live at that retry count; nothing changes.
CREATE FUNCTION core.claim_message_batch(p_claim jsonb)
RETURNS TABLE(job_id uuid,status text,delivery_id uuid,recipient_id text,message_id text,
 intent jsonb,receipt jsonb,traceparent text,prior_attempt boolean,expires_at timestamptz,
 deadline timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; v_now timestamptz; r text; allowed text[]:='{}';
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
 -- Capability once per distinct recipient; a refusal marks only that recipient's rows.
 FOR r IN SELECT DISTINCT o.recipient_id FROM core.message_outbound o
  JOIN jsonb_array_elements(p_claim->'jobs') e ON o.job_id=(e->>'id')::uuid
  WHERE o.tenant_id=t AND o.principal_id=p AND o.queue_name=q LOOP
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
  FROM pgboss.job j JOIN input i ON j.name=q AND j.id=i.id FOR UPDATE OF j
 ), rows AS (
  SELECT o.* FROM core.message_outbound o JOIN input i ON o.job_id=i.id
  WHERE o.tenant_id=t AND o.principal_id=p AND o.queue_name=q FOR UPDATE OF o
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
   AND o.tenant_id=t AND o.principal_id=p AND o.delivery_id=d.delivery_id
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

-- Settle claimed attempts of the caller's queue.
--
-- p_settle: {"settlements": [{"deliveryId", "jobId", "retryCount", "outcome", "receipt"?}]}
-- with outcome accepted, rejected, uncertain, retry or poll. Each row is fenced like
-- core.settle_message_delivery: pending, bound to that job, which pg-boss holds active at
-- that retry count before its deadline. Returns one row per settlement: the outcome
-- written (accepted, rejected, uncertain), retry or poll (nothing written; the caller fails
-- the job, or schedules the follow-up through core.poll_message_delivery), or stale.
-- A retry or poll past expiry by the database clock settles uncertain instead.
CREATE FUNCTION core.settle_message_batch(p_settle jsonb)
RETURNS TABLE(delivery_id uuid,job_id uuid,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
 q text; v_now timestamptz;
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
  FROM pgboss.job j JOIN input i ON j.name=q AND j.id=i.job FOR UPDATE OF j
 ), rows AS (
  SELECT o.delivery_id,o.job_id,o.outcome,o.expires_at FROM core.message_outbound o
  JOIN input i ON o.delivery_id=i.delivery
  WHERE o.tenant_id=t AND o.principal_id=p AND o.queue_name=q FOR UPDATE OF o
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
   AND o.tenant_id=t AND o.principal_id=p AND o.delivery_id=d.delivery
  RETURNING 1
 )
 SELECT d.delivery,d.job,d.status FROM decided d ORDER BY d.ord;
END; $$;

ALTER FUNCTION core.admit_message_batch(jsonb,integer,integer) OWNER TO agentdb_owner;
ALTER FUNCTION core.claim_message_batch(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.settle_message_batch(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.admit_message_batch(jsonb,integer,integer),
 core.claim_message_batch(jsonb),core.settle_message_batch(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.admit_message_batch(jsonb,integer,integer),
 core.claim_message_batch(jsonb),core.settle_message_batch(jsonb) TO agentdb_queue_api;
