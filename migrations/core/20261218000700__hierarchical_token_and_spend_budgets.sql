SET LOCAL check_function_bodies = off;

-- Baseline 7: Model price versions and O(1) hierarchical token & EUR/USD spend
-- budget counters with burn-rate pacing watermarks across agent, agent_group,
-- tenant, and system scopes.

CREATE TABLE core.model_price_versions (
  price_version text PRIMARY KEY,
  currency text NOT NULL,
  rates jsonb NOT NULL,
  content_sha256 bytea NOT NULL,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT model_price_versions_id_check
    CHECK (price_version ~ '^[a-z0-9][a-z0-9._-]{0,127}$'),
  CONSTRAINT model_price_versions_currency_check CHECK (currency IN ('EUR', 'USD')),
  CONSTRAINT model_price_versions_rates_check
    CHECK (jsonb_typeof(rates) = 'object' AND octet_length(rates::text) <= 65536),
  CONSTRAINT model_price_versions_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT model_price_versions_reviewer_check
    CHECK (reviewed_by ~ '^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$')
);
ALTER TABLE core.model_price_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.model_price_versions FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.model_price_versions TO agentdb_api, agentdb_coordinator;
CREATE TRIGGER model_price_versions_immutable
  BEFORE UPDATE OR DELETE ON core.model_price_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- O(1) atomic budget counters + burn-rate pacing watermarks.
-- Money is stored as exact integer micros (1 EUR/USD = 1,000,000 micros).
CREATE TABLE core.usage_budget_counters (
  counter_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL,
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  scope_id uuid,
  window_kind text NOT NULL,
  window_start timestamptz NOT NULL,
  window_end timestamptz NOT NULL,
  currency text NOT NULL,
  token_limit bigint,
  cost_limit_micros bigint,
  tokens_used bigint NOT NULL DEFAULT 0,
  tokens_reserved bigint NOT NULL DEFAULT 0,
  cost_used_micros bigint NOT NULL DEFAULT 0,
  cost_reserved_micros bigint NOT NULL DEFAULT 0,
  pacing_watermark_pct smallint NOT NULL DEFAULT 0,
  last_pacing_signal_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE NULLS NOT DISTINCT (scope_type, tenant_id, scope_id, window_kind, window_start, currency),
  CONSTRAINT usage_budget_counters_scope_type_check
    CHECK (scope_type IN ('agent', 'agent_group', 'tenant', 'system')),
  CONSTRAINT usage_budget_counters_scope_tenant_check CHECK (
    (scope_type = 'system' AND tenant_id IS NULL)
    OR (scope_type <> 'system' AND tenant_id IS NOT NULL)
  ),
  CONSTRAINT usage_budget_counters_scope_id_check CHECK (
    (scope_type IN ('agent', 'agent_group') AND scope_id IS NOT NULL)
    OR (scope_type IN ('tenant', 'system'))
  ),
  CONSTRAINT usage_budget_counters_window_kind_check
    CHECK (window_kind IN ('daily', 'rolling_hour', 'monthly', 'window')),
  CONSTRAINT usage_budget_counters_window_bounds_check CHECK (window_end > window_start),
  CONSTRAINT usage_budget_counters_currency_check CHECK (currency IN ('EUR', 'USD')),
  CONSTRAINT usage_budget_counters_limits_check CHECK (
    (token_limit IS NULL OR token_limit >= 0)
    AND (cost_limit_micros IS NULL OR cost_limit_micros >= 0)
  ),
  CONSTRAINT usage_budget_counters_usage_check CHECK (
    tokens_used >= 0
    AND tokens_reserved >= 0
    AND cost_used_micros >= 0
    AND cost_reserved_micros >= 0
  ),
  CONSTRAINT usage_budget_counters_watermark_check
    CHECK (pacing_watermark_pct BETWEEN 0 AND 100)
);
CREATE INDEX usage_budget_counters_lookup_idx
  ON core.usage_budget_counters (scope_type, tenant_id, scope_id, window_end DESC);
ALTER TABLE core.usage_budget_counters OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.usage_budget_counters FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.usage_budget_counters TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.usage_budget_counters');
CREATE POLICY usage_budget_counters_isolation ON core.usage_budget_counters
  USING (
    (scope_type = 'system' AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  )
  WITH CHECK (
    (scope_type = 'system' AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );

-- Atomic O(1) budget reservation helper returning updated utilization and pacing tier.
CREATE FUNCTION core.reserve_usage_budget(
  p_scope_type text,
  p_tenant_id uuid,
  p_scope_id uuid,
  p_window_kind text,
  p_window_start timestamptz,
  p_window_end timestamptz,
  p_currency text,
  p_reserve_tokens bigint,
  p_reserve_cost_micros bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.usage_budget_counters%ROWTYPE;
  v_next_tokens bigint;
  v_next_cost bigint;
  v_token_pct integer := 0;
  v_cost_pct integer := 0;
  v_watermark smallint := 0;
BEGIN
  IF p_reserve_tokens < 0 OR p_reserve_cost_micros < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'negative budget reservation');
  END IF;
  IF p_scope_type <> 'system' AND NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;

  SELECT *
    INTO v_row
    FROM core.usage_budget_counters
   WHERE scope_type = p_scope_type
     AND tenant_id IS NOT DISTINCT FROM p_tenant_id
     AND scope_id IS NOT DISTINCT FROM p_scope_id
     AND window_kind = p_window_kind
     AND window_start = p_window_start
     AND currency = p_currency
     FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO core.usage_budget_counters (
      scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency,
      tokens_reserved, cost_reserved_micros
    ) VALUES (
      p_scope_type, p_tenant_id, p_scope_id, p_window_kind, p_window_start, p_window_end,
      p_currency, p_reserve_tokens, p_reserve_cost_micros
    )
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
      'counterId', v_row.counter_id,
      'allowed', true,
      'pacingWatermarkPct', 0,
      'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved,
      'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros
    );
  END IF;

  v_next_tokens := v_row.tokens_used + v_row.tokens_reserved + p_reserve_tokens;
  v_next_cost := v_row.cost_used_micros + v_row.cost_reserved_micros + p_reserve_cost_micros;

  IF (v_row.token_limit IS NOT NULL AND v_next_tokens > v_row.token_limit)
     OR (v_row.cost_limit_micros IS NOT NULL AND v_next_cost > v_row.cost_limit_micros) THEN
    RETURN jsonb_build_object(
      'counterId', v_row.counter_id,
      'allowed', false,
      'reason', 'budget_exceeded',
      'pacingWatermarkPct', 100,
      'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved,
      'tokenLimit', v_row.token_limit,
      'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros,
      'costLimitMicros', v_row.cost_limit_micros
    );
  END IF;

  IF v_row.token_limit IS NOT NULL AND v_row.token_limit > 0 THEN
    v_token_pct := LEAST(100, ((v_next_tokens * 100) / v_row.token_limit)::integer);
  END IF;
  IF v_row.cost_limit_micros IS NOT NULL AND v_row.cost_limit_micros > 0 THEN
    v_cost_pct := LEAST(100, ((v_next_cost * 100) / v_row.cost_limit_micros)::integer);
  END IF;
  v_watermark := GREATEST(v_token_pct, v_cost_pct)::smallint;

  UPDATE core.usage_budget_counters
     SET tokens_reserved = tokens_reserved + p_reserve_tokens,
         cost_reserved_micros = cost_reserved_micros + p_reserve_cost_micros,
         pacing_watermark_pct = GREATEST(pacing_watermark_pct, v_watermark),
         updated_at = clock_timestamp()
   WHERE counter_id = v_row.counter_id
   RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'counterId', v_row.counter_id,
    'allowed', true,
    'pacingWatermarkPct', v_row.pacing_watermark_pct,
    'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved,
    'tokenLimit', v_row.token_limit,
    'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros,
    'costLimitMicros', v_row.cost_limit_micros
  );
END;
$$;
ALTER FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint)
  TO agentdb_api, agentdb_coordinator;

-- Atomic O(1) settlement converting reserved usage into actual consumed tokens and micros.
CREATE FUNCTION core.settle_usage_budget(
  p_counter_id uuid,
  p_release_tokens bigint,
  p_actual_tokens bigint,
  p_release_cost_micros bigint,
  p_actual_cost_micros bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.usage_budget_counters%ROWTYPE;
BEGIN
  IF p_release_tokens < 0 OR p_actual_tokens < 0
     OR p_release_cost_micros < 0 OR p_actual_cost_micros < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'negative budget settlement');
  END IF;

  SELECT *
    INTO v_row
    FROM core.usage_budget_counters
   WHERE counter_id = p_counter_id
     FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'usage budget counter');
  END IF;

  IF v_row.scope_type <> 'system' AND NOT core.tenant_visible(v_row.tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;

  UPDATE core.usage_budget_counters
     SET tokens_reserved = GREATEST(0, tokens_reserved - p_release_tokens),
         tokens_used = tokens_used + p_actual_tokens,
         cost_reserved_micros = GREATEST(0, cost_reserved_micros - p_release_cost_micros),
         cost_used_micros = cost_used_micros + p_actual_cost_micros,
         updated_at = clock_timestamp()
   WHERE counter_id = p_counter_id
   RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'counterId', v_row.counter_id,
    'tokensUsed', v_row.tokens_used,
    'tokensReserved', v_row.tokens_reserved,
    'costUsedMicros', v_row.cost_used_micros,
    'costReservedMicros', v_row.cost_reserved_micros,
    'pacingWatermarkPct', v_row.pacing_watermark_pct
  );
END;
$$;
ALTER FUNCTION core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint)
  TO agentdb_api, agentdb_coordinator;
