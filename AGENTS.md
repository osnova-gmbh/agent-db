# AgentDB agent rules

## Feature work goes to staging

Base the feature branch on current `origin/staging`. Run the tests affected by
your edits, commit, and use `pnpm check:staging` to exercise the same focused
selection as hosted CI against the merge base. Push the feature branch and open
`gh pr create --base staging`. Do not push directly to staging. Require the
`staging-checks` status before merging, including through the merge queue.

The focused check reports its selected tests. Add a focused regression if
there is no applicable test. External Runtime wheel and cross-repository
checks require their actual consumer environment. Record that evidence in the
PR when those fixtures change. Do not claim cross-repository acceptance from
the staging check.

Hosted `staging-checks` is a light gate: format, lint, type check, unit tests,
the changed-file rules of `pnpm check:staging` (unit, contract and architecture
style tests only, `STAGING_LIGHT=1`), append-only migrations and Python client
freshness. PostgreSQL, object-store, backup-restore, end-to-end and the
operator-lifecycle proof run for pull requests into `main`, pushes to `main`,
the merge queue and manual dispatch.

## Promote a batch to main

Open one `staging` to `main` promotion PR. Hosted CI must pass all suites on
the candidate merge tree, including PostgreSQL, backup/restore and end-to-end.
If a job fails, repair it on staging and rerun the affected check. A successful
promotion can reuse the verified tree on the resulting push to main.

Keep `git config core.hooksPath .githooks` enabled. Only a direct Git push to
`refs/heads/main` requires a local `pnpm pre-pr --postgres` pass for the exact
checked-out tree. The hook verifies the receipt without starting tests.
Leave main protection enabled and do not bypass the hook.

## Keep infrastructure details out of this repository

This repository is public. Do not put VPS or cloud provider names, server names,
hostnames, IP addresses, data-centre or region codes, private domain names or
tailnet names in files, branch names, commit messages or PR texts. Write "the VPS",
"the provider", `example.com` or a documentation address (`192.0.2.x`,
`198.51.100.x`, `203.0.113.x`) instead. When code or a runbook needs the real value,
read it from configuration (an environment variable or a private file) and fail with a
clear message when it is unset. The same applies to the names of people and to paths
from a personal machine.
