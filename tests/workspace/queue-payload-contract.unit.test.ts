// pg-boss is shared by all tenants and has no row-level security, so job payloads
// may carry identifiers only. This suite pins the payload contract, the set of
// pg-boss write sites, and the adapter wiring that enforces the contract at runtime.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  QUEUE_PAYLOAD_CONTRACT,
  QUEUE_PAYLOAD_VALUE_TYPES,
  QueuePayloadContractError,
  assertQueuePayload,
  type QueuePayloadFamily,
} from '../../packages/queue-pgboss/src/internal/payload-contract.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const U = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const ID = '6f1c2a5e-8d4b-4c3a-9e2f-0a1b2c3d4e5f';
const ID2 = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';
const SHA = 'a'.repeat(64);

describe('queue payload contract table', () => {
  it('pins every value type', () => {
    expect(QUEUE_PAYLOAD_VALUE_TYPES).toEqual({
      uuid: `^${U}$`,
      'work-business-key': `^work:${U}$`,
      'action-business-key': `^action:${U}$`,
      'transition-version': '^[1-9][0-9]{0,18}$',
      'legacy-dispatch-job-id': `^agentdb-dispatch-${U}$`,
      'work-queue-name': `^agentdb\\.work(?:\\.${U})?$`,
      'publication-kind': '^queue\\.publication$',
      'action-dispatch-kind': '^dispatch$',
      'action-reconcile-kind': '^reconcile$',
      'action-review-kind': '^review$',
      'mailbox-scan-kind': '^scan$',
      'mailbox-attachment-kind': '^attachment$',
      'sha256-hex': '^[0-9a-f]{64}$',
      'external-reference': '^[^\\u0000-\\u001f\\u007f]{1,512}$',
      'maintenance-artifact-orphans-kind': '^artifact_orphans$',
      'maintenance-failed-work-kind': '^failed_work$',
      'maintenance-tenant-purge-kind': '^tenant_purge$',
    });
    expect(Object.isFrozen(QUEUE_PAYLOAD_VALUE_TYPES)).toBe(true);
  });

  it('pins every queue family and its exact keys', () => {
    const action = (kind: string) => ({
      tenantId: 'uuid',
      actionId: 'uuid',
      kind,
      transitionVersion: 'transition-version',
      businessKey: 'action-business-key',
    });
    expect(QUEUE_PAYLOAD_CONTRACT).toEqual([
      {
        family: 'work.dispatch',
        queuePattern: `^agentdb\\.work\\.${U}$`,
        required: { dispatchId: 'uuid', businessKey: 'work-business-key' },
        optional: {},
      },
      {
        family: 'work.legacy-publication',
        queuePattern: `^agentdb\\.work(?:\\.${U})?$`,
        required: {
          kind: 'publication-kind',
          dispatchId: 'uuid',
          jobId: 'legacy-dispatch-job-id',
          queueName: 'work-queue-name',
          workItemId: 'uuid',
        },
        optional: { runId: 'uuid', taskId: 'uuid' },
      },
      {
        family: 'action.dispatch',
        queuePattern: '^agentdb\\.action\\.dispatch$',
        required: action('action-dispatch-kind'),
        optional: {},
      },
      {
        family: 'action.reconcile',
        queuePattern: '^agentdb\\.action\\.reconcile$',
        required: action('action-reconcile-kind'),
        optional: {},
      },
      {
        family: 'action.review',
        queuePattern: `^agentdb\\.action\\.review\\.${U}$`,
        required: action('action-review-kind'),
        optional: {},
      },
      {
        family: 'invoice.review',
        queuePattern: `^agentdb\\.invoice\\.review\\.${U}\\.[0-9a-f]{64}$`,
        required: { tenantId: 'uuid', invocationId: 'uuid' },
        optional: {},
      },
      {
        family: 'timer',
        queuePattern: '^agentdb\\.timer$',
        required: { tenantId: 'uuid', timerId: 'uuid', waitId: 'uuid' },
        optional: {},
      },
      {
        family: 'message.outbound',
        queuePattern: '^agentdb\\.message\\.outbound\\.[0-9a-f]{64}$',
        required: { deliveryId: 'uuid' },
        optional: {},
      },
      {
        family: 'discovery.scan',
        queuePattern: `^agentdb\\.discovery\\.scan\\.${U}\\.${U}$`,
        required: { tenantId: 'uuid', sourceId: 'uuid', kind: 'mailbox-scan-kind' },
        optional: {},
      },
      {
        family: 'discovery.attachment',
        queuePattern: `^agentdb\\.discovery\\.attachment\\.${U}\\.${U}$`,
        required: {
          tenantId: 'uuid',
          sourceId: 'uuid',
          kind: 'mailbox-attachment-kind',
          eventId: 'sha256-hex',
          messageId: 'external-reference',
          attachmentRef: 'external-reference',
        },
        optional: {},
      },
      {
        family: 'maintenance.artifact-orphans',
        queuePattern: '^agentdb\\.maintenance\\.artifact_orphans$',
        required: { kind: 'maintenance-artifact-orphans-kind' },
        optional: {},
      },
      {
        family: 'maintenance.failed-work',
        queuePattern: '^agentdb\\.maintenance\\.failed_work$',
        required: { kind: 'maintenance-failed-work-kind' },
        optional: {},
      },
      {
        family: 'maintenance.tenant-purge',
        queuePattern: '^agentdb\\.maintenance\\.tenant_purge$',
        required: { kind: 'maintenance-tenant-purge-kind' },
        optional: {},
      },
    ]);
    expect(Object.isFrozen(QUEUE_PAYLOAD_CONTRACT)).toBe(true);
    for (const entry of QUEUE_PAYLOAD_CONTRACT) {
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(entry.required)).toBe(true);
      expect(Object.isFrozen(entry.optional)).toBe(true);
    }
  });
});

describe('assertQueuePayload', () => {
  const accepted: Array<[string, Record<string, string>]> = [
    [`agentdb.work.${ID}`, { dispatchId: ID, businessKey: `work:${ID2}` }],
    [
      'agentdb.work',
      {
        kind: 'queue.publication',
        dispatchId: ID,
        jobId: `agentdb-dispatch-${ID}`,
        queueName: 'agentdb.work',
        workItemId: ID2,
        runId: ID2,
      },
    ],
    [
      `agentdb.work.${ID}`,
      {
        kind: 'queue.publication',
        dispatchId: ID,
        jobId: `agentdb-dispatch-${ID}`,
        queueName: `agentdb.work.${ID}`,
        workItemId: ID2,
        taskId: ID2,
      },
    ],
    [
      'agentdb.action.dispatch',
      {
        tenantId: ID,
        actionId: ID2,
        kind: 'dispatch',
        transitionVersion: '3',
        businessKey: `action:${ID2}`,
      },
    ],
    [
      'agentdb.action.reconcile',
      {
        tenantId: ID,
        actionId: ID2,
        kind: 'reconcile',
        transitionVersion: '12',
        businessKey: `action:${ID2}`,
      },
    ],
    [
      `agentdb.action.review.${ID}`,
      {
        tenantId: ID,
        actionId: ID2,
        kind: 'review',
        transitionVersion: '1',
        businessKey: `action:${ID2}`,
      },
    ],
    [`agentdb.invoice.review.${ID}.${SHA}`, { tenantId: ID, invocationId: ID2 }],
    ['agentdb.timer', { tenantId: ID, timerId: ID2, waitId: ID }],
    [`agentdb.message.outbound.${SHA}`, { deliveryId: ID }],
    [`agentdb.discovery.scan.${ID}.${ID2}`, { tenantId: ID, sourceId: ID2, kind: 'scan' }],
    [
      `agentdb.discovery.attachment.${ID}.${ID2}`,
      {
        tenantId: ID,
        sourceId: ID2,
        kind: 'attachment',
        eventId: SHA,
        messageId: '<id-1@mail.example>',
        attachmentRef: 'provider-attachment-0001',
      },
    ],
    ['agentdb.maintenance.artifact_orphans', { kind: 'artifact_orphans' }],
    ['agentdb.maintenance.failed_work', { kind: 'failed_work' }],
    ['agentdb.maintenance.tenant_purge', { kind: 'tenant_purge' }],
  ];

  it.each(accepted)('accepts the id-only payload for %s', (queue, data) => {
    expect(() => assertQueuePayload(queue, data)).not.toThrow();
  });

  it('covers every family with an accepted example', () => {
    const covered = new Set(
      accepted.flatMap(([queue, data]) =>
        QUEUE_PAYLOAD_CONTRACT.filter(
          (entry) => new RegExp(entry.queuePattern).test(queue) && conforms(entry, data),
        ).map((entry) => entry.family),
      ),
    );
    expect([...covered].sort()).toEqual(QUEUE_PAYLOAD_CONTRACT.map((e) => e.family).sort());
  });

  const timer = { tenantId: ID, timerId: ID2, waitId: ID };
  const rejected: Array<[string, string, unknown]> = [
    ['unknown queue', 'agentdb.unpinned', { dispatchId: ID }],
    [
      'legacy shared queue for new dispatch',
      'agentdb.work',
      { dispatchId: ID, businessKey: `work:${ID}` },
    ],
    ['body key', 'agentdb.timer', { ...timer, body: 'x' }],
    ['content key', `agentdb.message.outbound.${SHA}`, { deliveryId: ID, content: 'hi' }],
    [
      'prompt key',
      `agentdb.work.${ID}`,
      { dispatchId: ID, businessKey: `work:${ID}`, prompt: 'p' },
    ],
    ['missing key', 'agentdb.timer', { tenantId: ID, timerId: ID2 }],
    ['nested object', `agentdb.message.outbound.${SHA}`, { deliveryId: { id: ID } }],
    ['array value', 'agentdb.timer', { ...timer, waitId: [ID] }],
    ['number value', 'agentdb.timer', { ...timer, waitId: 7 }],
    ['null value', 'agentdb.timer', { ...timer, waitId: null }],
    ['free text in an id', 'agentdb.timer', { ...timer, waitId: 'please wire 5000 EUR' }],
    [
      'long string',
      `agentdb.work.${ID}`,
      { dispatchId: ID, businessKey: `work:${'x'.repeat(300)}` },
    ],
    [
      'business key with content',
      `agentdb.work.${ID}`,
      { dispatchId: ID, businessKey: 'invoice ACME GmbH overdue' },
    ],
    [
      'oversized external reference',
      `agentdb.discovery.attachment.${ID}.${ID2}`,
      {
        tenantId: ID,
        sourceId: ID2,
        kind: 'attachment',
        eventId: SHA,
        messageId: 'm'.repeat(513),
        attachmentRef: 'a',
      },
    ],
    [
      'multi-line external reference',
      `agentdb.discovery.attachment.${ID}.${ID2}`,
      {
        tenantId: ID,
        sourceId: ID2,
        kind: 'attachment',
        eventId: SHA,
        messageId: 'Subject: salary\nDear Bob',
        attachmentRef: 'a',
      },
    ],
    [
      'kind for the wrong action queue',
      'agentdb.action.dispatch',
      {
        tenantId: ID,
        actionId: ID2,
        kind: 'review',
        transitionVersion: '1',
        businessKey: `action:${ID2}`,
      },
    ],
    [
      'fractional version',
      'agentdb.action.reconcile',
      {
        tenantId: ID,
        actionId: ID2,
        kind: 'reconcile',
        transitionVersion: '1.5',
        businessKey: `action:${ID2}`,
      },
    ],
    ['array payload', 'agentdb.timer', [ID]],
    ['string payload', 'agentdb.timer', 'hello'],
    ['null payload', 'agentdb.timer', null],
    ['class instance', 'agentdb.timer', Object.assign(new (class Box {})(), timer)],
    ['symbol key', 'agentdb.timer', { ...timer, [Symbol('body')]: 'x' }],
    ['oversized queue name', `agentdb.work.${'x'.repeat(300)}`, { dispatchId: ID }],
  ];

  it.each(rejected)('rejects %s', (_name, queue, data) => {
    expect(() => assertQueuePayload(queue, data)).toThrow(QueuePayloadContractError);
  });

  it('never echoes payload values in the error', () => {
    const secret = 'customer secret 4111 1111 1111 1111';
    try {
      assertQueuePayload('agentdb.timer', { ...timer, waitId: secret });
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(secret);
    }
  });
});

function conforms(entry: QueuePayloadFamily, data: Record<string, string>): boolean {
  const allowed = { ...entry.required, ...entry.optional };
  return (
    Object.keys(data).every((key) => key in allowed) &&
    Object.keys(entry.required).every((key) => key in data)
  );
}

// ---------------------------------------------------------------------------
// Static scan of pg-boss write sites.
// ---------------------------------------------------------------------------

const WRITE_METHODS = new Set(['send', 'sendMany', 'insert', 'schedule', 'publish']);
/** Argument index of the job payload, per write method. */
const PAYLOAD_ARGUMENT: Record<string, number> = {
  send: 1,
  sendMany: 1,
  insert: 1,
  schedule: 2,
  publish: 0,
};

type Payload = 'not-pgboss' | 'pass-through' | readonly string[];
interface Site {
  site: string;
  payload: Payload;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

function scannedFiles(): string[] {
  const files: string[] = [];
  for (const tree of ['packages', 'services']) {
    for (const component of readdirSync(join(root, tree))) {
      const src = join(root, tree, component, 'src');
      if (existsSync(src) && statSync(src).isDirectory()) files.push(...sourceFiles(src));
    }
  }
  return files.sort();
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.ES2022, true);
}

function objectKeys(literal: ts.ObjectLiteralExpression): string[] | undefined {
  const keys: string[] = [];
  for (const property of literal.properties) {
    if (ts.isShorthandPropertyAssignment(property)) keys.push(property.name.text);
    else if (ts.isPropertyAssignment(property) && !ts.isComputedPropertyName(property.name))
      keys.push(property.name.getText());
    else return undefined;
  }
  return keys.sort();
}

function enclosingFunction(node: ts.Node): ts.Node {
  let current = node.parent;
  while (current && !ts.isFunctionLike(current)) current = current.parent;
  return current ?? node.getSourceFile();
}

function resolveLiteral(expression: ts.Expression): ts.ObjectLiteralExpression | undefined {
  let value = expression;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value)) value = value.expression;
  if (ts.isObjectLiteralExpression(value)) return value;
  if (!ts.isIdentifier(value)) return undefined;
  let found: ts.ObjectLiteralExpression | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === value.text &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    )
      found = node.initializer;
    ts.forEachChild(node, visit);
  };
  visit(enclosingFunction(expression));
  return found;
}

function findDataProperty(node: ts.Node): ts.Expression | undefined {
  let found: ts.Expression | undefined;
  const visit = (child: ts.Node): void => {
    if (found) return;
    if (ts.isPropertyAssignment(child) && child.name.getText() === 'data')
      found = child.initializer;
    else ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

function payloadOf(call: ts.CallExpression, method: string, file: string): Payload {
  if (/\bfrom '@aws-sdk\/client-s3'/.test(file)) return 'not-pgboss';
  let argument = call.arguments[PAYLOAD_ARGUMENT[method]!];
  if (!argument) return 'pass-through';
  if (method === 'sendMany' || method === 'insert') argument = findDataProperty(argument);
  if (method === 'publish' && argument && ts.isObjectLiteralExpression(argument)) {
    const property = argument.properties.find(
      (p): p is ts.PropertyAssignment | ts.ShorthandPropertyAssignment =>
        (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
        p.name.getText() === 'payload',
    );
    argument =
      property && ts.isPropertyAssignment(property) ? property.initializer : property?.name;
  }
  const literal = argument && resolveLiteral(argument);
  return (literal && objectKeys(literal)) ?? 'pass-through';
}

function scanSites(): Site[] {
  const sites: Site[] = [];
  for (const path of scannedFiles()) {
    const text = readFileSync(path, 'utf8');
    if (!/\.(send|sendMany|insert|schedule|publish)\(/.test(text)) continue;
    const source = parse(path);
    const rel = relative(root, path).replaceAll('\\', '/');
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        WRITE_METHODS.has(node.expression.name.text)
      ) {
        const method = node.expression.name.text;
        sites.push({
          site: `${rel}#${node.expression.expression.getText()}.${method}`,
          payload: payloadOf(node, method, text),
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites;
}

/**
 * Every `.send/.sendMany/.insert/.schedule/.publish(` call in packages/ and services/,
 * in source order, with the payload keys and the contract family it writes.
 * A new call site fails this test until it is classified here deliberately.
 */
const PINNED_SITES: ReadonlyArray<Site & { families?: readonly string[] }> = [
  { site: 'packages/artifact-store/src/readiness.ts#client.send', payload: 'not-pgboss' },
  ...Array.from({ length: 10 }, () => ({
    site: 'packages/artifact-store/src/s3-store.ts#client.send',
    payload: 'not-pgboss' as const,
  })),
  ...Array.from({ length: 2 }, () => ({
    site: 'packages/database/src/invoice-review-queue.ts#queue.send',
    payload: ['invocationId', 'tenantId'],
    families: ['invoice.review'],
  })),
  {
    site: 'packages/database/src/mailbox-queue.ts#queue.schedule',
    payload: ['kind', 'sourceId', 'tenantId'],
    families: ['discovery.scan'],
  },
  {
    site: 'packages/database/src/mailbox-queue.ts#queue.send',
    payload: ['kind', 'sourceId', 'tenantId'],
    families: ['discovery.scan'],
  },
  {
    site: 'packages/database/src/mailbox-queue.ts#queue.send',
    payload: ['kind', 'sourceId', 'tenantId'],
    families: ['discovery.scan'],
  },
  {
    site: 'packages/database/src/mailbox-queue.ts#queue.send',
    payload: ['attachmentRef', 'eventId', 'kind', 'messageId', 'sourceId', 'tenantId'],
    families: ['discovery.attachment'],
  },
  {
    site: 'packages/database/src/mailbox-queue.ts#queue.send',
    payload: ['kind', 'sourceId', 'tenantId'],
    families: ['discovery.scan'],
  },
  ...['send', 'sendMany', 'sendMany', 'send', 'send'].map((method) => ({
    site: `packages/database/src/messaging/outbound.ts#queue.${method}`,
    payload: ['deliveryId'],
    families: ['message.outbound'],
  })),
  {
    site: 'packages/database/src/queue-delivery/admission.ts#queue.send',
    payload: ['businessKey', 'dispatchId'],
    families: ['work.dispatch'],
  },
  {
    site: 'packages/database/src/queue-delivery/bind-new.ts#queue.send',
    payload: ['businessKey', 'dispatchId'],
    families: ['work.dispatch'],
  },
  {
    site: 'packages/database/src/queue-delivery/bind-new.ts#queue.send',
    payload: ['actionId', 'businessKey', 'kind', 'tenantId', 'transitionVersion'],
    families: ['action.dispatch', 'action.reconcile', 'action.review'],
  },
  {
    site: 'packages/database/src/queue-delivery/bind-new.ts#queue.send',
    payload: ['tenantId', 'timerId', 'waitId'],
    families: ['timer'],
  },
  {
    site: 'packages/queue-pgboss/src/internal/adapter.ts#boss.schedule',
    payload: ['kind'],
    families: [
      'maintenance.artifact-orphans',
      'maintenance.failed-work',
      'maintenance.tenant-purge',
    ],
  },
  { site: 'packages/queue-pgboss/src/internal/adapter.ts#apiBoss.send', payload: 'pass-through' },
  { site: 'packages/queue-pgboss/src/internal/adapter.ts#apiBoss.insert', payload: 'pass-through' },
  {
    site: 'packages/queue-pgboss/src/internal/adapter.ts#transactionalBoss.schedule',
    payload: 'pass-through',
  },
  { site: 'packages/queue-pgboss/src/internal/adapter.ts#boss.send', payload: 'pass-through' },
  // Legacy outbox payload; enforced by the adapter's publish (work.legacy-publication).
  { site: 'services/coordinator/src/publish.ts#queue.publish', payload: 'pass-through' },
];

/** Pass-through payloads are only allowed where the adapter enforces the contract. */
const PASS_THROUGH_FILES = new Set([
  'packages/queue-pgboss/src/internal/adapter.ts',
  'services/coordinator/src/publish.ts',
]);

describe('pg-boss write sites', () => {
  const sites = scanSites();

  it('match the pinned site list exactly', () => {
    expect(sites).toEqual(PINNED_SITES.map(({ site, payload }) => ({ site, payload })));
  });

  it('send literal payloads whose keys fit their pinned family', () => {
    for (const pinned of PINNED_SITES) {
      if (!Array.isArray(pinned.payload)) continue;
      const keys = pinned.payload as readonly string[];
      expect(pinned.families?.length, pinned.site).toBeGreaterThan(0);
      for (const name of pinned.families ?? []) {
        const entry = QUEUE_PAYLOAD_CONTRACT.find((e) => e.family === name);
        expect(entry, `${pinned.site} -> ${name}`).toBeDefined();
        expect([...keys].sort(), `${pinned.site} -> ${name}`).toEqual(
          Object.keys(entry!.required).sort(),
        );
      }
    }
  });

  it('only pass payloads through where the adapter enforces the contract', () => {
    for (const { site, payload } of sites) {
      if (payload === 'pass-through')
        expect(PASS_THROUGH_FILES, site).toContain(site.split('#')[0]);
    }
  });
});

describe('pg-boss adapter enforces the payload contract', () => {
  const adapterPath = join(root, 'packages/queue-pgboss/src/internal/adapter.ts');
  const adapter = parse(adapterPath);

  it('imports assertQueuePayload from the contract module', () => {
    const imported = adapter.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === './payload-contract.js' &&
        statement.importClause?.namedBindings !== undefined &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) => element.name.text === 'assertQueuePayload',
        ),
    );
    expect(imported).toBe(true);
  });

  it('asserts before every pg-boss write call', () => {
    const writes: ts.CallExpression[] = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        WRITE_METHODS.has(node.expression.name.text) &&
        /^(boss|apiBoss|transactionalBoss)$/.test(node.expression.expression.getText())
      )
        writes.push(node);
      ts.forEachChild(node, visit);
    };
    visit(adapter);
    expect(writes.length).toBeGreaterThanOrEqual(5);
    for (const write of writes) {
      const scope = enclosingFunction(write);
      let asserted = false;
      const find = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'assertQueuePayload' &&
          node.getStart() < write.getStart()
        )
          asserted = true;
        ts.forEachChild(node, find);
      };
      find(scope);
      const { line } = adapter.getLineAndCharacterOfPosition(write.getStart());
      expect(asserted, `adapter.ts:${line + 1} ${write.expression.getText()}`).toBe(true);
    }
  });
});
