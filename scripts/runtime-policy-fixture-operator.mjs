/** Local disposable acceptance operator. Never points at an external database. */
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile, appendFile, access, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import pg from 'pg';
import { exportProofEvidence } from './runtime-policy-proof-evidence.mjs';

// Explicitly bounded synthetic accounting cap for this isolated acceptance fixture.
const modelCap = process.env.COGIT_POLICY_FIXTURE_MODEL_CAP ?? '20';
if (modelCap.trim() !== modelCap || !/^(?:[1-9][0-9]?|100)$/.test(modelCap))
  throw new Error('Fixture model cap must be an integer from 1 through 100');
const directory = resolve(process.argv[2] ?? '');
if (!directory.includes('cogit-runtime-policy-proof-'))
  throw new Error('Owned acceptance directory required');
const ready = JSON.parse(await readFile(join(directory, 'ready.json'), 'utf8'));
if (ready.url !== 'http://127.0.0.1:18886') throw new Error('Owned fixture endpoint required');
const databases = execFileSync(
  'docker',
  [
    'exec',
    'invoice-governance-tests-postgres-1',
    'psql',
    '-U',
    'agentdb_local',
    '-d',
    'agentdb',
    '-At',
    '-c',
    "SELECT datname FROM pg_database WHERE datname LIKE 'invoice_governance_runtime_policy_%'",
  ],
  { encoding: 'utf8' },
)
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);
if (databases.length !== 1 || !/^invoice_governance_runtime_policy_[a-f0-9]+$/.test(databases[0]))
  throw new Error('Exactly one owned fixture database required');
const client = new pg.Client({
  host: '127.0.0.1',
  port: 55539,
  database: databases[0],
  user: 'agentdb_migrator',
  password: 'CANARY_invoice-governance-tests_do_not_print',
});
let connectionLost = false;
client.on('error', () => {
  connectionLost = true;
});
await client.connect();
await client.query('SET ROLE agentdb_owner');
if (
  (await client.query('SELECT 1 FROM core.tenants WHERE tenant_id=$1', [ready.tenantId]))
    .rowCount !== 1
)
  throw new Error('Fixture tenant does not match');
const exists = async (name) => {
  try {
    await access(join(directory, name));
    return true;
  } catch {
    return false;
  }
};
const post = async (path, body, subject = 'ada') => {
  const response = await fetch(ready.url + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${subject}`,
      'x-agentdb-correlation-id': randomUUID(),
      'idempotency-key': randomUUID(),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};
const configured = new Set();
const seen = new Set();
try {
  for (
    let pass = 0;
    pass < 3600 && !connectionLost && !(await exists('stop')) && !(await exists('operator-stop'));
    pass++
  ) {
    for (let cohortNumber = 1; cohortNumber <= 10; cohortNumber++) {
      const suffix = cohortNumber === 1 ? '' : `-${cohortNumber}`;
      const responseName = `cohort-response${suffix}.json`;
      if (configured.has(cohortNumber) || !(await exists(responseName))) continue;
      if (await exists(`model-spend-ready${suffix}.json`)) {
        configured.add(cohortNumber);
        continue;
      }
      const cohort = JSON.parse(await readFile(join(directory, responseName), 'utf8'));
      const rates = { 'openai:gpt-5.6-terra': { inputPerMillion: '10', outputPerMillion: '50' } };
      const priceVersion = 'runtime-policy-proof-conservative-v1';
      await client.query(
        "INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by) VALUES($1,'USD',$2,decode($3,'hex'),'isolated-proof-operator') ON CONFLICT DO NOTHING",
        [priceVersion, rates, createHash('sha256').update(JSON.stringify(rates)).digest('hex')],
      );
      const settings = await post(
        '/v1/agent-settings',
        {
          installationId: cohort.route.installationId,
          settingsKey: 'model-spend',
          schemaKey: 'model.spend.v1',
          expectedVersion: 0,
          values: { currency: 'USD', priceVersion, maxRunCost: modelCap },
        },
        'a2-mailbox-admin',
      );
      if (settings.status !== 200)
        throw new Error(`Test model-spend setup failed: ${JSON.stringify(settings)}`);
      // Operator-owned fixture policy, published before admission. It permits controlled
      // local scripts without claiming arbitrary scripts are safely replayable.
      const binding = (
        await client.query(
          "SELECT b.*,v.evaluator_key,v.evaluator_version,v.enforcement_point,v.module_version,v.evaluator_export,v.evaluator_export_version FROM core.policy_bindings b JOIN core.policy_versions v USING(tenant_id,policy_version_id) WHERE b.tenant_id=$1 AND b.installation_id=$2 AND b.module_key='cogit.runtime-policy'",
          [ready.tenantId, cohort.route.installationId],
        )
      ).rows[0];
      if (!binding) throw new Error('Fixture canonical policy binding missing');
      const params = {
        allowedRisks: ['read', 'write', 'destructive'],
        approvalRisks: ['financial', 'external'],
        deniedOperations: [],
      };
      const published = (
        await client.query(
          `INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
    SELECT $1,$2,COALESCE(max(version),0)+1,$3,$4,$5,$6,sha256(convert_to(core.rfc8785_jsonb($6::jsonb),'UTF8')),$7,'cogit.runtime-policy',$8,$9,$10 FROM core.policy_versions WHERE tenant_id=$1 AND policy_id=$2 RETURNING policy_version_id`,
          [
            ready.tenantId,
            binding.policy_id,
            binding.evaluator_key,
            binding.evaluator_version,
            binding.enforcement_point,
            params,
            (
              await client.query(
                "SELECT principal_id FROM core.principal_identities WHERE issuer='https://idp.example' AND subject='ada'",
              )
            ).rows[0].principal_id,
            binding.module_version,
            binding.evaluator_export,
            binding.evaluator_export_version,
          ],
        )
      ).rows[0];
      await client.query(
        'UPDATE core.policy_bindings SET policy_version_id=$3,version=version+1 WHERE tenant_id=$1 AND binding_id=$2',
        [ready.tenantId, binding.binding_id, published.policy_version_id],
      );
      await client.query(
        'INSERT INTO core.policy_binding_versions(tenant_id,binding_id,version,policy_version_id,required,active,actor_principal_id) SELECT b.tenant_id,b.binding_id,b.version,b.policy_version_id,b.required,b.active,v.actor_principal_id FROM core.policy_bindings b JOIN core.policy_versions v USING(tenant_id,policy_version_id) WHERE b.tenant_id=$1 AND b.binding_id=$2',
        [ready.tenantId, binding.binding_id],
      );
      await appendFile(
        join(directory, 'operator-receipts.jsonl'),
        JSON.stringify({
          fixturePolicyVersionId: published.policy_version_id,
          installationId: cohort.route.installationId,
          parameters: params,
        }) + '\n',
        { mode: 0o600 },
      );
      await writeFile(
        join(directory, `model-spend-ready${suffix}.json`),
        JSON.stringify({
          installationId: cohort.route.installationId,
          model: 'openai:gpt-5.6-terra',
          syntheticAccountingRates: true,
          perRunCap: modelCap,
          settings: settings.body,
        }),
        { mode: 0o600 },
      );
      configured.add(cohortNumber);
    }
    const runIds = [];
    for (const name of await readdir(directory))
      if (/^accepted-(?:\d+-)?\d+\.json$/.test(name))
        runIds.push(JSON.parse(await readFile(join(directory, name), 'utf8')).runId);
    if (pass % 5 === 0) await exportProofEvidence(client, ready, directory, runIds);
    if (runIds.length && (await exists('approve-controlled-scripts'))) {
      const pending = await client.query(
        "SELECT request_id,state,operation_id,encode(payload_sha256,'hex') AS payload_sha256,agent_version_id,encode(package_pins_sha256,'hex') AS package_pins_sha256,run_id FROM core.human_decision_requests WHERE tenant_id=$1 AND run_id=ANY($2::uuid[]) AND state IN('pending','approved')",
        [ready.tenantId, runIds],
      );
      for (const row of pending.rows) {
        if (row.state === 'pending') {
          const receipt = await post(`/v1/human-decisions/${row.request_id}/decide`, {
            decision: 'approve',
            operationId: row.operation_id,
            payloadSha256: row.payload_sha256,
            agentVersionId: row.agent_version_id,
            packagePinsSha256: row.package_pins_sha256,
          });
          if (receipt.status !== 200)
            throw new Error('Fixture decision did not validate exact commitment');
          if (!seen.has(row.request_id)) {
            await appendFile(
              join(directory, 'operator-receipts.jsonl'),
              JSON.stringify({
                runId: row.run_id,
                requestId: row.request_id,
                receipt: receipt.body,
              }) + '\n',
              { mode: 0o600 },
            );
            seen.add(row.request_id);
          }
        }
        const awake = await post(`/v1/human-decisions/${row.request_id}/wake`, {});
        if (awake.status === 200)
          await appendFile(
            join(directory, 'operator-receipts.jsonl'),
            JSON.stringify({ runId: row.run_id, requestId: row.request_id, wake: awake.body }) +
              '\n',
            { mode: 0o600 },
          );
      }
    }
    await new Promise((accept) => setTimeout(accept, 1000));
  }
} finally {
  await client.end();
}
