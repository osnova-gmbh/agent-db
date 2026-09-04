ALTER TABLE core.compiled_context_snapshots
  ADD COLUMN execution_id uuid,
  ADD COLUMN rendered_artifact_id uuid,
  ADD COLUMN rendered_media_type text,
  ADD COLUMN rendered_classification text,
  ADD COLUMN rendered_classification_registry_version integer,
  ADD COLUMN template_version integer,
  ADD COLUMN compiler_version integer,
  ADD COLUMN configuration_digest bytea,
  ADD COLUMN redaction_policy_version integer,
  ADD COLUMN redaction_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN policy_binding_versions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN model_id text,
  ADD COLUMN tokenizer_id text,
  ADD COLUMN token_count integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT compiled_context_snapshots_template_check
    CHECK (template_version IS NULL OR template_version >= 1),
  ADD CONSTRAINT compiled_context_snapshots_compiler_check
    CHECK (compiler_version IS NULL OR compiler_version >= 1),
  ADD CONSTRAINT compiled_context_snapshots_redaction_policy_check
    CHECK (redaction_policy_version IS NULL OR redaction_policy_version >= 1),
  ADD CONSTRAINT compiled_context_snapshots_registry_check
    CHECK (
      rendered_classification_registry_version IS NULL
      OR rendered_classification_registry_version >= 1
    ),
  ADD CONSTRAINT compiled_context_snapshots_token_check CHECK (token_count >= 0),
  ADD CONSTRAINT compiled_context_snapshots_digest_check
    CHECK (configuration_digest IS NULL OR octet_length(configuration_digest) = 32),
  ADD CONSTRAINT compiled_context_snapshots_redaction_result_check
    CHECK (jsonb_typeof(redaction_result) = 'object'),
  ADD CONSTRAINT compiled_context_snapshots_policy_bindings_check
    CHECK (jsonb_typeof(policy_binding_versions) = 'array'),
  ADD CONSTRAINT compiled_context_snapshots_model_check
    CHECK (model_id IS NULL OR char_length(model_id) BETWEEN 1 AND 128),
  ADD CONSTRAINT compiled_context_snapshots_tokenizer_check
    CHECK (tokenizer_id IS NULL OR char_length(tokenizer_id) BETWEEN 1 AND 128),
  ADD CONSTRAINT compiled_context_snapshots_exact_commitment_check CHECK (
    rendered_artifact_id IS NULL OR (
      rendered_media_type IS NOT NULL
      AND char_length(rendered_media_type) BETWEEN 1 AND 128
      AND rendered_classification IN ('public', 'internal', 'confidential', 'restricted')
      AND rendered_classification_registry_version IS NOT NULL
      AND configuration_digest IS NOT NULL
      AND template_version IS NOT NULL
      AND compiler_version IS NOT NULL
      AND redaction_policy_version IS NOT NULL
    )
  );
ALTER TABLE core.compiled_context_snapshots
  ADD CONSTRAINT compiled_context_snapshots_execution_fk
    FOREIGN KEY (tenant_id, execution_id)
    REFERENCES core.executions (tenant_id, execution_id),
  ADD CONSTRAINT compiled_context_snapshots_rendered_artifact_fk
    FOREIGN KEY (
      tenant_id, rendered_artifact_id, rendered_sha256, rendered_byte_length,
      rendered_media_type, rendered_classification
    ) REFERENCES core.artifacts (
      tenant_id, artifact_id, sha256, byte_length, media_type, classification
    );
CREATE INDEX compiled_context_snapshots_execution_idx
  ON core.compiled_context_snapshots (tenant_id, execution_id)
  WHERE execution_id IS NOT NULL;
CREATE INDEX compiled_context_snapshots_rendered_artifact_idx
  ON core.compiled_context_snapshots (tenant_id, rendered_artifact_id)
  WHERE rendered_artifact_id IS NOT NULL;
CREATE TRIGGER compiled_context_snapshots_immutable
  BEFORE UPDATE OR DELETE ON core.compiled_context_snapshots
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE FUNCTION core.assert_jsonb_exact_keys(p_value jsonb, p_allowed text[])
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_actual text[]; v_expected text[]; BEGIN
  IF jsonb_typeof(p_value) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'json object');
  END IF;
  SELECT coalesce(array_agg(k ORDER BY k), ARRAY[]::text[])
    INTO v_actual FROM jsonb_object_keys(p_value) AS k;
  SELECT coalesce(array_agg(x ORDER BY x), ARRAY[]::text[])
    INTO v_expected FROM unnest(p_allowed) AS x;
  IF v_actual IS DISTINCT FROM v_expected THEN
    PERFORM core.fail_closed('validation_failed', 'json keys');
  END IF;
END; $$;
ALTER FUNCTION core.assert_jsonb_exact_keys(jsonb, text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_jsonb_exact_keys(jsonb, text[]) FROM PUBLIC;
CREATE FUNCTION core.assert_jsonb_int_range(p_val jsonb, p_min bigint, p_max bigint, p_lbl text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_n numeric;
BEGIN
  IF jsonb_typeof(p_val) <> 'number' THEN PERFORM core.fail_closed('validation_failed', p_lbl); END IF;
  v_n := (p_val #>> '{}')::numeric;
  IF v_n < p_min OR v_n > p_max OR trunc(v_n) <> v_n THEN
    PERFORM core.fail_closed('validation_failed', p_lbl);
  END IF;
END; $$;
ALTER FUNCTION core.assert_jsonb_int_range(jsonb, bigint, bigint, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_jsonb_int_range(jsonb, bigint, bigint, text) FROM PUBLIC;
CREATE FUNCTION core.assert_compiled_exact_payload(
  p_redaction jsonb, p_bindings jsonb, p_items jsonb
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_elem jsonb; BEGIN
  IF p_redaction ? 'redactedTokenCount' THEN
    PERFORM core.assert_jsonb_exact_keys(
      p_redaction, ARRAY['digest', 'redactedFieldCount', 'redactedTokenCount']);
  ELSE
    PERFORM core.assert_jsonb_exact_keys(
      p_redaction, ARRAY['digest', 'redactedFieldCount']);
  END IF;
  PERFORM core.assert_jsonb_int_range(p_redaction -> 'redactedFieldCount', 0, 1048576, 'redactedFieldCount');
  IF p_redaction ? 'redactedTokenCount' THEN
    PERFORM core.assert_jsonb_int_range(
      p_redaction -> 'redactedTokenCount', 0, 1048576, 'redactedTokenCount');
  END IF;
  IF jsonb_typeof(p_redaction -> 'digest') <> 'string' THEN
    PERFORM core.fail_closed('validation_failed', 'digest');
  END IF;
  PERFORM core.require_sha256(p_redaction ->> 'digest');
  IF jsonb_typeof(p_bindings) <> 'array' OR jsonb_array_length(p_bindings) > 64 THEN
    PERFORM core.fail_closed('validation_failed', 'policy bindings');
  END IF;
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_bindings) LOOP
    IF (v_elem ? 'bindingKey') IS DISTINCT FROM (v_elem ? 'bindingVersion') THEN
      PERFORM core.fail_closed('validation_failed', 'policy binding pair');
    END IF;
    IF v_elem ? 'bindingKey' THEN
      PERFORM core.assert_jsonb_exact_keys(
        v_elem, ARRAY['bindingKey', 'bindingVersion', 'policyKey', 'policyVersion']);
      IF jsonb_typeof(v_elem -> 'bindingKey') <> 'string'
         OR char_length(v_elem ->> 'bindingKey') NOT BETWEEN 1 AND 128 THEN
        PERFORM core.fail_closed('validation_failed', 'bindingKey');
      END IF;
      PERFORM core.assert_jsonb_int_range(v_elem -> 'bindingVersion', 1, 2147483647, 'bindingVersion');
    ELSE
      PERFORM core.assert_jsonb_exact_keys(v_elem, ARRAY['policyKey', 'policyVersion']);
    END IF;
    IF jsonb_typeof(v_elem -> 'policyKey') <> 'string'
       OR char_length(v_elem ->> 'policyKey') NOT BETWEEN 1 AND 128 THEN
      PERFORM core.fail_closed('validation_failed', 'policyKey');
    END IF;
    PERFORM core.assert_jsonb_int_range(v_elem -> 'policyVersion', 1, 2147483647, 'policyVersion');
  END LOOP;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 256 THEN
    PERFORM core.fail_closed('validation_failed', 'item versions');
  END IF;
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    PERFORM core.assert_jsonb_exact_keys(
      v_elem, ARRAY['authorityClass', 'itemId', 'itemVersion', 'sha256']);
    IF jsonb_typeof(v_elem -> 'itemId') <> 'string'
       OR (v_elem ->> 'itemId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      PERFORM core.fail_closed('validation_failed', 'itemId');
    END IF;
    PERFORM core.assert_jsonb_int_range(v_elem -> 'itemVersion', 1, 2147483647, 'itemVersion');
    IF jsonb_typeof(v_elem -> 'authorityClass') <> 'string'
       OR (v_elem ->> 'authorityClass') NOT IN (
         'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries') THEN
      PERFORM core.fail_closed('validation_failed', 'authorityClass');
    END IF;
    IF jsonb_typeof(v_elem -> 'sha256') <> 'string' THEN
      PERFORM core.fail_closed('validation_failed', 'sha256');
    END IF;
    PERFORM core.require_sha256(v_elem ->> 'sha256');
  END LOOP;
END; $$;
ALTER FUNCTION core.assert_compiled_exact_payload(jsonb, jsonb, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_compiled_exact_payload(jsonb, jsonb, jsonb) FROM PUBLIC;
CREATE FUNCTION core.assert_compiled_manifest_item_versions(
  p_tenant uuid, p_manifest_id uuid, p_item_versions jsonb
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_expected jsonb := '[]'::jsonb; v_row record;
BEGIN
  FOR v_row IN
    SELECT m.item_id, m.item_version, m.authority_class, i.content_sha256
      FROM core.context_manifest_items m
      JOIN core.context_items i ON i.tenant_id = m.tenant_id
       AND i.item_id = m.item_id AND i.item_version = m.item_version
     WHERE m.tenant_id = p_tenant AND m.manifest_id = p_manifest_id
     ORDER BY m.position
  LOOP
    v_expected := v_expected || jsonb_build_array(jsonb_build_object(
      'itemId', v_row.item_id, 'itemVersion', v_row.item_version,
      'authorityClass', v_row.authority_class, 'sha256', encode(v_row.content_sha256, 'hex')
    ));
  END LOOP;
  IF v_expected IS DISTINCT FROM p_item_versions THEN
    PERFORM core.fail_closed('validation_failed', 'manifest item versions');
  END IF;
END; $$;
ALTER FUNCTION core.assert_compiled_manifest_item_versions(uuid, uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_compiled_manifest_item_versions(uuid, uuid, jsonb) FROM PUBLIC;
CREATE FUNCTION core.require_exact_compiled_snapshot(p_tenant uuid, p_snapshot_id uuid)
RETURNS core.compiled_context_snapshots LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_row core.compiled_context_snapshots%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM core.compiled_context_snapshots
   WHERE tenant_id = p_tenant AND snapshot_id = p_snapshot_id;
  IF v_row.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found', 'snapshot'); END IF;
  IF v_row.rendered_artifact_id IS NULL
     OR v_row.template_version IS NULL OR v_row.compiler_version IS NULL
     OR v_row.configuration_digest IS NULL OR v_row.redaction_policy_version IS NULL
     OR v_row.rendered_media_type IS NULL OR v_row.rendered_classification IS NULL
     OR v_row.rendered_classification_registry_version IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'legacy snapshot');
  END IF;
  RETURN v_row;
END; $$;
ALTER FUNCTION core.require_exact_compiled_snapshot(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_exact_compiled_snapshot(uuid, uuid) FROM PUBLIC;
CREATE FUNCTION core.cmd_record_compiled_context(
  p_manifest_id uuid, p_snapshot_id uuid, p_execution_id uuid, p_rendered_artifact_id uuid,
  p_rendered_sha256 text, p_template_version integer, p_compiler_version integer,
  p_configuration_digest text, p_redaction_policy_version integer, p_redaction_result jsonb,
  p_policy_binding_versions jsonb, p_model_id text, p_tokenizer_id text, p_token_count integer,
  p_item_versions jsonb, p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_art_id uuid; v_digest bytea; v_config bytea; v_media text; v_class text;
  v_class_version integer; v_bytes bigint; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'context.compiled.record', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.context_manifests WHERE tenant_id = v_tenant AND manifest_id = p_manifest_id
  ) THEN PERFORM core.fail_closed('not_found', 'manifest'); END IF;
  IF p_execution_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM core.executions WHERE tenant_id = v_tenant AND execution_id = p_execution_id
  ) THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  IF p_rendered_artifact_id IS NULL OR p_template_version IS NULL OR p_template_version < 1
     OR p_compiler_version IS NULL OR p_compiler_version < 1
     OR p_redaction_policy_version IS NULL OR p_redaction_policy_version < 1
     OR p_token_count IS NULL OR p_token_count < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'provenance');
  END IF;
  IF p_model_id IS NOT NULL AND char_length(btrim(p_model_id)) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'modelId');
  END IF;
  IF p_tokenizer_id IS NOT NULL AND char_length(btrim(p_tokenizer_id)) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'tokenizerId');
  END IF;
  PERFORM core.assert_compiled_exact_payload(
    p_redaction_result, p_policy_binding_versions, p_item_versions
  );
  v_config := core.require_sha256(p_configuration_digest);
  v_digest := core.require_sha256(p_rendered_sha256);
  v_art_id := core.lock_finalized_artifact(v_tenant, p_rendered_artifact_id, v_digest);
  SELECT media_type, classification, classification_registry_version, byte_length
    INTO v_media, v_class, v_class_version, v_bytes
    FROM core.artifacts WHERE tenant_id = v_tenant AND artifact_id = v_art_id;
  PERFORM core.assert_compiled_manifest_item_versions(v_tenant, p_manifest_id, p_item_versions);
  INSERT INTO core.compiled_context_snapshots (
    tenant_id, snapshot_id, manifest_id, execution_id, rendered_artifact_id, rendered_sha256,
    rendered_byte_length, rendered_media_type, rendered_classification,
    rendered_classification_registry_version, template_version, compiler_version,
    configuration_digest, redaction_policy_version, redaction_result, policy_binding_versions,
    model_id, tokenizer_id, token_count, item_versions
  ) VALUES (
    v_tenant, p_snapshot_id, p_manifest_id, p_execution_id, v_art_id, v_digest, v_bytes, v_media,
    v_class, v_class_version, p_template_version, p_compiler_version, v_config,
    p_redaction_policy_version, p_redaction_result, p_policy_binding_versions,
    NULLIF(btrim(p_model_id), ''), NULLIF(btrim(p_tokenizer_id), ''), p_token_count, p_item_versions);
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'context.snapshot.compiled',
    jsonb_build_object(
      'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id, 'artifactId', v_art_id,
      'sha256', p_rendered_sha256, 'byteLength', v_bytes, 'executionId', p_execution_id, 'recorded', true),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL);
  v_result := jsonb_build_object(
    'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id, 'artifactId', v_art_id,
    'sha256', p_rendered_sha256, 'byteLength', v_bytes, 'mediaType', v_media,
    'classification', v_class, 'classificationRegistryVersion', v_class_version,
    'templateVersion', p_template_version, 'compilerVersion', p_compiler_version,
    'configurationDigest', p_configuration_digest, 'redactionPolicyVersion', p_redaction_policy_version,
    'redactionResult', p_redaction_result, 'policyBindingVersions', p_policy_binding_versions,
    'modelId', NULLIF(btrim(p_model_id), ''), 'tokenizerId', NULLIF(btrim(p_tokenizer_id), ''),
    'tokenCount', p_token_count, 'itemVersions', p_item_versions, 'executionId', p_execution_id);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.compiled.record', p_idempotency_key, 201, v_result, 'snapshot', p_snapshot_id
  );
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text,
  integer, jsonb, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text,
  integer, jsonb, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text,
  integer, jsonb, text, bytea
) TO agentdb_api, agentdb_coordinator;
UPDATE core.component_versions SET version = '000073__compiled_context_exact', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '15bea1f500142cee53a665ec48b183cbdd959a4172abcf4d244f7a3acfb3e128', recorded_at = now()
 WHERE component = 'openapi';
