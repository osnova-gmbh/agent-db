import {
  parseCreateExperimentRequest,
  parseCreateLearningRequest,
  parseHoldProcessingItemRequest,
  parseIngestSignalRequest,
  parseListExperimentsQuery,
  parseListLearningsQuery,
  parseListSignalsQuery,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;

const ID = '[0-9a-f-]{36}';

/** Query-string values are strings; coerce the numeric ones before strict parsing. */
function queryRecord(raw: Readonly<Record<string, string>> | undefined): Record<string, unknown> {
  const record: Record<string, unknown> = { ...(raw ?? {}) };
  if (typeof record['limit'] === 'string') {
    const limit = Number(record['limit']);
    if (!Number.isInteger(limit)) throw new HttpCommandError('validation_failed', 'limit');
    record['limit'] = limit;
  }
  return record;
}

function tenantOf(identity: RequestIdentity): string {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
  return identity.tenantId;
}

/** Wave 1 routes: signals, evolution ledger, per-item processing hold/release. */
export function dispatchWave1Http(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
): Result | undefined {
  if (method === 'POST') {
    if (path === '/v1/signals') {
      return command(
        'signals.ingest',
        {
          ...parseIngestSignalRequest(body),
          tenantId: tenantOf(identity),
          actorPrincipalId: identity.principalId,
        },
        201,
      );
    }
    if (path === '/v1/evolution/learnings') {
      return command(
        'evolution.learnings.create',
        {
          ...parseCreateLearningRequest(body),
          tenantId: tenantOf(identity),
          proposedByPrincipalId: identity.principalId,
        },
        201,
      );
    }
    if (path === '/v1/evolution/experiments') {
      return command(
        'evolution.experiments.create',
        { ...parseCreateExperimentRequest(body), tenantId: tenantOf(identity) },
        201,
      );
    }
    const hold = new RegExp(`^/v1/processing-items/(${ID})/(hold|release)$`).exec(path);
    if (hold) {
      const common = {
        tenantId: tenantOf(identity),
        processingId: hold[1],
        actorPrincipalId: identity.principalId,
      };
      return hold[2] === 'hold'
        ? command('processing.hold', { ...common, ...parseHoldProcessingItemRequest(body) }, 200)
        : command('processing.release', common, 200);
    }
  }
  if (method === 'GET') {
    if (path === '/v1/signals') {
      return query('signals.list', {
        ...parseListSignalsQuery(queryRecord(rawQuery)),
        tenantId: tenantOf(identity),
      });
    }
    if (path === '/v1/evolution/learnings') {
      return query('evolution.learnings.list', {
        ...parseListLearningsQuery(queryRecord(rawQuery)),
        tenantId: tenantOf(identity),
      });
    }
    if (path === '/v1/evolution/experiments') {
      return query('evolution.experiments.list', {
        ...parseListExperimentsQuery(queryRecord(rawQuery)),
        tenantId: tenantOf(identity),
      });
    }
  }
  return undefined;
}
