-- Publish module platform contract 1.0: the versioned list of core objects that optional
-- database modules may use. A format-2 module declares this version instead of a range of
-- schema heads, so a core migration that leaves the listed objects alone needs no module
-- release. The digest is SHA-256 over the canonical JSON of the committed snapshot in
-- packages/module-kit/src/platform-contract-data.ts. A migration that changes a listed
-- object inserts the next version in the same file. Rows are immutable history.

CREATE TABLE core.module_platform_contracts (
  major integer NOT NULL CHECK (major BETWEEN 1 AND 999),
  minor integer NOT NULL CHECK (minor BETWEEN 0 AND 999),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (major, minor)
);
ALTER TABLE core.module_platform_contracts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.module_platform_contracts FROM PUBLIC;

CREATE TRIGGER module_platform_contracts_immutable
  BEFORE UPDATE OR DELETE ON core.module_platform_contracts
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

INSERT INTO core.module_platform_contracts (major, minor, sha256)
VALUES (1, 0, '7a668cde704aedcd13bd0550a9408146edc1521191a02d52711f254bdc895f20');
