import { readRegistration } from './registration-readback.js';
import { dispatchQueueCleanupCommand, dispatchQueueCleanupQuery } from './queue-cleanup.js';
import { dispatchCapabilityGrantCommand, listCapabilityGrants } from './capability-grants.js';
import { dispatchProviderCommand, dispatchProviderQuery } from './provider-dispatch.js';
import { dispatchModuleCommand, dispatchModuleQuery } from './modules.js';
import { createHash } from 'node:crypto';
import type { ApiCoreCommandPort, ApiCoreQueryPort } from '@agentdb/application';
import { correctAttribution, createObject, relateObjects } from './objects.js';
import { createMembership, resolvePrincipal } from './principals.js';
import { getCase, getCaseGraph, getCaseTimeline, type CaseGraphQuery } from './cases.js';
import { getRun, getRunEvents, getRunResult } from './query-run.js';
import { createTenant, getTenantPurgeStatus, purgeTenant, transitionTenant } from './tenants.js';
import { dispatchM2Command } from './dispatch-m2.js';
import { dispatchM3Command } from './dispatch-m3.js';
import { dispatchM4Command, dispatchM4Query } from './dispatch-m4.js';
import { dispatchProcessingCommand, dispatchProcessingQuery } from './processing.js';
import { dispatchHumanDecisionCommand } from './human-decisions.js';
import { dispatchSpecializationCommand, dispatchSpecializationQuery } from './specialization.js';
import { dispatchProcessingEventsCommand } from './processing-events.js';
import { dispatchRuntimeAuditCommand } from './runtime-audit.js';
import { dispatchGovernanceCommand, dispatchGovernanceQuery } from './governance.js';
import { dispatchUniversalPolicyCommand } from './universal-policy.js';
import { dispatchM5Command } from './dispatch-m5.js';
import { dispatchWave1Command, dispatchWave1Query } from './wave1-http.js';
import { dispatchModelSpendCommand } from './model-spend.js';
import {
  dispatchWave2Command,
  dispatchWave2Query,
  type Wave2CommandOptions,
} from './wave2-http.js';
import { getAuthorizedTimeline, type TimelineQuery } from './event-timelines.js';
import { readRecoveryMode } from './recovery.js';
import { listDeadLetterWork, listQueueItems, redriveDeadWork } from './queue.js';
import { queryOne, type SqlClient } from '../sql.js';

export function requestHash(input: unknown): Buffer {
  return createHash('sha256').update(JSON.stringify(input), 'utf8').digest();
}

function asRecord(input: unknown): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('validation_failed');
  }
  return input as Record<string, unknown>;
}

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  return value;
}

function optionalLimit(record: Record<string, unknown>, key = 'limit'): number | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 4096) {
    throw new Error('validation_failed');
  }
  return value;
}

function optionalAfter(record: Record<string, unknown>, key = 'after'): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new Error('validation_failed');
  }
  return value;
}

function optionalPurpose(record: Record<string, unknown>): string | undefined {
  const value = record['purpose'];
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 128 ||
    !/^[a-z][a-z0-9._:-]{0,127}$/.test(value)
  ) {
    throw new Error('validation_failed');
  }
  return value;
}

function timelineQuery(input: Record<string, unknown>): TimelineQuery {
  const query: TimelineQuery = {};
  const limit = optionalLimit(input);
  const after = optionalAfter(input);
  const purpose = optionalPurpose(input);
  if (limit !== undefined) query.limit = limit;
  if (after !== undefined) query.after = after;
  if (purpose !== undefined) query.purpose = purpose;
  return query;
}

function graphQuery(input: Record<string, unknown>): CaseGraphQuery {
  const query: CaseGraphQuery = timelineQuery(input);
  const edgeLimit = optionalLimit(input, 'edgeLimit');
  const edgeAfter = optionalAfter(input, 'edgeAfter');
  if (edgeLimit !== undefined) query.edgeLimit = edgeLimit;
  if (edgeAfter !== undefined) query.edgeAfter = edgeAfter;
  return query;
}

export function createCommandPort(
  client: SqlClient,
  options: Wave2CommandOptions = {},
): ApiCoreCommandPort {
  return {
    capability: 'api-core-command',
    async execute(command) {
      const input = asRecord(command.input);
      const idempotencyKey = text(input, 'idempotencyKey');
      const hash = requestHash({ name: command.name, input });
      const capabilityGrant = await dispatchCapabilityGrantCommand(
        client,
        command.name,
        input,
        hash,
      );
      if (capabilityGrant !== undefined) return capabilityGrant;
      switch (command.name) {
        case 'admin.tenants.create':
          return createTenant(client, {
            slug: text(input, 'slug'),
            displayName: text(input, 'displayName'),
            idempotencyKey,
            requestHash: hash,
          });
        case 'admin.tenants.activate':
          return transitionTenant(client, {
            tenantId: text(input, 'tenantId'),
            expectedVersion: Number(input['expectedVersion']),
            lifecycle: 'active',
            eventType: 'tenant.activated',
            idempotencyKey,
            requestHash: hash,
          });
        case 'admin.tenants.suspend':
          return transitionTenant(client, {
            tenantId: text(input, 'tenantId'),
            expectedVersion: Number(input['expectedVersion']),
            lifecycle: 'suspended',
            eventType: 'tenant.suspended',
            idempotencyKey,
            requestHash: hash,
          });
        case 'admin.tenants.purge':
          return purgeTenant(client, {
            tenantId: text(input, 'tenantId'),
            expectedVersion: Number(input['expectedVersion']),
            idempotencyKey,
            requestHash: hash,
          });
        case 'admin.principals.resolve':
          return resolvePrincipal(client, {
            issuer: text(input, 'issuer'),
            subject: text(input, 'subject'),
            kind: text(input, 'kind') as 'user' | 'agent' | 'service',
            displayName: text(input, 'displayName'),
            idempotencyKey,
            requestHash: hash,
          });
        case 'admin.memberships.create': {
          const membership: {
            principalId: string;
            role: string;
            idempotencyKey: string;
            requestHash: Buffer;
            tenantId?: string;
            workspaceId?: string;
          } = {
            principalId: text(input, 'principalId'),
            role: text(input, 'role'),
            idempotencyKey,
            requestHash: hash,
          };
          if (typeof input['tenantId'] === 'string') membership.tenantId = input['tenantId'];
          if (typeof input['workspaceId'] === 'string')
            membership.workspaceId = input['workspaceId'];
          return createMembership(client, membership);
        }
        case 'objects.create': {
          const objectInput: {
            typeKey: string;
            workspaceId: string;
            idempotencyKey: string;
            requestHash: Buffer;
            objectId?: string;
          } = {
            typeKey: text(input, 'typeKey'),
            workspaceId: text(input, 'workspaceId'),
            idempotencyKey,
            requestHash: hash,
          };
          if (typeof input['objectId'] === 'string') objectInput.objectId = input['objectId'];
          return createObject(client, objectInput);
        }
        case 'objects.relate':
          return relateObjects(client, {
            fromObjectId: text(input, 'fromObjectId'),
            toObjectId: text(input, 'toObjectId'),
            relationshipType: text(input, 'relationshipType'),
            idempotencyKey,
            requestHash: hash,
          });
        case 'events.correct':
          return correctAttribution(client, {
            eventId: text(input, 'eventId'),
            objectId: text(input, 'objectId'),
            roleName: text(input, 'roleName'),
            idempotencyKey,
            requestHash: hash,
          });
        case 'queue.redrive':
          return redriveDeadWork(client, {
            workItemId: text(input, 'workItemId'),
            idempotencyKey,
            requestHash: hash,
          });
        default: {
          const handled =
            dispatchQueueCleanupCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchModuleCommand(client, command.name, input, idempotencyKey) ??
            dispatchUniversalPolicyCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchGovernanceCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchSpecializationCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchProcessingEventsCommand(client, command.name, input, idempotencyKey) ??
            dispatchRuntimeAuditCommand(client, command.name, input, idempotencyKey) ??
            dispatchProviderCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchM2Command(client, command.name, input, idempotencyKey, hash) ??
            dispatchM3Command(client, command.name, input, idempotencyKey, hash) ??
            dispatchM4Command(client, command.name, input, idempotencyKey, hash) ??
            dispatchM5Command(client, command.name, input, idempotencyKey, hash) ??
            dispatchModelSpendCommand(client, command.name, input) ??
            dispatchWave1Command(client, command.name, input) ??
            dispatchWave2Command(client, command.name, input, options) ??
            dispatchProcessingCommand(client, command.name, input, idempotencyKey, hash) ??
            dispatchHumanDecisionCommand(client, command.name, input, idempotencyKey, hash);
          if (handled) return handled;
          throw new Error('route_not_found');
        }
      }
    },
  };
}

export function createQueryPort(client: SqlClient): ApiCoreQueryPort {
  return {
    capability: 'api-core-query',
    async execute(query) {
      const input = asRecord(query.input);
      if (query.name === 'admin.registration.readback') return readRegistration(client, input);
      if (query.name === 'admin.capability-grants.list') return listCapabilityGrants(client, input);
      if (query.name === 'admin.tenants.purge_status') {
        return getTenantPurgeStatus(client, text(input, 'tenantId'));
      }
      const wave2 = dispatchWave2Query(client, query.name, input);
      if (wave2 !== undefined) return wave2;
      const module = dispatchModuleQuery(client, query.name, input);
      if (module !== undefined) return module;
      if (query.name === 'objects.get') {
        const row = await queryOne(
          client,
          `SELECT object_id, type_key, type_version, version
             FROM core.objects
            WHERE object_id = $1::uuid`,
          [text(input, 'objectId')],
        );
        if (!row) throw new Error('not_found');
        return row;
      }
      if (query.name === 'objects.list') {
        const result = await client.query(
          `SELECT object_id, type_key, type_version, version
             FROM core.objects
            ORDER BY created_at, object_id
            LIMIT 50`,
        );
        return { items: result.rows };
      }
      if (query.name === 'runs.get') return getRun(client, text(input, 'runId'));
      if (query.name === 'runs.events') {
        return getRunEvents(client, text(input, 'runId'), timelineQuery(input));
      }
      if (query.name === 'runs.result') return getRunResult(client, text(input, 'runId'));
      if (query.name === 'cases.get') return getCase(client, text(input, 'caseId'));
      if (query.name === 'cases.timeline') {
        return getCaseTimeline(client, text(input, 'caseId'), timelineQuery(input));
      }
      if (query.name === 'cases.graph') {
        return getCaseGraph(client, text(input, 'caseId'), graphQuery(input));
      }
      if (query.name === 'tenant.timeline') {
        return getAuthorizedTimeline(client, 'tenant', undefined, timelineQuery(input));
      }
      if (query.name === 'tasks.timeline') {
        return getAuthorizedTimeline(client, 'task', text(input, 'taskId'), timelineQuery(input));
      }
      if (query.name === 'executions.timeline') {
        return getAuthorizedTimeline(
          client,
          'execution',
          text(input, 'executionId'),
          timelineQuery(input),
        );
      }
      if (query.name === 'objects.timeline') {
        return getAuthorizedTimeline(
          client,
          'object',
          text(input, 'objectId'),
          timelineQuery(input),
        );
      }
      if (query.name === 'recovery.status') {
        const mode = await readRecoveryMode(client);
        return { mode, dispatchFrozen: mode === 'freeze' };
      }
      if (query.name === 'queue.items') {
        return listQueueItems(client, timelineQuery(input));
      }
      if (query.name === 'queue.dead_letter') {
        return listDeadLetterWork(client, timelineQuery(input));
      }
      const cleanup = dispatchQueueCleanupQuery(client, query.name, input);
      if (cleanup !== undefined) return cleanup;
      const provider = await dispatchProviderQuery(client, query.name, input);
      const governance = dispatchGovernanceQuery(client, query.name, input);
      if (governance !== undefined) return governance;
      const specialization = dispatchSpecializationQuery(client, query.name, input);
      if (specialization !== undefined) return specialization;
      if (provider !== undefined) return provider;
      const processing = await dispatchProcessingQuery(client, query.name, input);
      if (processing) return processing;
      const wave1 = await dispatchWave1Query(client, query.name, input);
      if (wave1) return wave1;
      const m4 = await dispatchM4Query(client, query.name, input);
      if (m4) return m4;
      throw new Error('route_not_found');
    },
  };
}

export async function lookupPrincipalIdentity(
  client: SqlClient,
  issuer: string,
  subject: string,
): Promise<{ principalId: string; kind: string; status: string } | undefined> {
  return queryOne(
    client,
    `SELECT principal_id AS "principalId", kind, status
       FROM core.lookup_identity($1, $2)`,
    [issuer, subject],
  );
}
