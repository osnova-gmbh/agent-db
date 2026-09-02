-- The release manifest binds these six independent compatibility surfaces.
-- Versions are deliberately opaque: only non-empty exact matches are meaningful.

ALTER TABLE core.component_versions
  ADD CONSTRAINT component_versions_component_check
    CHECK (component IN ('product', 'schema', 'api', 'queue', 'openapi', 'sdk')),
  ADD CONSTRAINT component_versions_version_check
    CHECK (length(btrim(version)) > 0);

ALTER TABLE core.component_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.component_versions FROM PUBLIC;
REVOKE ALL ON TABLE core.component_versions FROM agentdb_api, agentdb_coordinator;
GRANT SELECT ON TABLE core.component_versions TO agentdb_api, agentdb_coordinator;
