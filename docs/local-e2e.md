# Disposable local AgentDb for agent evaluation

Use Node 22 and a local Docker Engine. Start an isolated standalone stack with
the AgentDb API, coordinator, PostgreSQL 17, and object store. Each named trial
gets its own containers, volumes, loopback ports, and random local credentials.
The stack uses AgentDb's test identity adapter for its local client. For real
model calls, launch the worker with an existing authorized provider credential
in its environment. The setup does not provision provider access.

From a clean AgentDb checkout, so the image cache is keyed to the source used:

```text
node scripts/local-e2e.mjs start trial
node scripts/local-e2e.mjs publish trial /path/to/cohort/prepared.json /path/to/model.json
```

If Docker cannot allocate a default subnet, reset the failed trial, then start a
new name with `--subnet` and an unused private IPv4 CIDR such as
`10.253.124.16/28`. Independent trials need non-overlapping subnets.

Prepare the cohort with the official Template or Cogit CLI before publishing.
The script verifies the executable descriptor and manifest hashes against the
prepared receipt. For `model.json`, supply the worker's effective model key,
the trial accounting rates, and its per-run spend cap:

```json
{
  "modelKey": "openai:gpt-6.1-sol",
  "inputPerMillion": "2",
  "outputPerMillion": "10",
  "maxRunCost": "0.25"
}
```

The rate example is synthetic and only affects local AgentDb accounting. The
local price row is registered on the trial's PostgreSQL container because there
is no price publication API. The installation, route and spend settings use
the normal AgentDb HTTP APIs. Repeating the same publication command recovers
the same route. Start a new trial name to change the cohort or model config.

Use `.local-e2e/trial/route.json` to bind the published IDs and hashes to the
official worker receipt. If the agent declares a database module, install the
approved bundle onto this tenant using `scripts/module-deploy.mjs` before
admission. After `pnpm install --frozen-lockfile` and `pnpm build`, run that
script through `node scripts/local-e2e.mjs exec trial --module-operator -- node`
followed by the module deployment command and its arguments. Pass the
deployment's JSON request on standard input and set its artifact approval
allowlist as usual. The mode supplies the fixture's local migrator connection
only for that invocation.

Run the client submit and inspect commands through the trial's `exec`
command. Pass `--receipt` when starting the worker, and use the installed
executable (for example, `cogit.exe` on Windows).

```text
node scripts/local-e2e.mjs exec trial --receipt /path/to/cohort/receipt.json -- cogit work --project /path/to/project --environment --once
node scripts/local-e2e.mjs restart trial
node scripts/local-e2e.mjs exec trial -- cogit task inspect --project /path/to/project --run-id RUN_UUID --output /path/to/restart-readback.json
node scripts/local-e2e.mjs reset trial
```

`restart` preserves the PostgreSQL and artifact volumes. Repeat run inspection
and compare the result artifact ID and bytes before resetting. `reset` removes
the selected trial's Docker resources and local credentials, retaining its
nonsecret route and version evidence. Keep case inputs, evaluation checks and
result evidence in the trial project's ignored working area.
