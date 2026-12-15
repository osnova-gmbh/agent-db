# Previously requested process-tree comparison

Retained because the user explicitly requested it in decision 3w3jul4h.
This annex is validation attribution evidence, not proof of queue ordering or
a prerequisite for accepting the blocked-contract fallback. No lifecycle fix
is included.

## Commands and results

Compared the requested PR head `d0f3d70cdbcea6c009955b36c3f8f86fd34c099e`
with its original default-branch base
`8c2429d41fcf07189934a129abace65cb9e10721` (verified merge base). This is the
unchanged main baseline for this task, not a claim about a newer moving main.
Created fresh detached worktrees, preserving the task branch:

```sh
git worktree add --detach /workspace/t656-process-head d0f3d70cdbcea6c009955b36c3f8f86fd34c099e
git worktree add --detach /workspace/t656-process-base 8c2429d41fcf07189934a129abace65cb9e10721
```

Ran these exact commands in each worktree, head first, then base:

```sh
corepack pnpm install --frozen-lockfile --offline
corepack pnpm build
corepack pnpm exec vitest run --project unit tests/workspace/shell-lifecycle.unit.test.ts
```

A single Python controller passed the same copied `os.environ` to every
subprocess, with `NODE_USE_ENV_PROXY=1` in both. Both used the same cloud machine,
task user, Node v24.22.3, pnpm 10.28.0 and Vitest 4.1.12. Dependencies were
independently installed from the same offline store and frozen lockfile, then
built with the same command. No concurrent test runs or source edits occurred.
Checkout path, revision and execution time necessarily differed; kernel
scheduling was not controlled. Both worktrees remained clean afterward.

[Recorded commands, exits and hashes](t656-process-comparison/results.json)
and complete command output are committed alongside this report.

| Check                           | PR head                     | Original main base          |
| ------------------------------- | --------------------------- | --------------------------- |
| Offline frozen install          | exit 0                      | exit 0                      |
| Build                           | exit 0                      | exit 0                      |
| Same 14-test process-shell file | exit 1; 13 passed, 1 failed | exit 1; 13 passed, 1 failed |
| Failing assertion               | line 300, grandchild alive  | line 300, grandchild alive  |
| Test duration                   | 801 ms                      | 765 ms                      |

Both [head output](t656-process-comparison/head-test.txt) and
[base output](t656-process-comparison/base-test.txt) report:

```text
killTree terminates a descendant process tree, not just the parent
AssertionError: expected true to be false
expect(pidAlive(grandchild)).toBe(false);
```

SHA-256 hashes match between checkouts for the test, process guard, package.json,
lockfile and Vitest configuration. Thus this observed failure is reproducible
without the PR changes under the controlled conditions. This narrows attribution;
it does not diagnose the root cause or prove the failure always occurs. No
lifecycle fix or suppression is introduced. Previous full local unit results
remain 1,116 passed / 1 failed; this comparison is two isolated 14-test runs, not
a rerun of the full suite. The previous 31 scoped passes are unchanged evidence.
