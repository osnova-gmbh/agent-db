import { expect } from 'vitest';
import { claimAndParse, type ClaimMaterializationStack } from './claim-materialization.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';

export function processingFixture(stack: ClaimMaterializationStack) {
  async function admission(key: string) {
    const source = await finalizeArtifactViaApi(stack, key, key + '-source');
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      key + '-envelope',
    );
    return {
      namespace: 'invoice:test-account',
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      configurationSha256: 'a'.repeat(64),
      installationId: stack.ids.installationA,
      inputAttachments: [
        {
          artifactId: source.artifactId,
          sha256: source.sha256,
          byteLength: source.byteLength,
          mediaType: source.mediaType,
        },
      ],
      intake: {
        source: 'test',
        externalEventId: key,
        artifactId: envelope.artifactId,
        artifact: {
          sha256: envelope.sha256,
          byteLength: envelope.byteLength,
          mediaType: envelope.mediaType,
          classification: envelope.classification,
        },
        sourceType: 'test.document',
      },
    };
  }
  async function admit(key: string) {
    const body = await admission(key);
    const result = await stack.post('/v1/processing-items/admit', body, stack.ada(key));
    expect(result.status, JSON.stringify(result.body)).toBe(202);
    return { body, item: result.body };
  }
  async function claim(item: Record<string, unknown>, key: string) {
    const resource = (await claimAndParse(stack, String(item['dispatchId']), key)).resource;
    expect(resource.processing?.configurationSha256).toBe(item['configurationSha256']);
    expect(resource.processing?.sourceArtifactId).toBe(item['sourceArtifactId']);
    return resource;
  }
  async function outcome(item: Record<string, unknown>, value: string, key: string) {
    const active = await claim(item, key + '-claim');
    const result = await workerEvidence(active, key);
    const response = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      {
        generation: active.generation,
        outcome: value,
        reasonCode: 'test_outcome',
        resultArtifactId: result['artifactId'],
      },
      stack.workerAttempt(active.token, key + '-settle'),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return { item: response.body, active };
  }
  async function makeDue(item: Record<string, unknown>) {
    await stack.ownerQuery(
      'UPDATE core.queue_dispatches SET eligible_at = core.now() WHERE dispatch_id = $1::uuid',
      [item['dispatchId']],
    );
    await stack.ownerQuery(
      'UPDATE core.processing_items SET retry_at = core.now() WHERE processing_id = $1::uuid',
      [item['processingId']],
    );
    await stack.ownerQuery(
      `UPDATE pgboss.job j SET start_after=clock_timestamp()
         FROM core.queue_dispatches d
        WHERE d.dispatch_id=$1::uuid AND j.id=d.pgboss_job_id AND j.state='retry'`,
      [item['dispatchId']],
    );
  }
  async function workerEvidence(active: Awaited<ReturnType<typeof claim>>, key: string) {
    const headers = (suffix: string) => stack.workerAttempt(active.token, key + suffix);
    const execution = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      headers('-start'),
    );
    expect(execution.status, JSON.stringify(execution.body)).toBe(201);
    const artifact = await stack.post(
      `/v1/worker/executions/${execution.body['executionId']}/artifacts`,
      {
        generation: active.generation,
        mediaType: 'application/json',
        content: JSON.stringify({ key }),
      },
      headers('-evidence'),
    );
    expect(artifact.status, JSON.stringify(artifact.body)).toBe(201);
    return artifact.body;
  }

  return { admission, admit, claim, outcome, makeDue, workerEvidence };
}

export async function assertProcessingAudit(
  stack: ClaimMaterializationStack,
  type: string,
  previous: Record<string, unknown>,
  current: Record<string, unknown>,
) {
  const events = await stack.ownerQuery(
    "SELECT payload FROM core.events WHERE type_key=$1 AND payload->'current'->>'processingId'=$2",
    [type, current['processingId']],
  );
  expect(events.rows).toHaveLength(1);
  expect(events.rows[0]['payload']).toMatchObject({
    actorPrincipalId: stack.ids.ada,
    previous: {
      state: previous['state'],
      version: previous['version'],
      attempts: previous['attempts'],
    },
    current: {
      state: current['state'],
      version: current['version'],
      attempts: current['attempts'],
      reasonCode: current['reasonCode'],
      resultArtifactId: current['resultArtifactId'],
    },
  });
}

export async function assertProcessingReadDenied(
  stack: ClaimMaterializationStack,
  item: Record<string, unknown>,
  body: Awaited<ReturnType<ReturnType<typeof processingFixture>['admission']>>,
) {
  expect(
    (await stack.get('/v1/processing-items/' + item['processingId'], stack.cam('no-grant-get')))
      .status,
  ).toBe(404);
  expect(
    (
      await stack.post(
        '/v1/processing-items/lookup',
        { namespace: body.namespace, contentSha256: body.contentSha256 },
        stack.cam('no-grant-lookup'),
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await stack.post(
        '/v1/case-intakes/lookup',
        { source: 'test', externalEventId: body.intake.externalEventId + '1' },
        stack.cam('no-grant-receipt'),
      )
    ).status,
  ).toBe(404);
}
