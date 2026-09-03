# T08 — Wire CI workflow to pnpm verify + Docker gates

**Status:** Blocked
**Type:** Execution
**Effort:** M
**Repository:** `agent-db`
**Dependencies:** T05

## User story

As a CI maintainer, I want the GitHub Actions workflow to run both static checks
and Docker-based gate verification so merges to `main` cannot break Slice A.

## Context

- `.github/workflows/ci.yml` exists but may not run the Docker integration tests
  or the full gate script.
- `pnpm verify` (the `verify-pristine.mjs` script) runs format, lint, role/scope
  checks, typecheck, build, and non-Docker tests.
- Docker tests need a PostgreSQL service container.

## Features

- CI job 1: `pnpm verify` (static + non-Docker tests).
- CI job 2: Docker service container (PG 17) + full gate suite from T05.
- Matrix: Node 22 only.
- Fail on any gate failure.

## Acceptance criteria

- [ ] Push to `main` triggers both CI jobs.
- [ ] Job 1 runs all static gates and non-Docker tests.
- [ ] Job 2 provisions roles, migrates, installs queue, starts services, and
      runs `validate-foundation.mjs`.
- [ ] Red on any failure; green only if all gates pass.

## Testing

- [ ] Push a commit and verify both jobs pass.
- [ ] Intentionally break a gate and verify CI goes red.

## Implementation guidance

- Use `services: postgres:17` in the GitHub Actions job.
- Set the same env vars used by Compose (`POSTGRES_HOST_PORT`, passwords, etc).
- The gate script (T04) already uses env vars for connectivity.
- Do not add a job for Slice B or later work.
