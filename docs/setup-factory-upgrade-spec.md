# Setup-factory upgrade specification

## 1. Purpose

Upgrade the `osnova-core` `setup-factory` skill so that it installs a secure,
working Codex issue factory into repositories with different languages, package
roots, dependency sources, validation commands, and application servers.

Replace repository-specific manual workflow rewrites with a generated,
schema-validated repository profile. Preserve immutable candidate artifacts,
network-isolated validation, credential separation, path boundaries, and pull
request provenance.

Use the following repositories as implementation evidence:

- `osnova-gmbh/osnova-skillplane`: current `setup-factory` source and bundled
  assets.
- `osnova-gmbh/interview-analyzer`: mixed Python and Vite installation evidence.
- `osnova-gmbh/agent-db`: GitHub App publication, formatting, validation, and
  auto-merge evidence.

## 2. Current-state assessment

### 2.1 Confirmed installation failures

The `interview-analyzer` runs established the following facts:

1. The issue webhook fired, but the `context` job was skipped because
   `author_association` reported `CONTRIBUTOR`.
2. The actor nevertheless had live repository write permission.
3. Basename boundary matching rejected the legitimate application file
   `presentation/vite.config.ts`.
4. Baseline installation resolved the private `cogit-ui` dependency through
   SSH and failed without cross-repository credentials.
5. Rewriting SSH to HTTPS changed the failure from missing SSH authentication to
   missing authorization for the dependency repository.
6. The repository required independent Node and Python validation roots,
   separate pinned images, additional read-only dependency mounts, Vite startup
   arguments, and an application-specific browser scenario.

Evidence:

- [Boundary failure](https://github.com/osnova-gmbh/interview-analyzer/actions/runs/32880232232)
- [Private SSH dependency failure](https://github.com/osnova-gmbh/interview-analyzer/actions/runs/32881671434)
- [Under-scoped rewritten dependency request](https://github.com/osnova-gmbh/interview-analyzer/actions/runs/32882682267)

### 2.2 Confirmed skill defects

The current `setup-factory` skill and assets have these defects:

1. `codex-factory.yml` checks `author_association` in the job-level condition
   before executing its existing live permission check. A false association
   therefore prevents the authoritative check from running.
2. `codex-factory.yml` uses one generic `github.ref_name` default-branch guard
   for different event types.
3. `SKILL.md` and `enablement.md` require `FACTORY_TOKEN`, but the bundled
   workflows do not consume that secret.
4. The bundled workflow and validation runner assume one root npm package,
   Next-style startup, and port 3000.
5. `check-boundaries.mjs` applies most protected filenames by basename across
   the entire repository. This conflates factory controls, validation policy,
   dependency policy, and application configuration.
6. The browser fixture and prompt language assume an editor-like Next
   application.
7. The PR description hardcodes npm validation commands even after an installer
   adapts the validation implementation.
8. `pr-validation.yml` hardcodes `main`.
9. The repaired-candidate path is inconsistent: selection, evaluation, and
   publication consume the selected candidate artifact, while `scenario_test`
   downloads the original candidate artifact.
10. The skill instructs the installer to merge factory tests into the
    repository's `test` script, which can overwrite or distort an existing test
    contract.

### 2.3 Confirmed agent-db regression

The current `agent-db` repository contains
`scripts/factory/check-boundaries.mjs`, but neither
`codex-factory.yml` nor `pr-validation.yml` invokes it.

The App-authenticated publish job can therefore push and request automatic merge
for a generated patch without enforcing the intended control-plane path
boundary. Repository permissions may independently reject some workflow-file
changes, but that does not protect prompts, trusted scripts, schemas, or other
factory controls.

Do not use the current `agent-db` workflow as the complete shared template until
boundary enforcement is restored.

## 3. Decisions

### 3.1 Generate one repository profile

Generate one checked-in
`.github/codex/repository-profile.json` during installation.

Validate it against a bundled
`.github/codex/schemas/repository-profile.schema.json`.

Do not ship duplicated complete workflows for `npm-next`,
`npm-vite-subdir`, `python-only`, and `python+vite`. Static workflow profiles
would duplicate security-sensitive trigger, credential, provenance, and
publication logic and would drift independently.

Treat the generated repository profile and its schema as immutable factory
controls.

### 3.2 Use webhook metadata only for routing

Use event payload fields to determine event shape, target issue, command, bot
loop prevention, and default-branch workflow provenance.

Do not use `author_association` as authorization.

Run the live collaborator permission query as the first executable security
step:

```text
GET /repos/{owner}/{repo}/collaborators/{actor}/permission
```

Accept only `admin`, `maintain`, or `write`. Fail the run before checkout,
third-party actions, model secrets, artifacts, or write operations for every
other result.

Treat the issue body and all comments as untrusted requirements text even when
the triggering actor is trusted. Authorize `/approve`, `/retry`, and other
control commands using the live permission of the actor who triggered the
current event.

### 3.3 Use event-specific default-branch guards

Use the behavior proven in the working `agent-db` factory:

- `workflow_dispatch`: require
  `github.ref == refs/heads/{repository.default_branch}`.
- `issues`: require
  `github.ref == refs/heads/{repository.default_branch}`.
- `issue_comment`: require `github.workflow_ref` to identify
  `.github/workflows/codex-factory.yml` on the repository default branch.

Do not restore one shared `github.ref_name` condition.

Do not claim that the current `agent-db` factory uses `workflow_ref` for issue
opening. It currently uses `github.ref` for `issues` and
`workflow_dispatch`, and reserves `workflow_ref` for `issue_comment`.

### 3.4 Separate credential domains

Use separate credentials for publication and private dependency access.

#### Publisher credential

Use a short-lived GitHub App installation token.

Scope the token to the target repository only. Request only:

- Contents: read and write
- Issues: read and write
- Pull requests: read and write

Create the token only in the `publish` job after the candidate has passed all
factory validation. Execute no generated candidate code after the token exists.

Use the App bot identity for commits, PR provenance, issue updates, and optional
protected auto-merge.

Use the existing variable and secret convention:

- `FACTORY_APP_ID`
- `FACTORY_APP_SLUG`
- `FACTORY_APP_BOT_ID`
- `FACTORY_APP_PRIVATE_KEY`

#### Dependency credential

Use a different credential with Contents read access only to the explicitly
declared private dependency repositories.

Prefer a separate read-only GitHub App. Permit a fine-grained PAT only as a
documented fallback.

Do not grant the dependency credential Issues, Pull requests, or target
repository write access.

Do not put the target repository and dependency repositories under one
write-capable `FACTORY_TOKEN`. Fine-grained PAT repository permissions apply to
every selected repository, so combining these purposes grants unnecessary write
access to dependency repositories.

Name the fallback secret `FACTORY_DEPENDENCY_TOKEN`.

### 3.5 Prepare dependencies before applying the candidate

Perform credentialed dependency preparation against the immutable base before
applying generated changes.

Use this order:

1. Checkout the immutable base without persisted credentials.
2. Mint or load the read-only dependency credential.
3. Fetch private dependencies with lifecycle scripts disabled when supported.
4. Store dependencies or package-manager caches in declared runner-temporary
   locations.
5. Delete temporary authenticated Git configuration and credential files.
6. Remove token variables from subsequent step environments.
7. Apply and boundary-check the candidate patch.
8. Mount prepared dependencies read-only into networkless validation
   containers.
9. Run approved lifecycle preparation without credentials and without network
   if the stack requires it.

Never mount authenticated Git configuration into candidate execution.

Never store a token-bearing URL or Git configuration in the workspace, cache,
artifact, validation log, or `$GITHUB_ENV`.

### 3.6 Treat private Git dependencies as an installation finding

Scan manifests and lockfiles for:

- `github:owner/repository`
- `git+ssh://`
- `ssh://git@github.com/`
- `git@github.com:owner/repository`
- Git submodules
- private npm registries
- other authenticated package sources

Resolve every GitHub repository to an explicit `owner/repository` allowlist in
the generated profile.

For supported GitHub SSH forms, install a temporary `insteadOf` rewrite that
uses HTTPS and the read-only dependency credential.

Reject undeclared private repositories.

Fail before the first model call when a declared private repository cannot be
read. Name the inaccessible repository in the error without printing the token
or authenticated URL.

Do not document organization-level `GITHUB_TOKEN` access as an alternative.
GitHub documents `GITHUB_TOKEN` as scoped to the workflow repository. Access to
another private repository requires a GitHub App token, PAT, deploy key, or
equivalent external credential.

### 3.7 Classify boundaries by security role

Replace broad basename matching with normalized exact paths, directory trees,
and explicit patterns generated from the repository profile.

#### Always protect factory controls

Protect:

- `.github/workflows/`
- `.github/codex/prompts/`
- `.github/codex/schemas/`
- `.github/codex/repository-profile.json`
- `scripts/factory/`
- `scripts/run-factory.mjs`
- agent and Codex control files
- credential and repository policy files

Enforce these boundaries:

1. after generation;
2. after repair;
3. after every artifact download and patch application;
4. in PR validation;
5. immediately before publication.

#### Protect dependency policy

Protect every discovered dependency manifest, lockfile, package-manager
configuration, submodule declaration, and dependency source configuration.

Protect nested manifests by exact discovered path rather than by assuming only
the repository root.

#### Protect validation policy

Protect files that decide which checks run or what qualifies as a pass,
including:

- test-runner configuration;
- lint policy;
- type-check policy;
- coverage thresholds;
- validation entrypoints;
- CI gate manifests.

Do not remove Vitest protection merely because Vite configuration is legitimate
application code. `vite.config.ts` commonly controls the application build;
`vitest.config.ts` can suppress tests and weaken the gate.

#### Permit application configuration

Permit application build and runtime configuration when it is explicitly
classified as product code, including repository-specific Vite, Next, PostCSS,
Tailwind, and runtime configuration.

Execute permitted application configuration only inside the isolated candidate
environment. Do not treat it as trusted merely because the boundary allows it.

### 3.8 Preserve one candidate identity

Assign every candidate artifact:

- base commit SHA;
- patch digest;
- run ID;
- run attempt;
- candidate kind (`initial` or `repaired`).

Require validation, evaluation, scenario generation, scenario execution,
attestation, PR publication, and merge eligibility to consume the same base SHA
and patch digest.

Change `scenario_test` to download
`${{ needs.candidate.outputs.artifact_name }}` instead of reconstructing the
initial candidate artifact name.

Reject any stage whose candidate identity differs.

### 3.9 Keep human review as the default publication policy

Define two explicit installation modes:

#### `human-review`

- Open the PR with the GitHub App identity.
- Open `needs-human` results as drafts.
- Require the configured status checks.
- Require at least one human approval.
- Never request auto-merge.

Use this mode by default.

#### `protected-auto-merge`

- Require explicit selection during installation.
- Open only deterministic passing candidates as review-ready.
- Require same-candidate attestation.
- Require all configured status checks.
- Require boundary enforcement at publication.
- Verify the default-branch ruleset does not allow the factory App to bypass
  required checks.
- Request auto-merge only after those conditions are true.

Do not let the advisory Codex verdict alone authorize merging.

### 3.10 Match factory validation to required CI

Include every required candidate check in the generated validation profile:

- format check;
- lint;
- static typing;
- unit tests;
- integration tests that can run in the isolated environment;
- build;
- packaging or wheel construction;
- factory controller tests.

Use one declarative command manifest for both factory validation and PR
validation. Do not maintain separate hardcoded command lists that can drift.

Fail installation when a required CI check has no corresponding factory
validation command unless the profile records an explicit, reviewed exception.

### 3.11 Generate lockfiles in the CI-compatible environment

Do not introduce a general rule that Windows-generated lockfiles are invalid.
Lockfiles are package-manager artifacts rather than operating-system artifacts.

Require the installer to:

1. use the repository's declared package-manager version;
2. generate or verify the lockfile in Linux when Linux Actions will consume it;
3. run the same frozen install command used by the workflow;
4. avoid introducing npm workspaces merely to host factory tooling;
5. preserve an existing workspace strategy when the repository already uses
   one.

Use `npm --prefix`, workspace commands, pnpm filters, or another mechanism
according to the detected repository topology.

### 3.12 Make browser scenarios profile-driven

Declare:

- whether a browser scenario is enabled;
- project root;
- build argument vector;
- start argument vector;
- host;
- port;
- readiness path;
- environment allowlist;
- fixture path.

Use `--host 0.0.0.0` for Vite profiles and `--hostname 0.0.0.0` only for
frameworks that support that option.

Replace the editor-specific fixture with a neutral browser-contract fixture.
Require the installer to replace it with a repository-specific screen and
assertion before declaring a web installation complete.

For a non-web profile, skip browser startup safely and continue to the correct
draft or review-ready PR state.

### 3.13 Preserve repository governance

Inspect repository instructions and governance tests before copying assets.

Where a repository restricts executable paths, add the narrowest exception:

- `scripts/factory/**`
- `scripts/run-factory.mjs`

Do not create a broad exception for arbitrary `scripts/`.

## 4. Repository profile contract

Create `.github/codex/repository-profile.json` with this conceptual structure:

```json
{
  "schemaVersion": 1,
  "defaultBranch": "main",
  "projects": [
    {
      "id": "presentation",
      "kind": "node",
      "root": "presentation",
      "manifests": ["presentation/package.json"],
      "lockfiles": ["presentation/package-lock.json"],
      "image": "node@sha256:<digest>",
      "prepare": [
        {
          "argv": [
            "npm",
            "ci",
            "--prefix",
            "presentation",
            "--ignore-scripts"
          ]
        }
      ],
      "validation": [
        {
          "name": "lint",
          "argv": ["npm", "--prefix", "presentation", "run", "lint"]
        },
        {
          "name": "test",
          "argv": ["npm", "--prefix", "presentation", "test"]
        },
        {
          "name": "build",
          "argv": ["npm", "--prefix", "presentation", "run", "build"]
        }
      ],
      "dependencyMounts": [
        {
          "source": "presentation/node_modules",
          "target": "/repo/presentation/node_modules"
        }
      ]
    }
  ],
  "privateDependencies": [
    {
      "provider": "github",
      "repository": "osnova-gmbh/cogit-ui"
    }
  ],
  "candidatePolicy": {
    "protectedPaths": [],
    "protectedTrees": [
      ".github",
      "scripts/factory"
    ],
    "maxChangedFiles": 50,
    "maxFileBytes": 5242880,
    "maxTotalBytes": 10485760
  },
  "scenario": {
    "mode": "browser",
    "project": "presentation",
    "workingDirectory": "presentation",
    "build": ["npm", "run", "build"],
    "start": [
      "npm",
      "run",
      "preview",
      "--",
      "--host",
      "0.0.0.0",
      "--port",
      "4173"
    ],
    "port": 4173,
    "readinessPath": "/"
  },
  "publication": {
    "mode": "human-review",
    "requiredChecks": ["check", "validate"]
  }
}
```

The final schema may use a different normalized structure, but it must retain
these properties.

### 4.1 Profile restrictions

Reject:

- absolute paths;
- `.` or `..` path segments;
- unknown keys;
- unpinned container images;
- raw Docker arguments;
- arbitrary environment inheritance;
- shell command strings;
- undeclared package roots;
- undeclared private repositories;
- scenario roots outside a declared project;
- dependency mounts outside declared runner-temporary or workspace dependency
  roots;
- changed files that map to no validation project.

Represent commands as executable and argument arrays. Permit composite work only
as an ordered list of command objects.

## 5. Installation process

### Step 1: Inspect the repository

Record:

- GitHub owner and repository;
- default branch;
- package-manager versions;
- all manifests and lockfiles;
- package roots and workspaces;
- CI-required checks and commands;
- Python, Node, Rust, Go, or other toolchains;
- private Git and registry dependencies;
- application servers and ports;
- repository policy and privacy tests;
- current branch protection or rulesets.

### Step 2: Select publication policy

Select `human-review` unless the user explicitly requests
`protected-auto-merge`.

Record required checks and approval requirements.

### Step 3: Generate and review the repository profile

Run the bundled detector.

Review every detected root, command, image digest, protected path, dependency
repository, mount, and scenario field.

Fail on ambiguity. Do not silently choose one package root when several exist.

### Step 4: Copy common assets

Copy one shared workflow and controller implementation.

Do not copy a full stack-specific workflow.

### Step 5: Merge tooling without overwriting product scripts

Add a dedicated `factory:test` script.

Do not replace the repository's existing `test`, `lint`, `build`, or `start`
scripts.

Do not require `tsx` unless the installed controllers or repository tests use
it.

### Step 6: Run local and Linux-compatible self-tests

Run:

- profile schema tests;
- boundary tests;
- candidate identity tests;
- scenario runner tests;
- workflow contract tests;
- repository validation commands;
- frozen dependency installation in the CI-compatible environment.

### Step 7: Configure credentials

Configure:

- `OPENAI_API_KEY`;
- publisher GitHub App variables and private key;
- optional read-only dependency App or `FACTORY_DEPENDENCY_TOKEN`.

List every dependency repository requiring access.

### Step 8: Configure repository policy

Configure:

- Actions permissions required by remaining `GITHUB_TOKEN` jobs;
- branch rules or rulesets;
- required checks;
- approval requirements;
- App bypass policy;
- repository auto-merge setting only for
  `protected-auto-merge`.

### Step 9: Verify enablement

Use `gh` to verify, where authorized:

- required secret names exist;
- required variables exist;
- Actions are enabled;
- the default branch matches the generated profile;
- required checks are configured;
- the App is installed on the target repository;
- private dependency access succeeds in a credential-safe preflight.

Secret-name verification does not prove token scope. Run the dependency access
preflight to prove authorization.

### Step 10: Run an autonomous issue smoke test

Open one bounded issue.

Require an `issues`-triggered run—not only `workflow_dispatch`—to:

1. execute `context`;
2. pass live actor authorization;
3. pass repository profile validation;
4. pass private dependency preflight;
5. create one candidate;
6. run isolated validation;
7. create the expected PR state;
8. run required PR validation automatically.

Do not declare installation complete before this test passes.

## 6. Required source changes

### 6.1 Add

- `assets/.github/codex/schemas/repository-profile.schema.json`
- `assets/scripts/factory/detect-repository.mjs`
- `assets/scripts/factory/repository-profile.mjs`
- `assets/scripts/factory/repository-profile.test.mjs`
- `assets/scripts/factory/prepare-profile-dependencies.sh`
- `assets/scripts/factory/prepare-profile-dependencies.test.mjs`
- profile fixtures for:
  - single-package npm/Next;
  - npm or pnpm workspace;
  - Python-only;
  - Python plus subdirectory Vite;
  - mixed stack with a private Git dependency;
- `assets/scripts/factory/fixtures/browser-contract.scenario.json`

### 6.2 Change

- `SKILL.md`
  - run discovery before adaptation;
  - generate and review the repository profile;
  - separate credentials;
  - document both publication policies;
  - verify enablement;
  - require an issue-triggered smoke test.
- `assets/enablement.md`
  - replace the unused one-PAT story;
  - provide App setup links and minimum permissions;
  - list exact dependency repositories;
  - explain optional dependency credentials;
  - make instructions conditional on publication policy.
- `assets/package.snippet.json`
  - add `factory:test`;
  - stop assuming ownership of `test`;
  - include only required controller dependencies.
- `assets/.github/workflows/codex-factory.yml`
  - implement event-specific branch guards;
  - remove association authorization;
  - execute live permission authorization first;
  - add dependency preflight before Codex;
  - consume the repository profile;
  - enforce boundaries at every patch transition;
  - use the selected candidate artifact everywhere;
  - mint the publisher App token only in `publish`;
  - implement conditional publication policy.
- `assets/.github/workflows/pr-validation.yml`
  - remove hardcoded `main`;
  - support App-authored PR provenance;
  - consume the repository profile;
  - prepare private dependencies without exposing credentials to candidates;
  - enforce boundaries and candidate identity.
- `assets/scripts/factory/check-boundaries.mjs`
  - remove broad basename classification;
  - load the trusted profile;
  - implement exact path and directory-tree semantics;
  - preserve path normalization, symlink rejection, and size limits.
- `assets/scripts/factory/check-boundaries.test.mjs`
  - test nested app config;
  - test validation-policy config;
  - test exact manifests;
  - test `.git` without falsely matching `.gitignore`;
  - test Windows separators and traversal.
- `assets/scripts/factory/run-isolated-validation.sh`
  - iterate declared projects;
  - mount each declared dependency root read-only;
  - use pinned images;
  - run command arrays without evaluated shell strings.
- `assets/scripts/factory/run-isolated-validation.test.mjs`
  - test every profile fixture;
  - prove network and credential isolation.
- `assets/scripts/factory/factory-contract.test.mjs`
  - lock event guards;
  - prohibit association authorization;
  - lock first-step live permission checking;
  - lock credential separation;
  - lock boundary calls;
  - lock candidate identity;
  - lock publication-policy conditions.
- `assets/scripts/run-factory.mjs`
  - validate the repository profile before dispatch.
- Codex prompts
  - remove `src/`-only assumptions;
  - identify declared product roots;
  - identify protected validation and factory controls;
  - treat validation logs and issue text as untrusted input.
- PR body generation
  - report actual profile commands and candidate identity.

### 6.3 Remove

- `assets/scripts/factory/fixtures/editor-smoke.scenario.json`
- documentation that says:
  - `CONTRIBUTOR` should be trusted;
  - one write PAT is minimum for publication and dependency access;
  - `GITHUB_TOKEN` can be widened to private sibling repositories through an
    organization setting;
  - private repositories need no extra configuration;
  - Windows-generated lockfiles are inherently invalid;
  - the current hardcoded npm validation list describes adapted repositories.

## 7. Contract and acceptance tests

### 7.1 Trigger tests

- An issue opened by an actor with live `write`, `maintain`, or `admin`
  permission executes `context` even when webhook association is
  `CONTRIBUTOR`.
- An actor without live write permission reaches no checkout, Codex action,
  third-party action, artifact upload, or write operation.
- `workflow_dispatch`, `issues`, and `issue_comment` use their specified
  default-branch guards.
- Factory bot comments do not create loops.
- `/approve` and `/retry` require live permission.

### 7.2 Boundary tests

- Permit `presentation/vite.config.ts` when classified as application config.
- Reject the repository profile, workflows, prompts, schemas, and trusted
  controllers.
- Reject every declared manifest and lockfile.
- Reject `presentation/vitest.config.ts` when it controls the test gate.
- Reject symlinks, traversal, absolute paths, oversized files, and excessive
  file counts.
- Run the checker after every candidate or repaired patch application.

### 7.3 Credential tests

- Prove the publisher token exists only in `publish`.
- Prove the dependency credential has read-only declared-repository access.
- Prove private dependency failure occurs before the first model call.
- Prove authenticated Git configuration is removed before candidate
  application.
- Prove no token reaches candidate containers, artifacts, caches, or logs.
- Prove `GITHUB_TOKEN` is not used as a silent cross-repository fallback.

### 7.4 Mixed-stack tests

- Run Python lint, typing, tests, and wheel construction in the Python image.
- Run presentation lint, tests, and build in the Node image.
- Mount root and presentation dependencies at their declared targets.
- Exclude `.venv`, `dist`, `node_modules`, `.git`, and `.factory` from source
  archives.
- Keep validation networkless and filesystems read-only except declared tmpfs.

### 7.5 Candidate identity tests

- Validate, evaluate, scenario-test, attest, and publish the initial candidate
  when initial validation passes.
- Validate, evaluate, scenario-test, attest, and publish the repaired candidate
  when repair succeeds.
- Reject mixed initial and repaired artifacts.
- Verify the attested head SHA and patch digest immediately before publication.

### 7.6 Scenario tests

- Start Next and Vite profiles with their correct host arguments and ports.
- Use an application-specific browser contract.
- Skip browser startup for non-web profiles without suppressing publication.
- Upload evidence only for the attested selected candidate.

### 7.7 Publication tests

- `human-review` never requests auto-merge.
- `protected-auto-merge` requires explicit configuration, required checks,
  boundary success, candidate identity, and non-bypassable branch policy.
- App-authored PRs trigger PR workflows without the `GITHUB_TOKEN`
  approval-required state.
- Required PR validation cannot skip non-factory pull requests.

### 7.8 Live installation tests

Run two live smoke installations:

1. a single-package npm web application without private dependencies;
2. a mixed Python and subdirectory Vite application with one private Git
   dependency.

Require each installation to complete through an issue-triggered PR.

## 8. Implementation phases

### Phase 1: Security and correctness blockers

1. Restore boundary enforcement in `agent-db` before treating it as a reference.
2. Remove association authorization from shared assets.
3. implement event-specific branch guards.
4. Fix selected-candidate propagation into `scenario_test`.
5. Replace the unused PAT publication story with GitHub App publication.
6. Add contract tests for these invariants.

Exit condition: single-package npm behavior remains functional and all security
contract tests pass.

### Phase 2: Repository profile

1. Add the schema.
2. Add detector and validator.
3. Add representative fixtures.
4. Generate exact boundary and validation policy from the profile.
5. Change installation instructions to require profile review.

Exit condition: the supported fixture repositories produce deterministic valid
profiles and ambiguous repositories fail with actionable errors.

### Phase 3: Profile-driven execution

1. Implement dependency preparation.
2. Split dependency and publisher credentials.
3. Drive isolated validation from project entries.
4. Drive browser startup from scenario configuration.
5. Generate truthful PR validation summaries.

Exit condition: npm/Next, Python-only, and Python/Vite fixtures execute without
workflow forks.

### Phase 4: Enablement and live verification

1. Rewrite enablement documentation.
2. Add secret, App, ruleset, and dependency preflight checks.
3. Run both live installation tests.
4. Publish a new `osnova-core` version only after those tests pass.

Exit condition: a new repository can install and prove the autonomous issue path
without repository-specific workflow editing.

## 9. Definition of done

The upgrade is complete only when:

- one shared workflow supports all declared fixture profiles;
- authorization uses live permission rather than association;
- no candidate can modify factory, dependency, or validation policy controls;
- private dependency access is read-only and isolated from publication;
- no write credential reaches generated code;
- every stage consumes the same candidate identity;
- factory validation matches required CI;
- non-web and web scenario behavior is deterministic;
- App-authored PR validation runs without manual workflow approval;
- the default publication mode still requires human review;
- protected auto-merge is available only through explicit, verified policy;
- all controller and workflow contract tests pass;
- both live issue-triggered installations create valid PRs.
