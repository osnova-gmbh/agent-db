-- Reconciliation settlement clears current_attempt_id. Keep its terminal applied
-- evidence readable without changing action state, authority, or artifact access.
CREATE OR REPLACE FUNCTION core.action_json(p_row core.actions) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT core.action_json_without_artifacts(p_row) || jsonb_strip_nulls(jsonb_build_object(
    'inputArtifact',core.artifact_commitment(p_row.tenant_id,p_row.input_artifact_id),
    'inputAttachments',p_row.input_attachments,
    'evidenceArtifacts',COALESCE((SELECT jsonb_agg(core.artifact_commitment(e.tenant_id,e.artifact_id) ORDER BY e.artifact_id)
      FROM (SELECT DISTINCT tenant_id,artifact_id FROM core.action_evidence_artifacts
        WHERE tenant_id=p_row.tenant_id AND action_id=p_row.action_id
          AND attempt_id=CASE WHEN p_row.current_attempt_id IS NOT NULL THEN p_row.current_attempt_id
            WHEN p_row.lifecycle='succeeded' THEN (
              SELECT latest.attempt_id FROM (
                SELECT attempt_id,lifecycle,outcome,completed_at
                  FROM core.action_attempts
                  WHERE tenant_id=p_row.tenant_id AND action_id=p_row.action_id
                    AND kind='reconciliation'
                  ORDER BY generation DESC LIMIT 1
              ) latest
              WHERE latest.lifecycle='succeeded' AND latest.outcome='applied'
                AND latest.completed_at IS NOT NULL
            ) ELSE NULL END) e),'[]'::jsonb)));
$$;
ALTER FUNCTION core.action_json(core.actions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_json(core.actions) FROM PUBLIC;

-- The response shape and authorization contract stay on compatibility surface
-- 194. The release manifest separately requires this forward-only bug fix.
