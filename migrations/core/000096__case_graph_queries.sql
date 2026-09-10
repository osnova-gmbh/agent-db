-- WS2-T08: authorized, bounded case graph projection.

CREATE FUNCTION core.cmd_get_case_graph(
  p_case_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_edge_limit integer DEFAULT NULL,
  p_edge_after text DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_case core.cases%ROWTYPE;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 4096);
  v_edge_limit integer := LEAST(GREATEST(COALESCE(p_edge_limit, p_limit, 100), 1), 4096);
  v_nodes jsonb;
  v_edges jsonb;
  v_fetched integer;
  v_cursor text;
  v_edge_fetched integer;
  v_edge_cursor text;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_case_participant(p_case_id);
  IF p_after IS NOT NULL
     AND (
       char_length(p_after) NOT BETWEEN 1 AND 512
       OR (p_after <> 'end' AND p_after !~ '^[a-z_]+:[0-9a-f-]{36}$')
     ) THEN
    PERFORM core.fail_closed('validation_failed', 'after');
  END IF;
  IF p_edge_after IS NOT NULL
     AND (
       char_length(p_edge_after) NOT BETWEEN 1 AND 512
       OR (
         p_edge_after <> 'end'
         AND p_edge_after !~ '^[a-z_-]+:[0-9a-f-]{36}$'
       )
     ) THEN
    PERFORM core.fail_closed('validation_failed', 'edge after');
  END IF;
  IF p_purpose IS NOT NULL
     AND (
       char_length(p_purpose) NOT BETWEEN 1 AND 128
       OR p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$'
     ) THEN
    PERFORM core.fail_closed('validation_failed', 'purpose');
  END IF;
  SELECT * INTO v_case
    FROM core.cases
   WHERE tenant_id = v_tenant AND case_id = p_case_id;
  IF v_case.case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;

  WITH all_nodes AS (
    SELECT
      'participant:' || participant_id::text AS sort_key,
      jsonb_build_object(
        'nodeId', 'participant:' || participant_id::text,
        'kind', 'participant',
        'refId', participant_id,
        'summary', role
      ) AS node,
      jsonb_build_object(
        'edgeId', 'participant:' || participant_id::text,
        'fromNodeId', 'case:' || p_case_id::text,
        'toNodeId', 'participant:' || participant_id::text,
        'kind', 'participates'
      ) AS edge
      FROM core.case_participants
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND removed_at IS NULL

    UNION ALL
    SELECT
      'intake:' || intake_id::text,
      jsonb_build_object(
        'nodeId', 'intake:' || intake_id::text,
        'kind', 'intake',
        'refId', intake_id,
        'summary', source,
        'lifecycle', lifecycle,
        'classification', artifact_classification,
        'version', version
      ),
      jsonb_build_object(
        'edgeId', 'intake:' || intake_id::text,
        'fromNodeId', 'case:' || p_case_id::text,
        'toNodeId', 'intake:' || intake_id::text,
        'kind', 'resolved_from'
      )
      FROM core.case_intakes
     WHERE tenant_id = v_tenant
       AND resolved_case_id = p_case_id
       AND core.classification_rank(artifact_classification)
             <= core.classification_rank(
                  core.timeline_classification_ceiling('case', p_case_id, p_purpose)
                )

    UNION ALL
    SELECT
      'task:' || task_id::text,
      jsonb_build_object(
        'nodeId', 'task:' || task_id::text,
        'kind', 'task',
        'refId', task_id,
        'summary', title,
        'lifecycle', lifecycle,
        'version', version
      ),
      jsonb_build_object(
        'edgeId', 'task:' || task_id::text,
        'fromNodeId', 'case:' || p_case_id::text,
        'toNodeId', 'task:' || task_id::text,
        'kind', 'contains'
      )
      FROM core.tasks
     WHERE tenant_id = v_tenant AND case_id = p_case_id

    UNION ALL
    SELECT DISTINCT
      'run:' || r.run_id::text,
      jsonb_build_object(
        'nodeId', 'run:' || r.run_id::text,
        'kind', 'run',
        'refId', r.run_id,
        'summary', r.lifecycle,
        'lifecycle', r.lifecycle,
        'version', r.version
      ),
      jsonb_build_object(
        'edgeId', 'run:' || r.run_id::text,
        'fromNodeId', 'case:' || p_case_id::text,
        'toNodeId', 'run:' || r.run_id::text,
        'kind', 'work_run'
      )
      FROM core.runs r
      JOIN core.work_items w
        ON w.tenant_id = r.tenant_id AND w.run_id = r.run_id
     WHERE r.tenant_id = v_tenant
       AND w.case_id = p_case_id
       AND EXISTS (
         SELECT 1 FROM core.run_access_grants g
          WHERE g.tenant_id = v_tenant
            AND g.run_id = r.run_id
            AND g.principal_id = v_principal
            AND g.revoked_at IS NULL
            AND 'run.read' = ANY (g.permissions)
       )

    UNION ALL
    SELECT
      'run:' || r.run_id::text,
      jsonb_build_object(
        'nodeId', 'run:' || r.run_id::text,
        'kind', 'run',
        'refId', r.run_id,
        'summary', r.lifecycle,
        'lifecycle', r.lifecycle,
        'version', r.version
      ),
      jsonb_build_object(
        'edgeId', 'triage-run:' || r.run_id::text,
        'fromNodeId', 'intake:' || intake.intake_id::text,
        'toNodeId', 'run:' || r.run_id::text,
        'kind', 'triage_run'
      )
      FROM core.case_intakes intake
      JOIN core.runs r
        ON r.tenant_id = intake.tenant_id AND r.run_id = intake.triage_run_id
     WHERE intake.tenant_id = v_tenant
       AND intake.resolved_case_id = p_case_id
       AND core.classification_rank(intake.artifact_classification)
             <= core.classification_rank(
                  core.timeline_classification_ceiling('case', p_case_id, p_purpose)
                )
       AND EXISTS (
         SELECT 1 FROM core.run_access_grants g
          WHERE g.tenant_id = v_tenant
            AND g.run_id = r.run_id
            AND g.principal_id = v_principal
            AND g.revoked_at IS NULL
            AND 'run.read' = ANY (g.permissions)
       )

    UNION ALL
    SELECT
      'wait:' || wait_id::text,
      jsonb_build_object(
        'nodeId', 'wait:' || wait_id::text,
        'kind', 'wait',
        'refId', wait_id,
        'summary', kind,
        'lifecycle', lifecycle,
        'version', version
      ),
      jsonb_build_object(
        'edgeId', 'wait:' || wait_id::text,
        'fromNodeId', CASE
          WHEN task_id IS NULL THEN 'case:' || p_case_id::text
          ELSE 'task:' || task_id::text
        END,
        'toNodeId', 'wait:' || wait_id::text,
        'kind', 'waits_on'
      )
      FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = p_case_id

    UNION ALL
    SELECT
      'action:' || action_id::text,
      jsonb_build_object(
        'nodeId', 'action:' || action_id::text,
        'kind', 'action',
        'refId', action_id,
        'summary', provider || ':' || operation,
        'lifecycle', lifecycle,
        'version', version
      ),
      jsonb_build_object(
        'edgeId', 'action:' || action_id::text,
        'fromNodeId', 'case:' || p_case_id::text,
        'toNodeId', 'action:' || action_id::text,
        'kind', 'action'
      )
      FROM core.actions
     WHERE tenant_id = v_tenant AND case_id = p_case_id

    UNION ALL
    SELECT
      'artifact:' || a.artifact_id::text || ':' || l.link_id::text,
      jsonb_build_object(
        'nodeId', 'artifact:' || a.artifact_id::text,
        'kind', 'artifact',
        'refId', a.artifact_id,
        'summary', a.media_type,
        'classification', a.classification
      ),
      jsonb_build_object(
        'edgeId', 'artifact-link:' || l.link_id::text,
        'fromNodeId', linked.type_key || ':' || linked.object_id::text,
        'toNodeId', 'artifact:' || a.artifact_id::text,
        'kind', l.rel
      )
      FROM core.artifact_links l
      JOIN core.artifacts a
        ON a.tenant_id = l.tenant_id AND a.artifact_id = l.artifact_id
      JOIN core.objects linked
        ON linked.tenant_id = l.tenant_id AND linked.object_id = l.object_id
     WHERE l.tenant_id = v_tenant
       AND (
         (linked.type_key = 'case' AND linked.object_id = p_case_id)
         OR (
           linked.type_key = 'task'
           AND EXISTS (
             SELECT 1 FROM core.tasks task
              WHERE task.tenant_id = v_tenant
                AND task.task_id = linked.object_id
                AND task.case_id = p_case_id
           )
         )
         OR (
           linked.type_key = 'run'
           AND EXISTS (
             SELECT 1 FROM core.run_access_grants grant_row
              WHERE grant_row.tenant_id = v_tenant
                AND grant_row.run_id = linked.object_id
                AND grant_row.principal_id = v_principal
                AND grant_row.revoked_at IS NULL
                AND 'run.read' = ANY (grant_row.permissions)
           )
           AND (
             EXISTS (
               SELECT 1 FROM core.work_items work
                WHERE work.tenant_id = v_tenant
                  AND work.run_id = linked.object_id
                  AND work.case_id = p_case_id
             )
             OR EXISTS (
               SELECT 1 FROM core.case_intakes intake
                WHERE intake.tenant_id = v_tenant
                  AND intake.triage_run_id = linked.object_id
                  AND intake.resolved_case_id = p_case_id
                  AND core.classification_rank(intake.artifact_classification)
                        <= core.classification_rank(
                             core.timeline_classification_ceiling(
                               'case', p_case_id, p_purpose
                             )
                           )
             )
           )
         )
       )
       AND core.object_event_visible(a.artifact_id, a.classification, p_purpose)

    UNION ALL
    SELECT
      'object:' || other.object_id::text || ':' || rel.relationship_id::text,
      jsonb_build_object(
        'nodeId', 'object:' || other.object_id::text,
        'kind', 'object',
        'refId', other.object_id,
        'summary', other.type_key,
        'version', other.version
      ),
      jsonb_build_object(
        'edgeId', 'relationship:' || rel.relationship_id::text,
        'fromNodeId', CASE
          WHEN rel.from_object_id = p_case_id THEN 'case:' || p_case_id::text
          ELSE 'object:' || rel.from_object_id::text
        END,
        'toNodeId', CASE
          WHEN rel.to_object_id = p_case_id THEN 'case:' || p_case_id::text
          ELSE 'object:' || rel.to_object_id::text
        END,
        'kind', rel.relationship_type
      )
      FROM core.object_relationships rel
      JOIN core.objects other
        ON other.tenant_id = rel.tenant_id
       AND other.object_id = CASE
         WHEN rel.from_object_id = p_case_id THEN rel.to_object_id
         ELSE rel.from_object_id
       END
     WHERE rel.tenant_id = v_tenant
       AND (rel.from_object_id = p_case_id OR rel.to_object_id = p_case_id)
       AND (rel.valid_until IS NULL OR rel.valid_until > core.now())
       AND core.object_event_visible(other.object_id, 'internal', p_purpose)
  ),
  unique_nodes AS (
    SELECT DISTINCT ON (node ->> 'nodeId')
      node ->> 'nodeId' AS sort_key,
      node
      FROM all_nodes
     ORDER BY node ->> 'nodeId', all_nodes.sort_key
  ),
  page AS (
    SELECT sort_key, node, row_number() OVER (ORDER BY sort_key) AS row_no
      FROM unique_nodes
     WHERE (p_after IS NULL OR p_after <> 'end')
       AND (p_after IS NULL OR sort_key > p_after)
  ),
  selected_nodes AS (
    SELECT sort_key, node
      FROM page
     WHERE row_no <= v_limit
  ),
  unique_edges AS (
    SELECT DISTINCT ON (edge ->> 'edgeId')
      edge ->> 'edgeId' AS sort_key,
      edge
      FROM all_nodes
     ORDER BY edge ->> 'edgeId', all_nodes.sort_key
  ),
  edge_page AS (
    SELECT sort_key, edge, row_number() OVER (ORDER BY sort_key) AS row_no
      FROM unique_edges
     WHERE (p_edge_after IS NULL OR p_edge_after <> 'end')
       AND (p_edge_after IS NULL OR sort_key > p_edge_after)
  ),
  selected_edges AS (
    SELECT sort_key, edge
      FROM edge_page
     WHERE row_no <= v_edge_limit
  )
  SELECT
    COALESCE(
      (SELECT jsonb_agg(node ORDER BY sort_key) FROM selected_nodes),
      '[]'::jsonb
    ),
    COALESCE(
      (SELECT jsonb_agg(edge ORDER BY sort_key) FROM selected_edges),
      '[]'::jsonb
    ),
    (SELECT count(*)::integer FROM page WHERE row_no <= v_limit + 1),
    (SELECT max(sort_key) FROM selected_nodes),
    (SELECT count(*)::integer FROM edge_page WHERE row_no <= v_edge_limit + 1),
    (SELECT max(sort_key) FROM selected_edges)
    INTO v_nodes, v_edges, v_fetched, v_cursor, v_edge_fetched, v_edge_cursor;

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'caseId', p_case_id,
    'case', core.case_json(v_case),
    'redactionPolicyVersion', 1,
    'nodes', v_nodes,
    'edges', v_edges,
    'after', CASE
      WHEN v_fetched > v_limit THEN v_cursor
      WHEN v_edge_fetched > v_edge_limit THEN 'end'
      ELSE NULL
    END,
    'edgeAfter', CASE
      WHEN v_edge_fetched > v_edge_limit THEN v_edge_cursor
      WHEN v_fetched > v_limit THEN 'end'
      ELSE NULL
    END
  ));
END;
$$;
ALTER FUNCTION core.cmd_get_case_graph(uuid, integer, text, integer, text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_case_graph(uuid, integer, text, integer, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case_graph(uuid, integer, text, integer, text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.projection_reducer_accepts_event_v1(
  p_projection_key text,
  p_type_key text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT CASE p_projection_key
    WHEN 'case.lifecycle' THEN p_type_key = ANY (ARRAY[
      'case.created', 'case.transitioned', 'case.completed', 'case.cancelled',
      'case.reopened', 'case.participant.added', 'case.participant.removed',
      'task.created', 'task.transitioned', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled', 'timer.fired',
      'attention.requested', 'attention.resolved', 'query.accepted', 'work.claimed',
      'execution.started', 'execution.evidence', 'execution.finished', 'work.settled',
      'run.succeeded', 'run.failed', 'work.parked', 'checkpoint.created', 'work.resumed',
      'attempt.expired', 'context.manifest.created', 'context.snapshot.compiled',
      'intake.resolution.proposed', 'intake.resolved'
    ])
    WHEN 'task.lifecycle' THEN p_type_key = ANY (ARRAY[
      'task.created', 'task.transitioned', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled', 'timer.fired',
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed', 'work.parked',
      'checkpoint.created', 'work.resumed', 'attempt.expired', 'context.snapshot.compiled'
    ])
    WHEN 'run.lifecycle' THEN p_type_key = ANY (ARRAY[
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'run.cancelled', 'run.grant.created', 'run.grant.revoked', 'work.parked',
      'checkpoint.created', 'attempt.expired', 'context.snapshot.compiled',
      'intake.triage.admitted'
    ])
    ELSE false
  END;
$$;
ALTER FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000096__case_graph_queries',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;

UPDATE core.component_versions
   SET version = '000096__case_graph_queries',
       recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'bc4e29f28b024eec1b78bbec45aca43b2f7b5aeaa47124344dc4051962fbd8cd',
       recorded_at = now()
 WHERE component = 'openapi';
