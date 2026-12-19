# agent-db agent rules

## Test before every push and pull request

No branch is pushed and no pull request is opened until the pre-PR gate passes
for the exact commit:

```sh
git config core.hooksPath .githooks   # once per clone (pnpm install also sets it)
pnpm pre-pr                            # unit, contract, architecture, PostgreSQL 17
git push && gh pr create ...
```

`pnpm pre-pr` (`scripts/pre-pr-check.mjs`) runs the same suites as the CI jobs
`unit`, `contract`, `architecture` and, when Docker is reachable,
`database-integration` on PostgreSQL 17. It records `.git/pre-pr-pass.json` for
the HEAD tree. The `.githooks/pre-push` hook and the Claude Code hook in
`.claude/settings.json` refuse `git push` and `gh pr create` without a matching
pass. Any new commit needs a new pass. Do not bypass with `--no-verify`.

Without Docker the gate skips only the PostgreSQL suite and says so; CI's
`database-integration` job is then the PostgreSQL 17 evidence. Report which one
ran.
