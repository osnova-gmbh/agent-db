import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { claimAndParse } from './claim-materialization.helpers.ts';
import { installPolicy, admit, digest, holdFixture } from './runtime-policy-fixture.helpers.ts';

let stack: GovernanceStack;
const checkpoint = (risk = 'read', phase = 'pre_tool', effectState = 'not_started') => ({
  checkpointId: randomUUID(),
  phase,
  effectState,
  manifestSha256: '11'.repeat(32),
  inputSha256: '22'.repeat(32),
  resultSha256: null,
  operation: {
    kind: 'tool',
    name: 'browser.read',
    agentVersion: '1.0.0',
    descriptorSha256: '33'.repeat(32),
    risk,
    idempotency: 'inherent',
    requiredCapabilities: [],
    requiresApproval: false,
  },
});

describe('runtime checkpoint policies use canonical AgentDB authority', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('runtime_policy', 18886);
    await installPolicy(stack);
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  });
  it('pins policy versions and evaluates allow, approval, unknown effects and live revocation', async () => {
    const accepted = await admit(stack, stack.ids['installationA']!, {
      instruction: 'Policy bridge test',
    });
    const claim = (await claimAndParse(stack, String(accepted['dispatchId']), randomUUID()))
      .resource;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, randomUUID()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const call = async (point: ReturnType<typeof checkpoint>, generation = claim.generation) => {
      const response = await stack.post(
        `/v1/worker/attempts/${claim.attemptId}/modules/cogit.runtime-policy/commands/checkpoint.evaluate`,
        {
          generation,
          executionId: started.body['executionId'],
          moduleVersion: '1.0.0',
          artifactSha256: digest,
          exportVersion: '1.0.0',
          contractId: 'runtime.checkpoint.v1',
          workerRequestId: randomUUID(),
          input: { requestId: randomUUID(), checkpoint: point },
        },
        stack.workerAttempt(claim.token, randomUUID()),
      );
      return response;
    };
    const allowed = await call(checkpoint());
    expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
    expect(allowed.body['effect']).toBe('allow');
    expect(allowed.body['policyRefs']).toHaveLength(1);
    expect((await call(checkpoint('financial'))).body['effect']).toBe('require_approval');
    expect((await call(checkpoint('write', 'post_tool', 'unknown'))).body['effect']).toBe('allow');
    expect((await call(checkpoint(), claim.generation + 1)).status).not.toBe(200);
    const refs = allowed.body['policyRefs'] as Record<string, unknown>[];
    const pin = await stack.ownerQuery(
      'SELECT policies FROM core.run_module_dependencies WHERE tenant_id=$1 AND run_id=$2 AND module_key=$3',
      [stack.ids['tenantA'], accepted['runId'], 'cogit.runtime-policy'],
    );
    expect(pin.rows[0]['policies'][0]['policyVersionId']).toBe(refs[0]!['policyVersionId']);
    await stack.ownerQuery(
      'UPDATE core.policy_bindings SET active=false WHERE tenant_id=$1 AND binding_id=$2',
      [stack.ids['tenantA'], refs[0]!['bindingId']],
    );
    const denied = await call(checkpoint());
    expect(denied.body['error']).toBe('policy_denied');
    const audit = await stack.ownerQuery(
      'SELECT outcome, reason_code FROM core.policy_evaluations WHERE tenant_id=$1 AND execution_id=$2 ORDER BY created_at',
      [stack.ids['tenantA'], started.body['executionId']],
    );
    expect(
      audit.rows.some(
        (row) => row['outcome'] === 'denied' && row['reason_code'] === 'policy_binding_revoked',
      ),
    ).toBe(true);
    await stack.ownerQuery(
      'UPDATE core.policy_bindings SET active=true WHERE tenant_id=$1 AND binding_id=$2',
      [stack.ids['tenantA'], refs[0]!['bindingId']],
    );
  }, 60000);
  it('uses the exact admitted policy version after later versions are published', async () => {
    const installation = stack.ids['installationA']!;
    const binding = (
      await stack.ownerQuery(
        "SELECT b.*,v.evaluator_key,v.evaluator_version,v.enforcement_point,v.module_version,v.evaluator_export,v.evaluator_export_version,v.parameters FROM core.policy_bindings b JOIN core.policy_versions v USING(tenant_id,policy_version_id) WHERE b.tenant_id=$1 AND b.installation_id=$2 AND b.module_key='cogit.runtime-policy'",
        [stack.ids['tenantA'], installation],
      )
    ).rows[0]!;
    const originalVersion = binding.policy_version_id;
    const publish = async (parameters: unknown) => {
      const published = (
        await stack.ownerQuery(
          `INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
        SELECT $1,$2,COALESCE(max(version),0)+1,$3,$4,$5,$6,sha256(convert_to(core.rfc8785_jsonb($6::jsonb),'UTF8')),$7,'cogit.runtime-policy',$8,$9,$10 FROM core.policy_versions WHERE tenant_id=$1 AND policy_id=$2 RETURNING policy_version_id`,
          [
            stack.ids['tenantA'],
            binding.policy_id,
            binding.evaluator_key,
            binding.evaluator_version,
            binding.enforcement_point,
            parameters,
            stack.ids['ada'],
            binding.module_version,
            binding.evaluator_export,
            binding.evaluator_export_version,
          ],
        )
      ).rows[0]!;
      await stack.ownerQuery(
        'UPDATE core.policy_bindings SET policy_version_id=$3,version=version+1 WHERE tenant_id=$1 AND binding_id=$2',
        [stack.ids['tenantA'], binding.binding_id, published.policy_version_id],
      );
      await stack.ownerQuery(
        'INSERT INTO core.policy_binding_versions(tenant_id,binding_id,version,policy_version_id,required,active,actor_principal_id) SELECT tenant_id,binding_id,version,policy_version_id,required,active,$3 FROM core.policy_bindings WHERE tenant_id=$1 AND binding_id=$2',
        [stack.ids['tenantA'], binding.binding_id, stack.ids['ada']],
      );
      return published.policy_version_id;
    };
    const start = async () => {
      const accepted = await admit(stack, installation, {
        instruction: 'Exact version regression',
      });
      const claim = (await claimAndParse(stack, String(accepted['dispatchId']), randomUUID()))
        .resource;
      const execution = await stack.post(
        `/v1/worker/attempts/${claim.attemptId}/executions`,
        { generation: claim.generation },
        stack.workerAttempt(claim.token, randomUUID()),
      );
      expect(execution.status).toBe(201);
      return (risk: string) =>
        stack.post(
          `/v1/worker/attempts/${claim.attemptId}/modules/cogit.runtime-policy/commands/checkpoint.evaluate`,
          {
            generation: claim.generation,
            executionId: execution.body['executionId'],
            moduleVersion: '1.0.0',
            artifactSha256: digest,
            exportVersion: '1.0.0',
            contractId: 'runtime.checkpoint.v1',
            workerRequestId: randomUUID(),
            input: { requestId: randomUUID(), checkpoint: checkpoint(risk) },
          },
          stack.workerAttempt(claim.token, randomUUID()),
        );
    };
    const original = await start();
    const allowed = {
      allowedRisks: ['read', 'write', 'destructive'],
      approvalRisks: ['financial', 'external'],
      deniedOperations: [],
    };
    const secondVersion = await publish(allowed);
    const second = await start();
    const oldReceipt = await original('destructive');
    expect(oldReceipt.status, JSON.stringify(oldReceipt.body)).toBe(200);
    expect(oldReceipt.body['effect']).toBe('require_approval');
    expect(
      (oldReceipt.body['policyRefs'] as { policyVersionId: string }[])[0]!.policyVersionId,
    ).toBe(originalVersion);
    const secondReceipt = await second('destructive');
    expect(secondReceipt.status, JSON.stringify(secondReceipt.body)).toBe(200);
    expect(secondReceipt.body['effect']).toBe('allow');
    expect(
      (secondReceipt.body['policyRefs'] as { policyVersionId: string }[])[0]!.policyVersionId,
    ).toBe(secondVersion);
    await publish({ ...allowed, deniedOperations: ['browser.read'] });
    expect((await second('destructive')).body['effect']).toBe('allow');
    const current = await start();
    expect((await current('read')).body['error']).toBe('policy_denied');
    await stack.ownerQuery(
      'UPDATE core.policy_bindings SET active=false WHERE tenant_id=$1 AND binding_id=$2',
      [stack.ids['tenantA'], binding.binding_id],
    );
    expect((await second('read')).body['error']).toBe('policy_denied');
    await stack.ownerQuery(
      'UPDATE core.policy_bindings SET active=true WHERE tenant_id=$1 AND binding_id=$2',
      [stack.ids['tenantA'], binding.binding_id],
    );
  }, 60000);
  it('optionally hosts the actual standalone worker acceptance', async () => {
    const directory = process.env['COGIT_POLICY_FIXTURE_DIRECTORY'];
    if (directory) await holdFixture(stack, directory);
  }, 3700000);
});
