# 001M: Implement GitHub Actions worker workflow

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001L`](001l-implement-scheduler-workflow.md)  
**Unlocks:** [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Build the workflow that executes a single task ticket dispatched by the scheduler. Each worker run takes a task ID, reads the ticket, generates the implementation, validates it, and creates a PR.

## Scope

### In scope

Create `.github/workflows/sprint-task-worker.yml`:

**Trigger:** `workflow_dispatch` with inputs:

- `task_id` (string, required): e.g. `A-018`
- `task_file` (string, required): relative path to the ticket Markdown
- `dry_run` (boolean, optional): validate without creating PR

**Jobs:**

1. **context** — Prepare execution context:
   - Checkout repository at `main` HEAD.
   - Read the ticket Markdown file.
   - Parse frontmatter for dependencies, resources, acceptance criteria.
   - Verify all dependency PRs are merged (check `state.json`).
   - If verification fails → mark `failed` in state, exit.

2. **generate** — Generate implementation:
   - Create a feature branch `sprint-001/{task_id}`.
   - Invoke the existing factory's generation step (`codex-factory.yml` reuse or equivalent).
   - The generation prompt is: the ticket body + architecture contract + normative excerpts referenced in the ticket.

3. **validate** — Validate outputs:
   - Run `pnpm check` (type-check, lint, format).
   - If the task is `kind: schema-leaf`, verify migration file exists at expected path.
   - If the task is `kind: test`, verify test files pass.
   - Run the ticket's acceptance criteria as checkable assertions where possible.

4. **publish** — Create PR:
   - Push branch.
   - Create PR with title `[Sprint-001/{task_id}] {ticket title}`.
   - Label with `sprint-001`, `phase-{X}`, `auto-generated`.
   - PR body includes: ticket link, acceptance criteria checklist, dependency list.

5. **report** — Update state:
   - On success: mark `dispatched` → keep (PR needs review/merge).
   - On failure: mark `failed`, include run URL in state.

**Integration with existing factory:**

- Reuse the `codex-factory.yml` prompt template logic if possible (context + spec + generate pattern).
- If the existing factory's context job is compatible, call it as a reusable workflow step.
- Otherwise, inline a simplified version (read ticket + referenced files).

### Out of scope

- Auto-merging PRs (human review required).
- Retry logic (scheduler re-dispatches on `failed` after manual state reset).
- Running the full database integration test suite (that's task-specific).

## Acceptance criteria

- [ ] Workflow accepts `task_id` and `task_file` inputs.
- [ ] Creates a correctly named branch and PR.
- [ ] PR body contains acceptance criteria checklist from the ticket.
- [ ] Validation job catches type errors and lint failures.
- [ ] State update reports success or failure.
- [ ] `dry_run` mode validates but does not push or create PR.
