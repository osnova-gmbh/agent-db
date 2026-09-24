-- Tenant-bound Gmail source identity and queue ownership. Provider credentials
-- remain in the scanner service; only opaque existing library identities live here.
CREATE TABLE core.mailbox_queue_sources (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  source_id uuid NOT NULL,
  source text NOT NULL CHECK (length(source) BETWEEN 1 AND 512),
  namespace text NOT NULL CHECK (length(namespace) BETWEEN 1 AND 128),
  checkpoint_key text NOT NULL CHECK (length(checkpoint_key) BETWEEN 1 AND 256),
  scanner_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,source_id),
  UNIQUE (tenant_id,source)
);
ALTER TABLE core.mailbox_queue_sources OWNER TO agentdb_owner;
REVOKE ALL ON core.mailbox_queue_sources FROM PUBLIC;
SELECT core.apply_forced_rls('core.mailbox_queue_sources');
CREATE POLICY mailbox_queue_sources_isolation ON core.mailbox_queue_sources
  USING (current_user='agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user='agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE FUNCTION core.require_mailbox_scanner(p_source uuid)
RETURNS core.mailbox_queue_sources LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_source core.mailbox_queue_sources%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  SELECT * INTO v_source FROM core.mailbox_queue_sources
    WHERE tenant_id=v_tenant AND source_id=p_source AND active FOR UPDATE;
  IF v_source.source_id IS NULL OR v_source.scanner_principal_id<>v_actor THEN
    PERFORM core.fail_closed('permission_denied','mailbox scanner'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.principals p
    JOIN core.memberships m ON m.principal_id=p.principal_id AND m.tenant_id=v_tenant
    JOIN core.capability_grants g ON g.principal_id=p.principal_id AND g.tenant_id=v_tenant
    WHERE p.principal_id=v_actor AND p.status='active'
      AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
      AND g.revoked_at IS NULL AND g.capability='discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied','mailbox scanner'); END IF;
  RETURN v_source;
END; $$;
ALTER FUNCTION core.require_mailbox_scanner(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_mailbox_scanner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_mailbox_scanner(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.register_mailbox_queue_source(
  p_source_id uuid,p_source text,p_namespace text,p_checkpoint_key text,
  p_scanner uuid,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_source core.mailbox_queue_sources%ROWTYPE; v_created boolean;
  v_replay jsonb; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
  IF NOT EXISTS(SELECT 1 FROM core.memberships m WHERE m.tenant_id=v_tenant
    AND m.principal_id=v_actor AND m.role_name='tenant_admin'
    AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
    AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied','tenant administrator'); END IF;
  v_replay:=core.claim_idempotency(v_tenant,v_actor,'mailbox.register',p_key,p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay||jsonb_build_object('created',false); END IF;
  IF p_source !~ '^gmail:[0-9a-f]{64}$' OR length(p_namespace) NOT BETWEEN 1 AND 128
    OR length(p_checkpoint_key) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed','mailbox source identity'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.principals p
    JOIN core.memberships m ON m.principal_id=p.principal_id AND m.tenant_id=v_tenant
    JOIN core.capability_grants g ON g.principal_id=p.principal_id AND g.tenant_id=v_tenant
    WHERE p.principal_id=p_scanner AND p.status='active'
      AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
      AND g.revoked_at IS NULL AND g.capability='discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied','scanner registration'); END IF;
  INSERT INTO core.mailbox_queue_sources(tenant_id,source_id,source,namespace,
    checkpoint_key,scanner_principal_id)
    VALUES(v_tenant,p_source_id,p_source,p_namespace,p_checkpoint_key,p_scanner)
    ON CONFLICT (tenant_id,source) DO NOTHING;
  v_created:=FOUND;
  SELECT * INTO v_source FROM core.mailbox_queue_sources
    WHERE tenant_id=v_tenant AND source=p_source FOR UPDATE;
  IF v_source.source_id IS DISTINCT FROM p_source_id
    OR v_source.namespace IS DISTINCT FROM p_namespace
    OR v_source.checkpoint_key IS DISTINCT FROM p_checkpoint_key
    OR v_source.scanner_principal_id IS DISTINCT FROM p_scanner
    OR NOT v_source.active THEN
    PERFORM core.fail_closed('idempotency_conflict','mailbox source immutable'); END IF;
  v_result:=jsonb_build_object('sourceId',v_source.source_id,'source',v_source.source,
    'namespace',v_source.namespace,'checkpointKey',v_source.checkpoint_key,
    'scanQueue','agentdb.discovery.scan.'||v_tenant::text||'.'||p_source_id::text,
    'attachmentQueue','agentdb.discovery.attachment.'||v_tenant::text||'.'||p_source_id::text,
    'created',v_created);
  PERFORM core.finish_idempotency(v_tenant,v_actor,'mailbox.register',p_key,
    201,v_result,'mailbox_source',p_source_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  TO agentdb_queue_api;
