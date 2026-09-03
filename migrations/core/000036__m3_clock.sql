-- Test-only clock override. Production reads clock_timestamp() when unset.

CREATE TABLE core.test_clock (
  clock_key text PRIMARY KEY,
  now_at timestamptz,
  CONSTRAINT test_clock_key_check CHECK (clock_key = 'singleton')
);
ALTER TABLE core.test_clock OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.test_clock FROM PUBLIC;
GRANT SELECT ON TABLE core.test_clock TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.now()
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_guc text := current_setting('agentdb.now', true);
  v_row timestamptz;
BEGIN
  IF v_guc IS NOT NULL AND btrim(v_guc) <> '' THEN
    RETURN v_guc::timestamptz;
  END IF;
  SELECT now_at INTO v_row FROM core.test_clock WHERE clock_key = 'singleton';
  RETURN COALESCE(v_row, clock_timestamp());
END;
$$;
ALTER FUNCTION core.now() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.now() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.now() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.set_test_clock(p_now timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO core.test_clock (clock_key, now_at)
  VALUES ('singleton', p_now)
  ON CONFLICT (clock_key) DO UPDATE SET now_at = EXCLUDED.now_at;
  RETURN p_now;
END;
$$;
ALTER FUNCTION core.set_test_clock(timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.set_test_clock(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.set_test_clock(timestamptz) TO agentdb_api, agentdb_coordinator;
