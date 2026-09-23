import type { SqlClient } from '../sql.js';
import {
  acceptCaseIntake,
  admitCaseIntakeTriage,
  createCaseStartTemplate,
  quarantineCaseIntake,
  recordResolutionCandidate,
  rejectCaseIntake,
  resolveCaseIntake,
} from './intakes.js';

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
    case 'intakes.admit_triage': {
      const commandInput: Parameters<typeof admitCaseIntakeTriage>[1] = {
        intakeId: text(input, 'intakeId'),
        idempotencyKey,
        requestHash: hash,
      };
      const installationId = optionalText(input, 'installationId');
      commandInput.inputAttachments = Array.isArray(input['inputAttachments'])
        ? input['inputAttachments']
        : [];
      if (installationId !== undefined) commandInput.installationId = installationId;
      return admitCaseIntakeTriage(client, commandInput);
    }
    case 'intakes.propose_resolution': {
      const evidenceRefs = input['evidenceRefs'];
      if (!Array.isArray(evidenceRefs) || evidenceRefs.some((value) => typeof value !== 'string')) {
        throw new Error('validation_failed');
      }
      const commandInput: Parameters<typeof recordResolutionCandidate>[1] = {
        intakeId: text(input, 'intakeId'),
        expectedVersion: integer(input, 'expectedVersion'),
        disposition: text(input, 'disposition'),
        resolverVersion: text(input, 'resolverVersion'),
        evidenceRefs: evidenceRefs as string[],
        idempotencyKey,
        requestHash: hash,
      };
      const candidateCaseId = optionalText(input, 'candidateCaseId');
      if (candidateCaseId !== undefined) commandInput.candidateCaseId = candidateCaseId;
      if (typeof input['confidence'] === 'number') commandInput.confidence = input['confidence'];
      return recordResolutionCandidate(client, commandInput);
    }
    case 'case_start_templates.create': {
      const tasks = input['tasks'];
      if (!Array.isArray(tasks)) throw new Error('validation_failed');
      const parsedTasks = tasks.map((taskValue) => {
        const task = record(taskValue);
        const required = task['required'];
        if (required !== undefined && typeof required !== 'boolean') {
          throw new Error('validation_failed');
        }
        return required === undefined
          ? { title: text(task, 'title') }
          : { title: text(task, 'title'), required };
      });
      const commandInput: Parameters<typeof createCaseStartTemplate>[1] = {
        templateKey: text(input, 'templateKey'),
        templateVersion: integer(input, 'templateVersion'),
        tasks: parsedTasks,
        idempotencyKey,
        requestHash: hash,
      };
      const installationId = optionalText(input, 'installationId');
      if (installationId !== undefined) commandInput.installationId = installationId;
      return createCaseStartTemplate(client, commandInput);
    }
    case 'intakes.resolve': {
      const disposition = text(input, 'disposition');
      if (!['attach', 'create', 'reject', 'unresolved'].includes(disposition)) {
        throw new Error('validation_failed');
      }
      const commandInput: Parameters<typeof resolveCaseIntake>[1] = {
        intakeId: text(input, 'intakeId'),
        expectedVersion: integer(input, 'expectedVersion'),
        candidateId: text(input, 'candidateId'),
        disposition: disposition as Parameters<typeof resolveCaseIntake>[1]['disposition'],
        idempotencyKey,
        requestHash: hash,
      };
      const caseId = optionalText(input, 'caseId');
      const caseTitle = optionalText(input, 'caseTitle');
      const startTemplateKey = optionalText(input, 'startTemplateKey');
      if (caseId !== undefined) commandInput.caseId = caseId;
      if (caseTitle !== undefined) commandInput.caseTitle = caseTitle;
      if (startTemplateKey !== undefined) commandInput.startTemplateKey = startTemplateKey;
      if (typeof input['startTemplateVersion'] === 'number') {
        commandInput.startTemplateVersion = integer(input, 'startTemplateVersion');
      }
      return resolveCaseIntake(client, commandInput);
    }
    default:
      return undefined;
  }
}
