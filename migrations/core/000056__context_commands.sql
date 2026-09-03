-- Create context items, select authorized manifests, and compile exact snapshots.

CREATE FUNCTION core.cmd_create_context_item(
  p_item_id uuid,
  p_authority_class text,
  p_provenance text,
  p_classification text,
  p_purpose text,
  p_slot text,
  p_content text,
  p_artifact_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_version integer := 1;
  v_digest bytea;
  v_bytes bigint;
  v_body text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.items.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_authority_class NOT IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'authority class');
  END IF;
  IF p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  PERFORM core.require_inline_utf8(p_content);
  IF p_content IS NOT NULL AND p_artifact_id IS NOT NULL THEN
    PERFORM core.fail_closed('validation_failed', 'content xor artifact');
  END IF;
  IF p_content IS NULL AND p_artifact_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'content or artifact required');
  END IF;
  IF p_artifact_id IS NOT NULL THEN
    SELECT encode(sha256, 'hex'), byte_length INTO v_body, v_bytes
      FROM core.artifacts
     WHERE artifact_id = p_artifact_id AND tenant_id = v_tenant;
    IF v_body IS NULL THEN
      PERFORM core.fail_closed('not_found', 'artifact');
    END IF;
    v_digest := core.require_sha256(v_body);
  ELSE
    v_digest := sha256(convert_to(p_content, 'UTF8'));
    v_bytes := octet_length(convert_to(p_content, 'UTF8'));
  END IF;
  SELECT COALESCE(MAX(item_version), 0) + 1 INTO v_version
    FROM core.context_items
   WHERE tenant_id = v_tenant AND item_id = p_item_id;
  INSERT INTO core.context_items (
    tenant_id, item_id, item_version, authority_class, slot, provenance, classification,
    classification_registry_version, purpose, content, artifact_id, content_sha256, byte_length
  ) VALUES (
    v_tenant, p_item_id, v_version, p_authority_class, NULLIF(btrim(p_slot), ''),
    btrim(p_provenance), p_classification, 1, NULLIF(btrim(p_purpose), ''),
    p_content, p_artifact_id, v_digest, v_bytes
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'context.item.created',
    jsonb_build_object(
      'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
      'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes
    ),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
    'classification', p_classification, 'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes, 'classificationRegistryVersion', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.items.create', p_idempotency_key, 201, v_result, 'context_item', p_item_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_context_manifest(
  p_manifest_id uuid,
  p_case_id uuid,
  p_max_classification text,
  p_purpose text,
  p_budget_bytes bigint,
  p_budget_items integer,
  p_budget_tokens integer,
  p_item_ids uuid[],
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_item core.context_items%ROWTYPE;
  v_used_slots text[] := ARRAY[]::text[];
  v_bytes bigint := 0;
  v_count integer := 0;
  v_pos integer := 0;
  v_result jsonb;
  v_items jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_max_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(p_case_id);
  END IF;
  INSERT INTO core.context_manifests (
    tenant_id, manifest_id, case_id, max_classification, classification_registry_version,
    purpose, budget_bytes, budget_items, budget_tokens
  ) VALUES (
    v_tenant, p_manifest_id, p_case_id, p_max_classification, 1,
    NULLIF(btrim(p_purpose), ''), COALESCE(p_budget_bytes, 65536),
    COALESCE(p_budget_items, 32), COALESCE(p_budget_tokens, 8192)
  );
  FOR v_item IN
    SELECT latest.*
      FROM (
        SELECT DISTINCT ON (i.item_id) i.*
          FROM core.context_items i
         WHERE i.tenant_id = v_tenant
           AND (p_item_ids IS NULL OR i.item_id = ANY (p_item_ids))
           AND core.classification_rank(i.classification)
                 <= core.classification_rank(p_max_classification)
           AND (p_purpose IS NULL OR btrim(p_purpose) = ''
                OR i.purpose IS NULL OR i.purpose = p_purpose)
         ORDER BY i.item_id, i.item_version DESC
      ) latest
     ORDER BY core.authority_rank(latest.authority_class), latest.created_at, latest.item_id
  LOOP
    IF v_item.slot IS NOT NULL AND v_item.slot = ANY (v_used_slots) THEN
      CONTINUE;
    END IF;
    IF v_bytes + v_item.byte_length > COALESCE(p_budget_bytes, 65536)
       OR v_count + 1 > COALESCE(p_budget_items, 32) THEN
      CONTINUE;
    END IF;
    v_pos := v_pos + 1;
    v_count := v_count + 1;
    v_bytes := v_bytes + v_item.byte_length;
    IF v_item.slot IS NOT NULL THEN
      v_used_slots := array_append(v_used_slots, v_item.slot);
    END IF;
    INSERT INTO core.context_manifest_items (
      tenant_id, manifest_id, position, item_id, item_version, authority_class
    ) VALUES (
      v_tenant, p_manifest_id, v_pos, v_item.item_id, v_item.item_version, v_item.authority_class
    );
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
      'authorityClass', v_item.authority_class, 'position', v_pos
    ));
  END LOOP;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'context.manifest.created',
    jsonb_build_object('manifestId', p_manifest_id, 'itemCount', v_count, 'byteLength', v_bytes),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'manifestId', p_manifest_id, 'maxClassification', p_max_classification,
    'classificationRegistryVersion', 1, 'itemCount', v_count, 'byteLength', v_bytes,
    'items', v_items
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.manifests.create', p_idempotency_key, 201, v_result, 'manifest', p_manifest_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_compile_context_manifest(
  p_manifest_id uuid,
  p_snapshot_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_rendered text := '';
  v_line text;
  v_item core.context_items%ROWTYPE;
  v_versions jsonb := '[]'::jsonb;
  v_digest bytea;
  v_bytes bigint;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.context_manifests WHERE tenant_id = v_tenant AND manifest_id = p_manifest_id
  ) THEN
    PERFORM core.fail_closed('not_found', 'manifest');
  END IF;
  FOR v_item IN
    SELECT i.*
      FROM core.context_manifest_items m
      JOIN core.context_items i
        ON i.tenant_id = m.tenant_id AND i.item_id = m.item_id AND i.item_version = m.item_version
     WHERE m.tenant_id = v_tenant AND m.manifest_id = p_manifest_id
     ORDER BY core.authority_rank(m.authority_class), m.position
  LOOP
    IF v_item.artifact_id IS NOT NULL THEN
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\nartifact:' || encode(v_item.content_sha256, 'hex');
    ELSE
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\n' || COALESCE(v_item.content, '');
    END IF;
    IF v_rendered <> '' THEN
      v_rendered := v_rendered || E'\n\n';
    END IF;
    v_rendered := v_rendered || v_line;
    v_versions := v_versions || jsonb_build_array(jsonb_build_object(
      'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
      'authorityClass', v_item.authority_class, 'sha256', encode(v_item.content_sha256, 'hex')
    ));
  END LOOP;
  v_digest := sha256(convert_to(v_rendered, 'UTF8'));
  v_bytes := octet_length(convert_to(v_rendered, 'UTF8'));
  INSERT INTO core.compiled_context_snapshots (
    tenant_id, snapshot_id, manifest_id, rendered_sha256, rendered_byte_length, item_versions
  ) VALUES (
    v_tenant, p_snapshot_id, p_manifest_id, v_digest, v_bytes, v_versions
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'context.snapshot.compiled',
    jsonb_build_object(
      'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id,
      'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes
    ),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id,
    'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes,
    'canonicalUtf8', v_rendered, 'itemVersions', v_versions
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key, 200, v_result, 'snapshot', p_snapshot_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
