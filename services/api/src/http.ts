import { dispatchMessagingHttp } from './messaging-routes.js';
import type { ApiMessagingPort, MessageTracer } from '@agentdb/application';
import { dispatchInvoiceReviewQueueHttp } from './invoice-review-queue-routes.js';
import {
  parseReviewAttestationKeys,
  verifyInvoiceReviewAttestation,
  type ReviewAttestationKey,
} from './invoice-review-attestation.js';
import { handleProviderDispatch } from './provider-dispatch.js';
import { handleGovernanceMaterial } from './governance-material.js';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApiTiming } from './request-timing.js';
import type {
  ApiArtifactTransferPort,
  ApiActionReviewPort,
  ApiMailboxQueuePort,
  ApiInvoiceReviewQueuePort,
  ApiQueueDeliveryPort,
  ApiRequestUnitOfWorkPort,
  TelemetryPort,
} from '@agentdb/application';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import {
  parseFinalizeArtifactUploadRequest,
  parseStoreExecutionArtifactRequest,
} from '@agentdb/contracts';
import {
  allocateExecutionArtifactUpload,
  putExecutionArtifactUploadContent,
  finalizeExecutionArtifactUpload,
  artifactMetadata,
  readArtifactBytes,
} from './worker-binary-artifacts.js';
import {
  parseAllocateExecutionArtifactUploadRequest,
  parseFinalizeExecutionArtifactUploadRequest,
  MAX_WORKER_ARTIFACT_BYTES,
  isErrorCode,
} from '@agentdb/contracts';
import { readClaimArtifact, storeExecutionArtifact } from './worker-artifacts.js';
import { authenticateHttpRequest, type HttpAuthPorts } from './auth-edge.js';
import { resolveHttpAuthClass } from './auth-catalog.js';
import { errorBody, HttpCommandError, statusFor } from './errors.js';
import { dispatchHttp } from './routes.js';
import { parseModuleQuery } from './module-routes.js';
import { handleModuleEvidence } from './module-evidence.js';
import { dispatchQueueDeliveryHttp } from './queue-delivery-routes.js';
import { dispatchActionReviewHttp } from './action-review-routes.js';
import { dispatchMailboxQueueHttp } from './mailbox-queue-routes.js';
import { isFrozenDispatchPath } from './freeze.js';
import { handleArtifactUploadPut } from './artifact-upload.js';
import { handleArtifactUploadFinalize } from './artifact-finalize.js';
import {
  MAX_ARTIFACT_UPLOAD_BYTES,
  MAX_JSON_BODY_BYTES,
  MAX_PROVIDER_CALLBACK_BODY_BYTES,
} from './body-limits.js';

export { HttpCommandError } from './errors.js';

export interface AdminHttpServer {
  listen(): Promise<void>;
  close(): Promise<void>;
  readonly address: () => string | undefined;
}

function assertContentLengthWithin(request: IncomingMessage, maxBytes: number): void {
  const raw = request.headers['content-length'];
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return;
  if (Number(raw) > maxBytes) {
    throw new HttpCommandError('validation_failed', 'request body too large', 413);
  }
}

async function readBoundedBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  assertContentLengthWithin(request, maxBytes);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBytes) {
      throw new HttpCommandError('validation_failed', 'request body too large', 413);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function parseJsonBody(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown;
  } catch {
    throw new HttpCommandError('validation_failed', 'invalid json');
  }
}

async function readJsonBody(
  request: IncomingMessage,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<unknown> {
  const bytes = await readBoundedBody(request, maxBytes);
  return bytes.length === 0 ? {} : parseJsonBody(bytes);
}

async function readRawBody(
  request: IncomingMessage,
  maxBytes = MAX_PROVIDER_CALLBACK_BODY_BYTES,
): Promise<Uint8Array> {
  return readBoundedBody(request, maxBytes);
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function parseListQuery(url: URL): {
  limit?: number;
  after?: string;
  edgeLimit?: number;
  edgeAfter?: string;
  purpose?: string;
} {
  const listQuery: {
    limit?: number;
    after?: string;
    edgeLimit?: number;
    edgeAfter?: string;
    purpose?: string;
  } = {};
  const limitRaw = url.searchParams.get('limit');
  if (limitRaw !== null) {
    const limit = Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 4096) {
      throw new HttpCommandError('validation_failed', 'limit');
    }
    listQuery.limit = limit;
  }
  const after = url.searchParams.get('after');
  if (after !== null) {
    if (after.length === 0 || after.length > 512) {
      throw new HttpCommandError('validation_failed', 'after');
    }
    listQuery.after = after;
  }
  const edgeLimitRaw = url.searchParams.get('edgeLimit');
  if (edgeLimitRaw !== null) {
    const edgeLimit = Number(edgeLimitRaw);
    if (!Number.isInteger(edgeLimit) || edgeLimit < 1 || edgeLimit > 4096) {
      throw new HttpCommandError('validation_failed', 'edgeLimit');
    }
    listQuery.edgeLimit = edgeLimit;
  }
  const edgeAfter = url.searchParams.get('edgeAfter');
  if (edgeAfter !== null) {
    if (edgeAfter.length === 0 || edgeAfter.length > 512) {
      throw new HttpCommandError('validation_failed', 'edgeAfter');
    }
    listQuery.edgeAfter = edgeAfter;
  }
  const purpose = url.searchParams.get('purpose');
  if (
    purpose !== null &&
    (purpose.length === 0 || purpose.length > 128 || !/^[a-z][a-z0-9._:-]{0,127}$/.test(purpose))
  ) {
    throw new HttpCommandError('validation_failed', 'purpose');
  }
  if (purpose !== null) listQuery.purpose = purpose;
  return listQuery;
}

export function createAdminHttpServer(options: {
  reviewAttestationKeys?: readonly ReviewAttestationKey[];
  unitOfWork: ApiRequestUnitOfWorkPort;
  queueDelivery?: ApiQueueDeliveryPort;
  actionReview?: ApiActionReviewPort;
  mailboxQueue?: ApiMailboxQueuePort;
  messaging?: ApiMessagingPort;
  /** Server spans for message routes; without it the trace context only propagates. */
  messageTracer?: MessageTracer;
  invoiceReviewQueue?: ApiInvoiceReviewQueuePort;
  auth: HttpAuthPorts;
  port: number;
  host?: string;
  artifacts?: ApiArtifactTransferPort;
  telemetry?: TelemetryPort;
  logging?: (record: Record<string, unknown>) => void;
  readiness?: () => Promise<{ dispatchFrozen: boolean }>;
}): AdminHttpServer {
  const host = options.host ?? '127.0.0.1';
  const timing = createApiTiming(options.telemetry);
  function sendJson(
    response: ServerResponse,
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ): void {
    const json = timing.serialize(body);
    response.writeHead(status, { ...headers, 'content-type': 'application/json; charset=utf-8' });
    response.end(json);
  }
  const reviewKeys =
    options.reviewAttestationKeys ??
    parseReviewAttestationKeys(process.env['AGENTDB_REVIEW_ATTESTATION_KEYS']);
  const serverImpl = createServer((request, response) => {
    void handle(request, response);
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const started = Date.now();
    const correlationId = header(request, 'x-agentdb-correlation-id') ?? randomUUID();
    let requestPath = 'request';
    try {
      const url = new URL(request.url ?? '/', 'http://api.local');
      const method = request.method ?? 'GET';
      const path = url.pathname;
      requestPath = path;
      if (method === 'GET' && (path === '/health' || path === '/version')) {
        sendJson(
          response,
          200,
          path === '/health' ? { status: 'alive', service: 'api' } : RELEASE_MANIFEST.components,
        );
        return;
      }
      if (method === 'GET' && path === '/ready') {
        try {
          const frozen = options.readiness ? await options.readiness() : { dispatchFrozen: false };
          sendJson(response, 200, { status: 'ready', dispatchFrozen: frozen.dispatchFrozen });
        } catch {
          sendJson(response, 503, { status: 'unavailable', dispatchFrozen: false });
        }
        return;
      }
      if (resolveHttpAuthClass(method, path) === undefined) {
        sendJson(response, 404, errorBody('route_not_found', correlationId));
        return;
      }
      const isProviderCallback = path.startsWith('/v1/provider-callbacks/');
      const rawBody =
        method === 'POST' && isProviderCallback
          ? await readRawBody(request, MAX_PROVIDER_CALLBACK_BODY_BYTES)
          : undefined;
      const identity = await timing.measure('authentication', () =>
        authenticateHttpRequest(request, path, method, rawBody, options.auth),
      );
      const uploadContent =
        method === 'PUT' &&
        resolveHttpAuthClass(method, path) === 'client' &&
        /^\/v1\/artifact-uploads\/[0-9a-f-]{36}\/content$/.test(path);
      if (uploadContent && identity && options.artifacts) {
        assertContentLengthWithin(request, MAX_ARTIFACT_UPLOAD_BYTES);
        const uploadId = path.split('/')[3] ?? '';
        const result = await handleArtifactUploadPut({
          uploadId,
          request,
          identity,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
        });
        sendJson(response, 200, result);
        return;
      }
      const workerUpload =
        /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/artifact-uploads(?:\/([0-9a-f-]{36})\/(content|finalize))?$/.exec(
          path,
        );
      if (method === 'PUT' && workerUpload?.[3] === 'content' && identity && options.artifacts) {
        assertContentLengthWithin(request, MAX_WORKER_ARTIFACT_BYTES);
        const result = await putExecutionArtifactUploadContent({
          executionId: workerUpload[1]!,
          uploadId: workerUpload[2]!,
          request,
          identity,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
        });
        sendJson(response, 200, result);
        return;
      }
      if (method !== 'POST' && method !== 'GET') {
        sendJson(response, 404, errorBody('route_not_found', correlationId));
        return;
      }
      if (!identity) {
        sendJson(response, 401, errorBody('authentication_required', correlationId));
        return;
      }
      if (path.startsWith('/v1/provider-dispatches/')) {
        if (!options.artifacts)
          throw new HttpCommandError('invalid_transition', 'artifact store unavailable');
        const result = await handleProviderDispatch({
          method,
          path,
          identity,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
          body: method === 'POST' ? await readJsonBody(request, 6_100_000) : {},
        });
        if (result.bytes) {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': result.bytes.length,
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
          });
          response.end(result.bytes);
        } else sendJson(response, result.status, result.body);
        return;
      }
      const idempotencyKey = header(request, 'idempotency-key');
      const executionArtifact =
        method === 'POST'
          ? /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/artifacts$/.exec(path)
          : null;
      const body =
        method === 'POST'
          ? isProviderCallback
            ? parseJsonBody(rawBody!)
            : await readJsonBody(request, executionArtifact ? 524288 : MAX_JSON_BODY_BYTES)
          : {};
      if (method === 'POST' && isFrozenDispatchPath(path)) {
        await options.unitOfWork.run(identity, async (scope) => {
          const status = (await scope.queries.execute({
            name: 'recovery.status',
            input: {},
          })) as { dispatchFrozen?: boolean };
          if (status.dispatchFrozen) {
            throw new HttpCommandError('permission_denied', 'recovery freeze', 503);
          }
        });
      }
      const reviewQueue = await dispatchInvoiceReviewQueueHttp(
        method,
        path,
        identity,
        idempotencyKey,
        body,
        options.invoiceReviewQueue,
        reviewKeys,
      );
      if (reviewQueue) {
        if (reviewQueue.status === 204) {
          response.writeHead(204);
          response.end();
        } else sendJson(response, reviewQueue.status, reviewQueue.body);
        return;
      }
      if (method === 'POST' && path === '/v1/invoice-reviews/decide') {
        const verified = verifyInvoiceReviewAttestation(body, reviewKeys);
        const invoke = verified['invoke'] as Record<string, unknown>;
        if (idempotencyKey !== invoke['receipt_id'])
          throw new HttpCommandError('validation_failed', 'review receipt idempotency key');
        const result = await options.unitOfWork.run(identity, (scope) =>
          scope.commands.execute({
            name: 'invoice.review.decide',
            input: { ...verified, idempotencyKey },
          }),
        );
        sendJson(response, 200, result);
        return;
      }
      if (
        method === 'POST' &&
        /^\/v1\/worker\/executions\/[0-9a-f-]{36}\/(actions|governance\/evaluations)$/.test(path)
      ) {
        const governed =
          path.endsWith('/evaluations') ||
          (body !== null && typeof body === 'object' && 'governanceSnapshotId' in body);
        if (governed) {
          if (!idempotencyKey || !options.artifacts)
            throw new HttpCommandError(
              'invalid_transition',
              'governance evidence store unavailable',
            );
          const result = await handleGovernanceMaterial({
            path,
            body,
            identity,
            idempotencyKey,
            unitOfWork: options.unitOfWork,
            artifacts: options.artifacts,
          });
          if (result) {
            sendJson(response, result.status, result.body);
            return;
          }
        }
      }
      const message = await dispatchMessagingHttp(method, url, identity, body, options.messaging, {
        ...(options.messageTracer ? { tracer: options.messageTracer } : {}),
        ...(header(request, 'traceparent') ? { traceparent: header(request, 'traceparent')! } : {}),
      });
      if (message) {
        sendJson(response, message.status, message.body, message.headers);
        return;
      }
      const queued = await dispatchQueueDeliveryHttp(
        method,
        path,
        identity,
        idempotencyKey,
        body,
        options.queueDelivery,
      );
      if (queued) {
        if (queued.status === 204) {
          response.writeHead(204);
          response.end();
        } else sendJson(response, queued.status, queued.body);
        return;
      }
      const reviewed = await dispatchActionReviewHttp(
        method,
        path,
        identity,
        idempotencyKey,
        body,
        options.actionReview,
      );
      if (reviewed) {
        if (reviewed.status === 204) {
          response.writeHead(204);
          response.end();
        } else sendJson(response, reviewed.status, reviewed.body);
        return;
      }
      const mailbox = await dispatchMailboxQueueHttp(
        method,
        path,
        identity,
        idempotencyKey,
        body,
        options.mailboxQueue,
      );
      if (mailbox) {
        if (mailbox.status === 204) {
          response.writeHead(204);
          response.end();
        } else sendJson(response, mailbox.status, mailbox.body);
        return;
      }
      if (
        method === 'POST' &&
        workerUpload &&
        (!workerUpload[3] || workerUpload[3] === 'finalize')
      ) {
        if (!idempotencyKey)
          throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
        if (!options.artifacts)
          throw new HttpCommandError('invalid_transition', 'artifact store unavailable');
        const common = {
          executionId: workerUpload[1]!,
          identity,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
          idempotencyKey,
        };
        const result =
          workerUpload[3] === 'finalize'
            ? await finalizeExecutionArtifactUpload({
                ...common,
                uploadId: workerUpload[2]!,
                body: parseFinalizeExecutionArtifactUploadRequest(body),
              })
            : await allocateExecutionArtifactUpload({
                ...common,
                body: parseAllocateExecutionArtifactUploadRequest(body),
              });
        sendJson(response, 201, result);
        return;
      }
      if (executionArtifact) {
        if (!idempotencyKey)
          throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
        if (!options.artifacts)
          throw new HttpCommandError('invalid_transition', 'artifact store unavailable');
        const artifact = await storeExecutionArtifact({
          executionId: executionArtifact[1]!,
          body: parseStoreExecutionArtifactRequest(body),
          identity,
          idempotencyKey,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
        });
        sendJson(response, 201, artifact);
        return;
      }
      const finalizeMatch =
        method === 'POST' && /^\/v1\/artifact-uploads\/[0-9a-f-]{36}\/finalize$/.test(path);
      if (finalizeMatch && options.artifacts) {
        if (!idempotencyKey) {
          throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
        }
        const parsed = parseFinalizeArtifactUploadRequest(body);
        const uploadId = path.split('/')[3] ?? '';
        const result = await handleArtifactUploadFinalize({
          uploadId,
          sha256: parsed.sha256,
          byteLength: parsed.byteLength,
          identity,
          idempotencyKey,
          unitOfWork: options.unitOfWork,
          artifacts: options.artifacts,
        });
        sendJson(response, 200, result);
        return;
      }
      const moduleEvidence = await handleModuleEvidence({
        method,
        path,
        body,
        identity,
        idempotencyKey: idempotencyKey ?? '',
        unitOfWork: options.unitOfWork,
        ...(options.artifacts ? { artifacts: options.artifacts } : {}),
      });
      if (moduleEvidence) {
        sendJson(response, moduleEvidence.status, moduleEvidence.body);
        return;
      }
      const result = await options.unitOfWork.run(identity, async (scope) => {
        if (method === 'POST' && isFrozenDispatchPath(path)) {
          const status = (await scope.queries.execute({
            name: 'recovery.status',
            input: {},
          })) as { dispatchFrozen?: boolean };
          if (status.dispatchFrozen) {
            throw new HttpCommandError('permission_denied', 'recovery freeze', 503);
          }
        }
        const listQuery =
          method === 'GET' &&
          (path.startsWith('/v1/data/') || path === '/v1/worker/module-readiness')
            ? parseModuleQuery(url)
            : method === 'GET' &&
                (path.endsWith('/events') ||
                  path.endsWith('/timeline') ||
                  path.endsWith('/graph') ||
                  path.endsWith('/capability-grants') ||
                  path === '/v1/queue/items' ||
                  path === '/v1/queue/dead-letter')
              ? parseListQuery(url)
              : undefined;
        return dispatchHttp(method, path, identity, idempotencyKey, body, scope, listQuery);
      });
      if (
        method === 'GET' &&
        /^\/v1\/(?:worker\/attempts\/[^/]+\/)?artifacts\/[^/]+\/bytes$/.test(path)
      ) {
        if (!options.artifacts)
          throw new HttpCommandError('invalid_transition', 'artifact store unavailable');
        const bytes = await readArtifactBytes(
          result.body as Record<string, unknown>,
          options.artifacts,
          path.startsWith('/v1/worker/') ? MAX_WORKER_ARTIFACT_BYTES : MAX_ARTIFACT_UPLOAD_BYTES,
        );
        // Recheck attempt authority after reading storage, before releasing any bytes.
        if (path.startsWith('/v1/worker/'))
          await options.unitOfWork.run(identity, (scope) =>
            dispatchHttp(method, path, identity, idempotencyKey, body, scope),
          );
        response.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': bytes.length,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        response.end(bytes);
        return;
      }
      if (method === 'GET' && /^\/v1\/worker\/attempts\/[^/]+\/artifacts\/[^/]+$/.test(path)) {
        sendJson(response, 200, artifactMetadata(result.body as Record<string, unknown>));
        return;
      }
      if (
        method === 'GET' &&
        /^\/v1\/worker\/attempts\/[^/]+\/artifacts\/[^/]+\/content$/.test(path)
      ) {
        if (!options.artifacts)
          throw new HttpCommandError('invalid_transition', 'artifact store unavailable');
        sendJson(
          response,
          200,
          await readClaimArtifact(result.body as Record<string, unknown>, options.artifacts),
        );
        return;
      }
      if (method === 'GET' && /\/v1\/artifacts\/[^/]+\/content$/.test(path)) {
        const record = result.body as Record<string, unknown>;
        const handle = typeof record['handle'] === 'string' ? record['handle'] : '';
        if (options.artifacts && handle) {
          // Same size and sha256 commitment check as the /bytes route: corrupt
          // or truncated storage must fail closed instead of returning content.
          const bytes = await readArtifactBytes(
            record,
            options.artifacts,
            MAX_ARTIFACT_UPLOAD_BYTES,
          );
          sendJson(response, 200, {
            ...record,
            content: bytes.toString('utf8'),
            sha256: record['sha256'],
          });
          options.telemetry?.record('api.latency_ms', {
            path,
            status: 200,
            value: Date.now() - started,
          });
          return;
        }
      }
      const moduleDenied =
        result.body &&
        typeof result.body === 'object' &&
        !Array.isArray(result.body) &&
        (result.body as Record<string, unknown>)['error'] === 'policy_denied';
      sendJson(response, moduleDenied ? 403 : result.status, result.body);
      options.telemetry?.record('api.latency_ms', {
        path,
        status: result.status,
        value: Date.now() - started,
      });
      options.logging?.({
        service: 'api',
        path,
        status: result.status,
        durationMs: Date.now() - started,
        correlationId,
      });
    } catch (error) {
      const detail =
        typeof error === 'object' && error !== null && 'detail' in error ? error.detail : undefined;
      const httpError = error instanceof HttpCommandError ? error : undefined;
      const errorCode =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined;
      const candidateCode =
        httpError?.code ??
        (errorCode === 'size_exceeded' ? 'validation_failed' : undefined) ??
        errorCode ??
        (error instanceof Error ? error.message : 'internal_error');
      const code = isErrorCode(candidateCode) ? candidateCode : 'internal_error';
      const frozen = httpError?.status === 503 || detail === 'recovery freeze';
      const explicitStatus = httpError?.status ?? (errorCode === 'size_exceeded' ? 413 : undefined);
      const status = statusFor(code, frozen ? 503 : explicitStatus);
      const transactionConflict =
        status === 409 &&
        code === 'version_conflict' &&
        typeof error === 'object' &&
        error !== null &&
        'retryable' in error &&
        error.retryable === true;
      // An exhausted message budget names the seconds until its period resets.
      const retryAfter =
        code === 'budget_exhausted' &&
        typeof error === 'object' &&
        error !== null &&
        'retryAfterSeconds' in error &&
        Number.isSafeInteger(error.retryAfterSeconds) &&
        Number(error.retryAfterSeconds) > 0
          ? String(error.retryAfterSeconds)
          : undefined;
      sendJson(
        response,
        status,
        errorBody(
          code,
          correlationId,
          status === 503 || transactionConflict || code === 'budget_exhausted',
        ),
        retryAfter ? { 'retry-after': retryAfter } : {},
      );
      options.logging?.({
        service: 'api',
        path: requestPath,
        status,
        durationMs: Date.now() - started,
        correlationId,
        outcome: 'failure',
        errorCode: code,
      });
      options.telemetry?.record(
        status === 401 || status === 403 ? 'api.authorization_denied' : 'api.errors',
        { path: 'request', status, code },
      );
    }
  }

  return {
    address: () => {
      const value = serverImpl.address();
      if (!value || typeof value === 'string') return undefined;
      return `http://${host}:${value.port}`;
    },
    listen() {
      return new Promise<void>((resolve, reject) => {
        serverImpl.listen(options.port, host, () => resolve());
        serverImpl.once('error', reject);
      });
    },
    close() {
      timing.close();
      return new Promise<void>((resolve, reject) => {
        serverImpl.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
