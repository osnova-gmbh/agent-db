# AgentDb Factory Slice A Execution Handoff

**Purpose:** This file is an executable handoff for the next Cursor agent.  
**User authorization:** Create and initialize the local AgentDb repository,
commit its bootstrap, run Factory for Slice A, monitor it continuously, fix
recoverable failures, and verify the Slice A gate. Do not proceed to Slice B.

---

## 1. Existing repository state

The eventual AgentDb documentation branch should be based on `main`, but the
current local bootstrap branch is temporarily stacked on the RAG remediation
branch so the dirty working tree could be preserved safely:

- branch: `fix/rag-retrieval-remediation`;
- remote branch: `origin/fix/rag-retrieval-remediation`;
- pull request: [#38](https://github.com/osnova-gmbh/cogit-core/pull/38);
- PR base: `main`;
- PR state when this handoff was written: open and mergeable, with no reported
  checks or review decision;
- the branch was 13 commits ahead of `origin/main` and zero behind;
- there is no active `origin/dev` branch (only an archived dev branch).

The previous agent created `feat/agent-db-bootstrap` from that pushed head and
committed this handoff there. It is a stacked local branch. Do not push its
AgentDb commits into PR #38. Factory can run immediately because `agent-db/` is
an ignored standalone repository, but do not open an AgentDb documentation PR
until PR #38 is merged and this branch has been cleanly rebased/cherry-picked
onto updated `main`.

Before changing anything, run:

```powershell
Set-Location C:\cogit\cogit-core
git status --short --branch
git branch -vv
```

If the branch is not the dedicated AgentDb bootstrap branch, stop and establish
why before writing. Do not reset or discard work.

---

## 2. Normative specification

Factory and all coding agents must read the complete set:

- `C:\cogit\cogit-core\docs\proposals\012-agent-db.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\01-research-and-current-state.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\02-architecture.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\03-schema.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\04-database-contracts-and-security.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\05-coordination-and-long-running-cases.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\06-compatibility-and-migration.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\07-packaging-and-roadmap.md`

Locked decisions must not be reopened:

1. AgentDb is the only durable agent-platform database.
2. The protected platform schema is `core`.
3. There is no production `cogit_rt_*` database.
4. There is no permanent `cogit_saas` schema.
5. pg-boss is transport, not semantic work state.
6. Agents receive AgentDb API credentials, never PostgreSQL credentials.
7. Tenant modules cannot alter `core` and every object uses its immutable
   `mod_<id>__` prefix.
8. Model queries are durable asynchronous work; synchronous `/query` is
   retired.

---

## 3. Preflight

### 3.1 Do not duplicate a Factory run

Inspect existing Cursor terminals before starting. Look for:

- a running `factory build`, `factory init`, or `factory continue`;
- an existing AgentDb monitoring loop;
- a partially created `C:\cogit\cogit-core\agent-db`.

If AgentDb already exists, inspect its Git and Factory state rather than
reinitializing it:

```powershell
Set-Location C:\cogit\cogit-core\agent-db
git status --short --branch
factory status --json
```

Never run `factory reset --force` without fresh explicit user approval.

### 3.2 Verify Factory

The executable implementation is the current Factory CLI in:

```text
C:\AI\_experiments\osnova-attractor\factory
```

`docs/factory-v2` is research, not the executable CLI.

Verify:

```powershell
node --version
factory --help
factory plan --help
factory build --help
```

Node must be 22.x. If `factory` is unavailable:

```powershell
Set-Location C:\AI\_experiments\osnova-attractor
pnpm install
pnpm -r build
Set-Location .\factory
pnpm link --global
```

Verify required environment variables without printing values:

```powershell
[bool]$env:AZURE_OPENAI_API_KEY
[bool]$env:AZURE_OPENAI_BASE_URL
[bool]$env:OPENROUTER_API_KEY
```

If a required key is absent, report the exact missing variable and stop. Do not
search files for credentials.

---

## 4. Create the local standalone AgentDb repository

The product name is `agent.db`; the directory/repository name is `agent-db` to
match Proposal 012.

Create it inside `cogit-core` as a temporarily ignored standalone Git
repository:

```powershell
Set-Location C:\cogit\cogit-core
New-Item -ItemType Directory -Path .\agent-db
Set-Location .\agent-db
git init -b main
```

It is ignored by the parent repository until Slice A passes and a remote exists.
At that point it can be converted to the `cogit-core/agent-db` submodule; do not
do that during this run.

Create and commit before Factory creates worktrees:

### `.gitignore`

```gitignore
.env
.factory.db
.factory.db-*
.factory-spaces/
.factory-artifacts/
.factory-logs/
.factory-tasks/
.factory-evals/
.factory-library/
.factory-tmp/
node_modules/
dist/
coverage/
*.log
```

### `README.md`

State that AgentDb is the standalone implementation of Cogit Proposal 012 and
link the normative files by absolute local path for this first run.

### Factory configuration

Run:

```powershell
factory config init
```

Update `orchestrator.yaml` so `sprint.base_branch` is `main`, not the Factory
default `dev`.

Commit only the bootstrap/configuration files. Do not commit `.env` or Factory
runtime state.

---

## 5. Create `init-slice-a.md`

Create this file in the AgentDb repository:

```markdown
# AgentDb Slice A: repository and executable contract

## Normative authority

Read every file listed in:
C:\cogit\cogit-core\docs\runbooks\agent-db-factory-slice-a.md
section "Normative specification".

Do not replace the specification with a summary.

## Locked decisions

- AgentDb is the only durable agent-platform database.
- The protected platform schema is core.
- No cogit_rt_* or permanent cogit_saas schema.
- pg-boss is transport only.
- Agents have API credentials, not PostgreSQL credentials.
- Tenant modules cannot alter core and use mod_<id>__ prefixes.
- Model queries are durable and asynchronous.

## Scope: Slice A only

Implement Slice A from
07-packaging-and-roadmap.md section "A — Repository and contract":

- repository layout;
- PostgreSQL 17 image/profile;
- immutable SQL migration framework and checksums;
- migration advisory lock;
- ownership/deployment/runtime database roles;
- core bootstrap tables only;
- pg-boss version/spike integration boundary;
- API and coordinator process shells;
- separate core and queue connection pools;
- health/readiness/version probes;
- release manifest;
- OpenAPI v1 skeleton;
- local Compose bundle;
- contract/security test harnesses needed by the Slice A gate.

## Explicitly out of scope

- Full identity/product schema
- Query execution
- Work items, queue dispatches, or attempts
- Long-running case implementation
- Tenant module executor
- Cogit SaaS migration
- cogit-agent-sdk or cogit-runtime modifications
- Any synchronous model query route

## Required Slice A gate

The cycle is incomplete unless all are executable and passing:

1. Fresh Compose installation migrates and becomes ready.
2. Running migrations twice is safe.
3. Tampering with an applied migration checksum fails.
4. Role/grant snapshot proves API/coordinator are not owners, superusers, or
   BYPASSRLS.
5. API and coordinator start with separate core/queue credentials.
6. Queue credentials cannot read core and core credentials cannot read pgboss.
7. public is not writable by PUBLIC.
8. Release manifest reports core/API/Postgres/pg-boss dimensions independently.

## Execution constraints

- Use hierarchical planning.
- Cite the normative proposal section in every task.
- Keep security and migration tests blocking.
- Do not advance to Slice B.
- Do not declare completion based only on an LLM judge.
```

Commit `init-slice-a.md`.

---

## 6. Plan before execution

Run from the AgentDb repository:

```powershell
Set-Location C:\cogit\cogit-core\agent-db
factory plan .\init-slice-a.md --hierarchical
```

Review the plan before starting the build. Reject/replan if it:

- crosses into Slice B or later;
- introduces `agent_core`, `cogit_saas`, or `cogit_rt_*`;
- makes pg-boss tables the semantic work API;
- gives agent/runtime processes database credentials;
- omits migration, role, and negative security tests;
- copies Factory-v2 physical schemas into AgentDb;
- proposes application tables in `public`;
- silently resolves open ADRs not needed for Slice A.

Record material planning corrections in the AgentDb repository before running
the build.

---

## 7. Start Factory

Run Factory as a background/long-running command so Cursor can continue
monitoring:

```powershell
Set-Location C:\cogit\cogit-core\agent-db
factory build .\init-slice-a.md `
  --hierarchical `
  --max-cycles 3 `
  --max-workers 3 `
  --debug
```

Capture the shell/terminal ID and Factory run ID. Do not start a second build
when the first is merely slow.

Factory's `.factory.db` is implementation-orchestrator state. It is not part of
the AgentDb package and must remain ignored.

---

## 8. Mandatory recurring observation

Do not fire-and-forget the Factory run.

Read and follow the Cursor `loop` skill. In the local IDE, establish a monitored
two-minute loop with the equivalent prompt:

```text
Inspect the running AgentDb Factory Slice A build. Read new terminal output,
run factory status --json, inspect factory logs --last and Git/worktree state,
identify failures, repeated retries, merge conflicts, scope drift, unsafe
database/security decisions, or lack of progress. Fix recoverable issues and
resume the same run. Do not start another run, reset Factory state, proceed to
Slice B, or hide failed gates. Stop the loop only after Factory has terminated
and the Slice A gate has been verified.
```

Run that inspection once immediately, then every two minutes.

At every observation:

```powershell
factory status --json
factory logs --last
git status --short --branch
git worktree list
```

Also inspect the active Factory terminal for:

- unhandled exceptions;
- provider/rate-limit/authentication errors;
- the same task repeatedly retrying;
- merge conflicts or dirty abandoned worktrees;
- no output/progress for an unreasonable interval;
- tests marked advisory/skipped;
- LLM claims of completion without executable evidence;
- scope drift into later slices;
- weakening of RLS, roles, migration checks, or dual-pool isolation.

### Recovery rules

- Provider/transient failure: preserve `.factory.db`; use the same run and
  `factory continue .\init-slice-a.md`.
- Code/test failure: inspect the task worktree, fix the root cause, commit in the
  correct repository/branch, then resume the same run.
- Merge conflict: inspect both task and integration branches; resolve explicitly
  and rerun affected tests.
- Unsafe architecture/scope drift: interrupt with Ctrl+C, correct
  `init-slice-a.md`/plan, and resume deliberately.
- Apparent hang: confirm process and logs before terminating; preserve state.
- Never use `factory reset --force` without explicit user approval.

---

## 9. Verify completion manually

Factory completion is not the acceptance decision.

Run the target repository's documented commands and verify:

1. build and unit tests;
2. fresh `docker compose up`;
3. migration on empty database;
4. second migration is a no-op/safe;
5. changed checksum is rejected in a disposable test database;
6. API/coordinator readiness;
7. role/grant snapshot;
8. core/queue cross-credential negative tests;
9. release manifest values;
10. clean Git status except ignored Factory state.

Use a code-review and security-review pass on the final diff. Fix material
findings and rerun gates.

Commit the verified Slice A result in the standalone AgentDb repository. Do not
push or create a remote/submodule unless the user explicitly asks.

Stop and consume the monitoring loop/background completion notification.

Final handoff must report:

- AgentDb commit ID;
- Factory run ID and cycle/sprint result;
- exact commands/tests run and results;
- unresolved risks or skipped gates;
- whether Slice A passed;
- whether the repository is ready to receive a remote and become a submodule.
