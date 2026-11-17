import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

/** Admit one actual source delivery through the live mailbox fence in an isolated fixture. */
export async function admitAttentionProcessing(
  stack: GovernanceStack,
  route: Record<string, unknown>,
  source: string,
) {
  const sourceId = String(route['sourceId']);
  const event = createHash('sha256').update(randomUUID()).digest('hex');
  const scan = await stack.post(
    `/v1/mailbox-sources/${sourceId}/scan-claims`,
    {},
    stack.ada(randomUUID()),
  );
  expect(scan.status, JSON.stringify(scan.body)).toBe(201);
  const completed = await stack.post(
    `/v1/mailbox-sources/${sourceId}/scan-completions`,
    {
      jobId: scan.body['jobId'],
      deliveryGeneration: scan.body['deliveryGeneration'],
      expectedVersion: 0,
      state: {},
      attachments: [
        { eventId: event, messageId: 'attention-message', attachmentRef: 'invoice-pdf' },
      ],
    },
    stack.ada(randomUUID()),
  );
  expect(completed.status, JSON.stringify(completed.body)).toBe(200);
  const claim = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachment-claims`,
    {},
    stack.ada(randomUUID()),
  );
  expect(claim.status, JSON.stringify(claim.body)).toBe(201);
  const body = await processingFixture(stack).admission(randomUUID());
  body.namespace = String(route['namespace']);
  body.intake.source = source;
  body.intake.externalEventId = event;
  const admitted = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachments/${String(claim.body['jobId'])}/admit`,
    { deliveryGeneration: claim.body['deliveryGeneration'], admission: body },
    stack.ada(randomUUID()),
  );
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  const receipt = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachments/${String(claim.body['jobId'])}/complete`,
    { deliveryGeneration: claim.body['deliveryGeneration'] },
    stack.ada(randomUUID()),
  );
  expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
  return { body, item: admitted.body };
}
