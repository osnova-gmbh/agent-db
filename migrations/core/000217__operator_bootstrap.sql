-- Explicit operator-only initial authority binding. Never called by service startup.
CREATE TABLE core.operator_bootstrap (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installation_id uuid NOT NULL UNIQUE,
  principal_id uuid NOT NULL REFERENCES core.principals,
  identity_id uuid NOT NULL REFERENCES core.principal_identities,
  issuer text NOT NULL,
  subject text NOT NULL,
  applied_by name NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE core.operator_bootstrap OWNER TO agentdb_owner;
REVOKE ALL ON core.operator_bootstrap FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE TRIGGER operator_bootstrap_immutable BEFORE UPDATE OR DELETE ON core.operator_bootstrap
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.bootstrap_operator(p_issuer text, p_subject text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_receipt core.operator_bootstrap%ROWTYPE;
  v_admin constant uuid := '11111111-1111-1111-1111-111111111111';
  v_seed constant uuid := '11111111-1111-1111-1111-111111111112';
  v_identity uuid := gen_random_uuid();
BEGIN
  IF p_issuer IS NULL OR p_subject IS NULL OR p_issuer<>lower(btrim(p_issuer))
     OR p_issuer !~ '^https://[^/@?#[:space:]]+(:[0-9]+)?(/[^?#[:space:]]*)?$'
     OR char_length(p_issuer)>512 OR char_length(p_subject) NOT BETWEEN 1 AND 512
     OR p_subject<>btrim(p_subject) THEN
    PERFORM core.fail_closed('validation_failed', 'invalid bootstrap binding');
  END IF;
  -- Serialize retries and fence concurrent authority/provisioning changes.
  LOCK TABLE core.operator_bootstrap, core.tenants, core.principals,
    core.principal_identities, core.memberships, core.publishers IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO v_receipt FROM core.operator_bootstrap WHERE singleton;
  IF FOUND THEN
    IF v_receipt.issuer<>p_issuer OR v_receipt.subject<>p_subject OR NOT EXISTS (
      SELECT 1 FROM core.principal_identities i JOIN core.principals p USING (principal_id)
      WHERE i.identity_id=v_receipt.identity_id AND i.issuer=p_issuer AND i.subject=p_subject
        AND i.principal_id=v_admin AND i.revoked_at IS NULL
        AND p.kind='platform_admin' AND p.status='active'
    ) THEN
      PERFORM core.fail_closed('version_conflict', 'bootstrap binding differs or is revoked');
    END IF;
    RETURN jsonb_build_object('installationId',v_receipt.installation_id,'principalId',v_admin);
  END IF;
  IF EXISTS (SELECT 1 FROM core.tenants WHERE tenant_id<>'00000000-0000-4000-8000-000000000204')
     OR EXISTS (SELECT 1 FROM core.memberships) OR EXISTS (SELECT 1 FROM core.publishers)
     OR (SELECT count(*) FROM core.principals)<>1
     OR (SELECT count(*) FROM core.principal_identities)<>1
     OR NOT EXISTS (SELECT 1 FROM core.principals
       WHERE principal_id=v_admin AND kind='platform_admin' AND status='active')
     OR NOT EXISTS (SELECT 1 FROM core.principal_identities WHERE identity_id=v_seed
       AND principal_id=v_admin AND issuer='agentdb.local' AND subject='platform-admin'
       AND revoked_at IS NULL) THEN
    PERFORM core.fail_closed('invalid_transition', 'bootstrap requires an untouched installation');
  END IF;
  INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject)
    VALUES(v_identity,v_admin,p_issuer,p_subject);
  UPDATE core.principal_identities SET revoked_at=clock_timestamp() WHERE identity_id=v_seed;
  INSERT INTO core.operator_bootstrap(singleton,installation_id,principal_id,identity_id,issuer,subject,applied_by)
    VALUES(true,gen_random_uuid(),v_admin,v_identity,p_issuer,p_subject,session_user)
    RETURNING * INTO v_receipt;
  RETURN jsonb_build_object('installationId',v_receipt.installation_id,'principalId',v_admin);
END;
$$;
ALTER FUNCTION core.bootstrap_operator(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bootstrap_operator(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bootstrap_operator(text,text) TO agentdb_migrator;

UPDATE core.component_versions SET version='000217__operator_bootstrap', recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.12', recorded_at=clock_timestamp()
  WHERE component='sdk';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('productVersion','0.1.0','apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37','sdkSurface','1/0.1.12','claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;

UPDATE core.component_versions SET version='97fa9992d52d5d770e6741fcdb57784626711f92b932deba14140299c12b4490', recorded_at=clock_timestamp() WHERE component='openapi';
