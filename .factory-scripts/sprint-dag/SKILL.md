---
name: sprint-dag-edit
description: Edit sprint tickets (add/change dependencies, resources, unlocks) and recompile the manifest. Use when the user asks to change the sprint plan, add a dependency, split a ticket, change a resource lock, or recompile the sprint manifest.
---

You are editing the Sprint DAG — the directed graph of implementation tickets that the scheduler uses to determine what work is ready.

## Architecture (three layers)

| Layer                        | File(s)                                      | Who writes it                                                |
| ---------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| **Tickets** (plan)           | `docs/sprints/{sprint}/tasks/**/*.md`        | You or a human, in a normal PR                               |
| **Manifest** (compiled plan) | `docs/sprints/{sprint}/sprint-manifest.json` | The compiler (`.factory-scripts/sprint-dag/parse-tasks.mjs`) |
| **State** (progress)         | `docs/sprints/{sprint}/state.json`           | Scheduler App only                                           |

All sprint-specific paths, org/repo identity, and compiler inputs are defined in:

```
.factory-scripts/sprint-dag/config.yaml
```

Read that file first to know the current sprint name, task root, manifest path, and compiler input files.

## When to use this skill

- User says "add a dependency to ticket X"
- User says "change resources on Y"
- User says "split ticket Z into two"
- User says "recompile the manifest"
- User says "the schedule is wrong" (means the tickets need fixing, not state.json)

## Ticket frontmatter format

Each ticket is a markdown file under `tasks/phase-{x}/`. The compiler reads YAML frontmatter:

```yaml
---
id: A-001
title: Short title
phase: A
kind: implementation
dependencies:
  - A-000
  - 001I
unlocks:
  - A-002
  - A-003
resources:
  - lockfile:pnpm
  - workflow:continuous-integration
profile: full-stack
stage: 1
---
```

Key fields:

- **id**: Unique ticket identifier (pattern: `00[1-9][A-Z]{1,2}` for Phase 0, or `[A-G]-\d{3}` for implementation phases)
- **dependencies**: List of ticket IDs that must be completed before this one is ready
- **unlocks**: List of ticket IDs that become unblocked when this one completes
- **resources**: Exclusive resource locks. Two tickets sharing a resource cannot run concurrently
- **profile**: Capability profile for the agent executing this ticket (from profile evidence file)
- **stage**: Canonical implementation stage (from stage policy)

## Editing workflow

### 1. Read config

```bash
cat .factory-scripts/sprint-dag/config.yaml
```

Identify the current sprint paths and compiler inputs.

### 2. Edit the ticket(s)

Change frontmatter fields. Rules:

- `dependencies` / `unlocks` must be symmetric: if A depends on B, B must unlock A
- `resources` must use declared resource names (check existing tickets for the vocabulary)
- `id` must match the filename pattern
- Do not edit `state.json` — that is the scheduler's job

### 3. Recompile the manifest

```bash
node .factory-scripts/sprint-dag/parse-tasks.mjs
```

This reads all tickets plus the compiler input files (authority, policy, map, profiles) from `config.yaml` and writes `sprint-manifest.json`.

### 4. Validate the graph

```bash
node .factory-scripts/sprint-dag/validate-graph.mjs
```

This checks for cycles, orphans, invalid references, and policy violations.

### 5. Verify determinism

```bash
node .factory-scripts/sprint-dag/parse-tasks.mjs --check
```

`--check` mode compiles in memory and compares against the committed file. It never writes. Use it to confirm the output is not stale.

### 6. Commit together

The ticket edit and the recompiled manifest go in the same PR. Never commit a ticket change without recompiling. Never commit a stale manifest.

## Compiler inputs explained

These files feed into `parse-tasks.mjs`. They are stable after Phase 0 and rarely change:

| Config key           | What it is                                                                            |
| -------------------- | ------------------------------------------------------------------------------------- |
| `compiler.authority` | Normative manifest — version and checksum of the canonical spec the sprint implements |
| `compiler.policy`    | Stage policy seed — maps each stage number to allowed ticket kinds and constraints    |
| `compiler.map`       | Final stage map — assigns every ticket to a canonical stage                           |
| `compiler.profiles`  | Capability profiles — declares what tools/permissions each agent profile has          |

If you need to change these (rare), update both the evidence file and `config.yaml`.

## Common operations

### Add a dependency

1. Open the target ticket, add the ID to `dependencies:`
2. Open the prerequisite ticket, add the target ID to `unlocks:`
3. Recompile + validate

### Remove a dependency

Reverse of above. Remove from both sides.

### Add a new ticket

1. Create `tasks/phase-{x}/{id}-{slug}.md` with full frontmatter
2. Wire `dependencies` / `unlocks` symmetrically with related tickets
3. Recompile + validate

### Change resource locks

1. Edit the `resources:` list in the ticket
2. Recompile (the scheduler uses this to avoid concurrent conflicts)

### Split a ticket

1. Create the new ticket file(s)
2. Redistribute dependencies/unlocks so the original's consumers point to the right half
3. The original keeps early deps; the new ticket depends on the original (or vice versa)
4. Recompile + validate

## What NOT to do

- Do not hand-edit `sprint-manifest.json` — it is a compiled artifact
- Do not hand-edit `state.json` — it is the scheduler's attested scoreboard
- Do not change compiler input files without understanding the Phase 0 evidence chain
- Do not create cycles (A depends on B depends on A)
- Do not leave dangling unlocks (X unlocks Y but Y does not list X in dependencies)

## After editing

The scheduler sees the updated manifest on its next cron run and recomputes the frontier. Live protection checks run only when the GitHub Actions variable `SCHEDULER_DRY_RUN` is the literal string `false`. Any other value (or a missing variable) stays observational.

```bash
gh variable set SCHEDULER_DRY_RUN --repo <org>/<repo> --body "false"   # live
gh variable set SCHEDULER_DRY_RUN --repo <org>/<repo> --body "true"    # pause
```
