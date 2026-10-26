import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { getContractSchema, rfc8785 } from '../../packages/contracts/src/index.ts';

interface TimelineProjection extends Record<string, unknown> {
  occurredAt: string;
  redaction: { policyVersion: number; digest: string };
}

export function expectCanonicalTimeline(body: Record<string, unknown>): void {
  const timestampPattern = getContractSchema('EventTimelineItem')?.properties?.occurredAt?.pattern;
  if (!timestampPattern) throw new Error('Event timeline timestamp contract is missing');
  const items = body['items'] as TimelineProjection[];
  expect(Array.isArray(items)).toBe(true);
  for (const item of items) {
    expect(item.occurredAt).toMatch(new RegExp(timestampPattern));
    const { redaction, ...projection } = item;
    expect(redaction.digest).toBe(
      createHash('sha256')
        .update(rfc8785({ policyVersion: redaction.policyVersion, projection }), 'utf8')
        .digest('hex'),
    );
  }
}
