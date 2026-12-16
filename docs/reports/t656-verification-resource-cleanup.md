# Decision 2fmbxc3g: verification-resource cleanup

Inspected input head `5f4038c4555d0f2c7e16b139b0516334c6e5d856` in the isolated
cloud checkout. No tests, migrations, financial operations or resident services
were run for this cleanup. Diagnosis of the unchanged process-helper failure is
dropped as an optional extra; the existing evidence shows no affected fallback
assertion. This report distinguishes that unresolved helper behavior from actual
resources created by this thread.

## What the verification created

- The [retained audit driver](t656-isolated-audit-command.txt#L4) creates a
  `t656-audit-<label>-*` temporary execution directory. It extracts the workflow,
  creates a Docker wrapper, invokes bash synchronously with `subprocess.run`
  (line 21) and exits with its return code. It does **not** remove that temporary
  directory: its corepack/pnpm-store caches and scripts were real leftovers.
- The extracted [workflow:42-49](../../.github/workflows/ci.yml#L42) creates
  caches/store below RUNNER_TEMP and uses `docker run --rm`; its /repo and /tmp
  are tmpfs. The [retained results](t656-isolated-audit-results.json) record
  main-before exit 1 and patched-after exit 0. Those exits alone do not prove
  cleanup, so current resource inventory was checked as well.
- The [PostgreSQL probe](t656-runtime-probe-command.txt#L28) uses a task-random
  container, loopback port and tmpfs data. Its finally block (lines 44-47) calls
  `docker rm --force --volumes` and removes the temporary Node probe. The
  [actual output](t656-runtime-probe-output.txt) records `docker cleanup exit 0`.
- Three detached worktrees were created for audit/base/head comparison; their
  paths/revisions are recorded in the [audit results](t656-isolated-audit-results.json)
  and [comparison records](t656-process-comparison/results.json). They remained
  after execution, although clean. Temporary PR payloads and local scripts/config
  also remained. Committed reports and raw evidence logs are intentional records,
  not running verification resources.

## Inspected and removed

Before removal, `git worktree list --porcelain`, exact HEAD checks and
`git -C <path> status --porcelain --untracked-files=all` verified these clean,
thread-owned detached worktrees:

| Path                         | Verified revision                        | Result                        |
| ---------------------------- | ---------------------------------------- | ----------------------------- |
| /workspace/t656-audit-main   | 8c2429d41fcf07189934a129abace65cb9e10721 | git worktree remove succeeded |
| /workspace/t656-process-base | 8c2429d41fcf07189934a129abace65cb9e10721 | git worktree remove succeeded |
| /workspace/t656-process-head | d0f3d70cdbcea6c009955b36c3f8f86fd34c099e | git worktree remove succeeded |

Removed the positively identified audit execution directories
`/tmp/t656-audit-main-before-nqnslebd` and
`/tmp/t656-audit-patched-after-xbzfobu8`, after checking each was a real directory
with the driver's audit.sh and bin/docker wrapper. Also removed the obsolete
fixture-typecheck configuration, local audit/probe Python script copies, and
scratch PR request payloads. Committed command/output artifacts and raw evidence
logs were preserved. No shared repository, branch, dependency store or unrelated
Docker resource was removed; the main task checkout and required pinned sibling
repositories remain.

## Post-cleanup observations

Managed Docker socket used explicitly, with Docker host/context overrides unset.
Commands and observations:

```text
docker --host=unix:///var/run/docker.sock ps -aq: 0 containers
docker --host=unix:///var/run/docker.sock volume ls --filter name=t656 -q: 0
docker --host=unix:///var/run/docker.sock network ls --filter name=t656 -q: 0
/proc scan: [] live identifiable verification processes
/tmp/t656-audit-*-*/audit.sh: 0 execution directories
git worktree list --porcelain: only /workspace/osnova-gmbh/agent-db
```

The /proc scan excluded its own command ancestry and zombies; it checked task
path/command markers, exact historical Node sleeper code and task-checkout
Vitest/tsc processes, without printing command-line secrets. No matching live
verification process was found, so no PID was killed. This is bounded current
inventory, not attribution of every unrelated/zombie process or proof of a
universal termination algorithm.

The generic `agentdb-postgres:17` image remains cached at
`sha256:4ad81f72475d54834d03eb3e643dbc2dcf85bfbe543a5480aa1436facf774632`.
Its tag is not task-specific and exclusive ownership before the build was not
established; no shared image/cache pruning was performed. It is not a running
database or outstanding test deployment. The pinned public audit image and
normal package/build caches likewise are not live verification resources.

## Meaning for the original fallback

“Cleanup safety remains unproved” refers to the historical process helper's
`pidAlive(grandchild)` assertion, not an observed currently running task server
or container. The original 1116/1 and controlled head/base 13/1 results remain
unchanged and unexplained; successful present inventory does not fix that helper
or prove distributed worker exclusion. It does verify that no identifiable live
verification process/container or task-named volume/network remains, and the
known disposable execution/worktree leftovers have been removed.

No affected synthetic regression or tooling-repair deliverable was found. The
original bounded fallback remains complete; no actual resource-cleanup requirement
is outstanding. Recovery is unimplemented; missing exact acquisition/grant/session
contracts, four skipped heavy jobs, installation-only PostgreSQL refusal, failed
optional workspace check and unperformed resident acceptance retain their limits.
This change is documentation only; production recovery code and prompts are
unchanged. No migration, financial write, deployment, merge or other agent.
