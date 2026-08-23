# T03 — Create OpenAPI v1 skeleton

**Status:** Blocked
**Type:** Execution
**Effort:** S
**Repository:** `agent-db`
**Dependencies:** T02

## User story

As a platform consumer, I want the API service to serve an OpenAPI 3.1 document
at a known path so generated clients and developer tooling know the contract
surface.

## Context

- `07-packaging-and-roadmap.md` §8 requires an "OpenAPI v1 skeleton."
- Slice A does not implement query, work, or identity routes — the skeleton
  contains only probe paths and version metadata.
- Full API routes arrive in Slice B.

## Features

- `openapi.yaml` source file in `services/api/`.
- `GET /openapi.json` endpoint serving the compiled document.
- Paths: `/health`, `/ready`, `/version` (from T02).
- Info block: title, version `0.1.0-slice-a`, description.
- Components: empty schemas placeholder for Slice B.

## Acceptance criteria

- [ ] `services/api/openapi.yaml` validates against OpenAPI 3.1.
- [ ] `GET /openapi.json` returns the document with correct content-type.
- [ ] All probe routes from T02 are described.
- [ ] No Slice B routes (queries, runs, work, identities) exist.

## Testing

- [ ] Unit test: validate the YAML against OpenAPI 3.1 schema.
- [ ] Integration test: fetch `/openapi.json` → parse → assert paths match
      probe routes.

## Implementation guidance

- Keep it static — load and serve a compiled JSON from the YAML at startup.
- Use `yaml` package to parse at build time or serve the YAML directly.
- Do not add a code-generation step yet; that's Slice B.
