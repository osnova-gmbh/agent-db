import type { SqlClient } from '../sql.js';
import { acceptCaseIntake, quarantineCaseIntake, rejectCaseIntake } from './intakes.js';

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('validation_failed');
  }
  return value as Record<string, unknown>;
}

function text(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  return value;
}

function optionalText(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === 'string' ? value : undefined;
}

function integer(input: Record<string, unknown>, key: string): number {
  const value = input[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error('validation_failed');
  return value;
}

export function dispatchM5Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  switch (name) {
    case 'intakes.accept': {
      const artifact = record(input['artifact']);
      const commandInput: Parameters<typeof acceptCaseIntake>[1] = {
        source: text(input, 'source'),
        externalEventId: text(input, 'externalEventId'),
        artifactId: text(input, 'artifactId'),
        artifactSha256: text(artifact, 'sha256'),
        artifactByteLength: integer(artifact, 'byteLength'),
        artifactMediaType: text(artifact, 'mediaType'),
        artifactClassification: text(artifact, 'classification'),
        sourceType: text(input, 'sourceType'),
        sourceMetadata: record(input['sourceMetadata'] ?? {}),
        idempotencyKey,
        requestHash: hash,
      };
      const inboxId = optionalText(input, 'inboxId');
      const fingerprint = optionalText(input, 'fingerprint');
      if (inboxId !== undefined) commandInput.inboxId = inboxId;
      if (fingerprint !== undefined) commandInput.fingerprint = fingerprint;
      return acceptCaseIntake(client, commandInput);
    }
    case 'intakes.reject': {
      const commandInput: Parameters<typeof rejectCaseIntake>[1] = {
        intakeId: text(input, 'intakeId'),
        expectedVersion: integer(input, 'expectedVersion'),
        idempotencyKey,
        requestHash: hash,
      };
      const reasonCode = optionalText(input, 'reasonCode');
      if (reasonCode !== undefined) commandInput.reasonCode = reasonCode;
      return rejectCaseIntake(client, commandInput);
    }
    case 'intakes.quarantine':
      return quarantineCaseIntake(client, {
        intakeId: text(input, 'intakeId'),
        expectedVersion: integer(input, 'expectedVersion'),
        reasonCode: text(input, 'reasonCode'),
        idempotencyKey,
        requestHash: hash,
      });
    default:
      return undefined;
  }
}
