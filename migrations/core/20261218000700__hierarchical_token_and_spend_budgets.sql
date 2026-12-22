SET LOCAL check_function_bodies = off;

-- Model price versions and O(1) hierarchical token and spend budget counters.
CREATE TABLE core.model_price_versions (
  price_version text PRIMARY KEY,
  currency text NOT NULL,
  rates jsonb NOT NULL,
  content_sha256 bytea NOT NULL,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT model_price_versions_id_check CHECK (price_version ~ '^[a-z0-9][a-z0-9._-]{0,127}$'),
  CONSTRAINT model_price_versions_currency_check CHECK (currency IN ('EUR', 'USD')),
  CONSTRAINT model_price_versions_rates_check CHECK (jsonb_typeof(rates) = 'object' AND octet_length(rates::text) <= 65536),
  CONSTRAINT model_price_versions_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT model_price_versions_reviewer_check CHECK (reviewed_by ~ '^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$')
);
ALTER TABLE core.model_price_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.model_price_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.model_price_versions TO agentdb_api, agentdb_coordinator;
-- Canonical JSON (sorted keys, no whitespace), as the TypeScript canonical() helper writes it.
CREATE FUNCTION core.canonical_json(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE jsonb_typeof(p)
    WHEN 'object' THEN '{' || coalesce((SELECT string_agg(to_jsonb(k)::text || ':' || core.canonical_json(v),
      ',' ORDER BY k COLLATE "C") FROM jsonb_each(p) e(k, v)), '') || '}'
    WHEN 'array' THEN '[' || coalesce((SELECT string_agg(core.canonical_json(v), ',' ORDER BY n)
      FROM jsonb_array_elements(p) WITH ORDINALITY a(v, n)), '') || ']'
    ELSE p::text END $$;
-- Platform administrators publish an immutable price version; identical content is idempotent.
CREATE FUNCTION core.cmd_publish_model_price(p_version text, p_currency text, p_rates jsonb, p_reviewer text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_sha bytea := sha256(convert_to(core.canonical_json(
    jsonb_build_object('currency', p_currency, 'rates', p_rates)), 'UTF8'));
  v core.model_price_versions; v_new boolean := true;
BEGIN
  PERFORM core.require_scope('platform');
  INSERT INTO core.model_price_versions (price_version, currency, rates, content_sha256, reviewed_by)
  VALUES (p_version, p_currency, p_rates, v_sha, p_reviewer) ON CONFLICT (price_version) DO NOTHING
  RETURNING * INTO v;
  IF NOT FOUND THEN
    v_new := false;
    SELECT * INTO v FROM core.model_price_versions WHERE price_version = p_version;
    IF v.content_sha256 IS DISTINCT FROM v_sha THEN
      PERFORM core.fail_closed('version_conflict', 'price version already published with other content');
    END IF;
  END IF;
  RETURN jsonb_build_object('priceVersion', v.price_version, 'currency', v.currency,
    'contentSha256', encode(v.content_sha256, 'hex'), 'reviewedBy', v.reviewed_by,
    'reviewedAt', to_char(v.reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'deduplicated', NOT v_new);
END $$;
ALTER FUNCTION core.canonical_json(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_publish_model_price(text, text, jsonb, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.canonical_json(jsonb), core.cmd_publish_model_price(text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_publish_model_price(text, text, jsonb, text) TO agentdb_api;
CREATE TRIGGER model_price_versions_immutable
  BEFORE UPDATE OR DELETE ON core.model_price_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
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
  CONSTRAINT usage_budget_counters_scope_type_check CHECK (scope_type IN ('agent', 'agent_group', 'tenant', 'system')),
  CONSTRAINT usage_budget_counters_scope_tenant_check CHECK (
    (scope_type = 'system' AND tenant_id IS NULL) OR (scope_type <> 'system' AND tenant_id IS NOT NULL)),
  CONSTRAINT usage_budget_counters_scope_id_check CHECK (
    (scope_type IN ('agent', 'agent_group') AND scope_id IS NOT NULL) OR (scope_type IN ('tenant', 'system'))),
  CONSTRAINT usage_budget_counters_window_kind_check CHECK (window_kind IN ('daily', 'rolling_hour', 'monthly', 'window')),
  CONSTRAINT usage_budget_counters_window_bounds_check CHECK (window_end > window_start),
  CONSTRAINT usage_budget_counters_currency_check CHECK (currency IN ('EUR', 'USD')),
  CONSTRAINT usage_budget_counters_limits_check CHECK (
    (token_limit IS NULL OR token_limit >= 0) AND (cost_limit_micros IS NULL OR cost_limit_micros >= 0)),
  CONSTRAINT usage_budget_counters_usage_check CHECK (
    tokens_used >= 0 AND tokens_reserved >= 0 AND cost_used_micros >= 0 AND cost_reserved_micros >= 0),
  CONSTRAINT usage_budget_counters_watermark_check CHECK (pacing_watermark_pct BETWEEN 0 AND 100)
);
CREATE INDEX usage_budget_counters_lookup_idx
  ON core.usage_budget_counters (scope_type, tenant_id, scope_id, window_end DESC);
ALTER TABLE core.usage_budget_counters OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.usage_budget_counters FROM PUBLIC;
GRANT SELECT ON TABLE core.usage_budget_counters TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.usage_budget_counters');
-- System rows: platform scope, or the owner's reserve, settle and hook functions.
CREATE POLICY usage_budget_counters_isolation ON core.usage_budget_counters
  USING ((scope_type = 'system' AND (core.current_scope() = 'platform' OR current_user = 'agentdb_owner'))
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id)))
  WITH CHECK ((scope_type = 'system' AND (core.current_scope() = 'platform' OR current_user = 'agentdb_owner'))
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id)));
-- Outside platform scope (and outside migrator or superuser sessions) usage only grows: no reset,
-- no limit or identity change, no system row and no preset limit or usage on a new row.
CREATE FUNCTION core.guard_usage_budget_counter() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (CASE TG_OP WHEN 'INSERT' THEN NEW.scope_type = 'system' OR NEW.token_limit IS NOT NULL
        OR NEW.cost_limit_micros IS NOT NULL OR NEW.tokens_used <> 0 OR NEW.cost_used_micros <> 0
      ELSE NEW.tokens_used < OLD.tokens_used OR NEW.cost_used_micros < OLD.cost_used_micros
        OR NEW.pacing_watermark_pct < OLD.pacing_watermark_pct
        OR ROW(NEW.counter_id, NEW.scope_type, NEW.tenant_id, NEW.scope_id, NEW.window_kind,
          NEW.window_start, NEW.window_end, NEW.currency, NEW.token_limit, NEW.cost_limit_micros)
        IS DISTINCT FROM ROW(OLD.counter_id, OLD.scope_type, OLD.tenant_id, OLD.scope_id,
          OLD.window_kind, OLD.window_start, OLD.window_end, OLD.currency, OLD.token_limit,
          OLD.cost_limit_micros) END)
     AND core.current_scope() IS DISTINCT FROM 'platform'
     AND NOT pg_catalog.pg_has_role(session_user, 'agentdb_owner', 'MEMBER') THEN
    PERFORM core.fail_closed('permission_denied', 'budget counter change requires platform scope');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_usage_budget_counter() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_usage_budget_counter() FROM PUBLIC;
CREATE TRIGGER usage_budget_counters_guard BEFORE INSERT OR UPDATE ON core.usage_budget_counters
  FOR EACH ROW EXECUTE FUNCTION core.guard_usage_budget_counter();

-- Atomic O(1) budget reservation returning updated utilization and pacing tier.
CREATE FUNCTION core.reserve_usage_budget(
  p_scope_type text, p_tenant_id uuid, p_scope_id uuid, p_window_kind text, p_window_start timestamptz,
  p_window_end timestamptz, p_currency text, p_reserve_tokens bigint, p_reserve_cost_micros bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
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

  SELECT * INTO v_row FROM core.usage_budget_counters
   WHERE scope_type = p_scope_type AND tenant_id IS NOT DISTINCT FROM p_tenant_id
     AND scope_id IS NOT DISTINCT FROM p_scope_id AND window_kind = p_window_kind
     AND window_start = p_window_start AND currency = p_currency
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
      'counterId', v_row.counter_id, 'allowed', true, 'pacingWatermarkPct', 0,
      'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved,
      'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros);
  END IF;
  v_next_tokens := v_row.tokens_used + v_row.tokens_reserved + p_reserve_tokens;
  v_next_cost := v_row.cost_used_micros + v_row.cost_reserved_micros + p_reserve_cost_micros;

  IF (v_row.token_limit IS NOT NULL AND v_next_tokens > v_row.token_limit)
     OR (v_row.cost_limit_micros IS NOT NULL AND v_next_cost > v_row.cost_limit_micros) THEN
    RETURN jsonb_build_object(
      'counterId', v_row.counter_id, 'allowed', false, 'reason', 'budget_exceeded',
      'pacingWatermarkPct', 100, 'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved,
      'tokenLimit', v_row.token_limit,
      'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros,
      'costLimitMicros', v_row.cost_limit_micros);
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
    'counterId', v_row.counter_id, 'allowed', true, 'pacingWatermarkPct', v_row.pacing_watermark_pct,
    'tokensCommitted', v_row.tokens_used + v_row.tokens_reserved, 'tokenLimit', v_row.token_limit,
    'costCommittedMicros', v_row.cost_used_micros + v_row.cost_reserved_micros,
    'costLimitMicros', v_row.cost_limit_micros);
END;
$$;

-- Atomic O(1) settlement converting reserved usage into actual consumed tokens and micros.
CREATE FUNCTION core.settle_usage_budget(
  p_counter_id uuid, p_release_tokens bigint, p_actual_tokens bigint,
  p_release_cost_micros bigint, p_actual_cost_micros bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.usage_budget_counters%ROWTYPE;
BEGIN
  IF p_release_tokens < 0 OR p_actual_tokens < 0
     OR p_release_cost_micros < 0 OR p_actual_cost_micros < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'negative budget settlement');
  END IF;

  SELECT * INTO v_row FROM core.usage_budget_counters WHERE counter_id = p_counter_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'usage budget counter'); END IF;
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
    'counterId', v_row.counter_id, 'tokensUsed', v_row.tokens_used,
    'tokensReserved', v_row.tokens_reserved, 'costUsedMicros', v_row.cost_used_micros,
    'costReservedMicros', v_row.cost_reserved_micros, 'pacingWatermarkPct', v_row.pacing_watermark_pct);
END;
$$;
ALTER FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint)
  OWNER TO agentdb_owner;
ALTER FUNCTION core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint),
  core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.reserve_usage_budget(text, uuid, uuid, text, timestamptz, timestamptz, text, bigint, bigint),
  core.settle_usage_budget(uuid, bigint, bigint, bigint, bigint) TO agentdb_api, agentdb_coordinator;
