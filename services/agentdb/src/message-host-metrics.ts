import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type {
  DeliveryAttempt,
  MessageObligationSnapshot,
  MessageSpendSnapshot,
  SpendEvent,
} from '@agentdb/database';

/** Bounded classes for host errors; raw messages are never logged or exported. */
export const HOST_ERROR_CLASSES = [
  'database',
  'stale_attempt',
  'overloaded',
  'permission_denied',
  'adapter',
  'other',
] as const;
export type HostErrorClass = (typeof HOST_ERROR_CLASSES)[number];

/**
 * node-pg and pg-pool report a lost or unavailable connection without a code; these
 * fixed driver messages are matched, never logged.
 */
const DRIVER_CONNECTION_ERROR =
  /^(Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|Client was closed)/;

export function hostErrorClass(error: unknown): HostErrorClass {
  const code = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown };
  if (typeof code.code !== 'string')
    return error instanceof Error && DRIVER_CONNECTION_ERROR.test(error.message)
      ? 'database'
      : 'other';
  if (/^[0-9A-Z]{5}$/.test(code.code) || code.code === 'ECONNREFUSED' || code.code === 'ETIMEDOUT')
    return 'database';
  if ((HOST_ERROR_CLASSES as readonly string[]).includes(code.code))
    return code.code as HostErrorClass;
  return 'other';
}

/**
 * A bounded token that names the error for a `host_error` line: a SQLSTATE, a Node
 * errno, a command code or the error's class name. Never the message, which can carry
 * message content or credentials.
 */
export function hostErrorCode(error: unknown): string | undefined {
  const code = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown };
  if (
    typeof code.code === 'string' &&
    /^(?:[0-9A-Z]{5}|E[A-Z_]{2,30}|[a-z][a-z_]{1,40})$/.test(code.code)
  )
    return code.code;
  const name = error instanceof Error ? error.constructor.name : undefined;
  return name && /^[A-Za-z]{1,40}$/.test(name) ? name : undefined;
}

/** Startup failure classes printed on stderr before a non-zero exit. */
export function startupErrorClass(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/configuration|settings|required|must|tracing|metricsPort|receipt/i.test(message))
    return 'configuration';
  if (/adapter|recipient/i.test(message)) return 'adapter_module';
  if (hostErrorClass(error) === 'database') return 'database';
  return 'other';
}

/** `stats()` of the installed adapter module, as the adapter handoff defines it. */
export interface AdapterStats {
  recipients: {
    recipientId: string;
    kind: string;
    childStarts: number;
    childFailures: Record<string, number>;
    inFlight: number;
    pending: number;
    requests: Record<string, number>;
  }[];
}

const LABEL = /^[A-Za-z0-9._:-]{1,128}$/;
function label(value: string): string {
  return LABEL.test(value) ? value : 'invalid';
}
function series(name: string, labels: Record<string, string>, value: number): string {
  const entries = Object.entries(labels);
  const text = entries.length
    ? `{${entries.map(([key, v]) => `${key}="${label(v)}"`).join(',')}}`
    : '';
  return `${name}${text} ${Number.isFinite(value) ? value : 0}`;
}

/** In-process counters for the delivery-host series; label values come from fixed sets or configuration. */
export class MessageHostMetrics {
  private readonly attempts = new Map<string, number>();
  private readonly failures = new Map<string, number>();
  private readonly durations = new Map<string, { sum: number; count: number }>();
  private readonly hostErrors = new Map<string, number>();
  private obligations: Record<string, number> = {};
  private oldestPendingAge = 0;
  private readonly budgetRefusals = new Map<string, number>();
  private spend: MessageSpendSnapshot[] = [];
  workers = 0;

  constructor(
    private readonly stats: () => AdapterStats | undefined = () => undefined,
    private readonly traceExportErrors: () => number = () => 0,
  ) {}

  recordAttempt(attempt: DeliveryAttempt): void {
    const key = `${attempt.recipientId}\u0000${attempt.result}`;
    this.attempts.set(key, (this.attempts.get(key) ?? 0) + 1);
    if (attempt.code && attempt.result !== 'accepted' && attempt.result !== 'pending') {
      const failure = `${attempt.recipientId}\u0000${attempt.code}`;
      this.failures.set(failure, (this.failures.get(failure) ?? 0) + 1);
    }
    const duration = this.durations.get(attempt.recipientId) ?? { sum: 0, count: 0 };
    duration.sum += attempt.durationMs / 1000;
    duration.count++;
    this.durations.set(attempt.recipientId, duration);
  }

  recordSpendEvent(event: SpendEvent): void {
    if (event.event === 'budget_exhausted' || event.event === 'caller_suspended')
      this.budgetRefusals.set(event.event, (this.budgetRefusals.get(event.event) ?? 0) + 1);
  }

  recordSpend(snapshots: readonly MessageSpendSnapshot[]): void {
    this.spend = [...snapshots];
  }

  recordHostError(errorClass: HostErrorClass): void {
    this.hostErrors.set(errorClass, (this.hostErrors.get(errorClass) ?? 0) + 1);
  }

  recordObligations(snapshots: readonly MessageObligationSnapshot[]): void {
    const outcomes: Record<string, number> = {};
    let oldest = 0;
    for (const snapshot of snapshots) {
      for (const [outcome, count] of Object.entries(snapshot.outcomes))
        outcomes[outcome] = (outcomes[outcome] ?? 0) + count;
      oldest = Math.max(oldest, snapshot.oldestPendingAgeSeconds);
    }
    this.obligations = outcomes;
    this.oldestPendingAge = oldest;
  }

  render(): string {
    const lines: string[] = [];
    const block = (name: string, type: string, help: string, rows: string[]) => {
      lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...rows);
    };
    const split = (key: string) => key.split('\u0000') as [string, string];
    block(
      'agentdb_message_obligations',
      'gauge',
      'Pending outbound obligations of the delivery principals (outcome="pending").',
      Object.entries(this.obligations).map(([outcome, n]) =>
        series('agentdb_message_obligations', { outcome }, n),
      ),
    );
    block(
      'agentdb_message_oldest_pending_age_seconds',
      'gauge',
      'Age of the oldest pending obligation.',
      [series('agentdb_message_oldest_pending_age_seconds', {}, this.oldestPendingAge)],
    );
    block(
      'agentdb_message_delivery_attempts_total',
      'counter',
      'Delivery attempts by recipient and result.',
      [...this.attempts].map(([key, n]) => {
        const [recipient_id, result] = split(key);
        return series('agentdb_message_delivery_attempts_total', { recipient_id, result }, n);
      }),
    );
    block(
      'agentdb_message_delivery_failures_total',
      'counter',
      'Failed delivery attempts by recipient and bounded adapter code.',
      [...this.failures].map(([key, n]) => {
        const [recipient_id, code] = split(key);
        return series('agentdb_message_delivery_failures_total', { recipient_id, code }, n);
      }),
    );
    block(
      'agentdb_message_delivery_duration_seconds',
      'summary',
      'Delivery attempt duration.',
      [...this.durations].flatMap(([recipient_id, d]) => [
        series('agentdb_message_delivery_duration_seconds_sum', { recipient_id }, d.sum),
        series('agentdb_message_delivery_duration_seconds_count', { recipient_id }, d.count),
      ]),
    );
    block(
      'agentdb_message_delivery_workers',
      'gauge',
      'Effective delivery workers: min(concurrency, delivery principals); with batching, the total in-flight bound.',
      [series('agentdb_message_delivery_workers', {}, this.workers)],
    );
    block(
      'agentdb_message_host_errors_total',
      'counter',
      'Host errors by bounded class.',
      [...this.hostErrors].map(([errorClass, n]) =>
        series('agentdb_message_host_errors_total', { class: errorClass }, n),
      ),
    );
    block('agentdb_message_trace_export_errors_total', 'counter', 'Failed trace exports.', [
      series('agentdb_message_trace_export_errors_total', {}, this.traceExportErrors()),
    ]);
    const totals = new Map<string, { reserved: number; settled: number }>();
    for (const snapshot of this.spend)
      for (const row of snapshot.totals) {
        const total = totals.get(row.currency) ?? { reserved: 0, settled: 0 };
        total.reserved += row.reserved;
        total.settled += row.settled;
        totals.set(row.currency, total);
      }
    block(
      'agentdb_message_spend_reserved_total',
      'gauge',
      'Reserved message spend of the delivery principal tenants by currency.',
      [...totals].map(([currency, t]) =>
        series('agentdb_message_spend_reserved_total', { currency }, t.reserved),
      ),
    );
    block(
      'agentdb_message_spend_settled_total',
      'gauge',
      'Settled message spend of the delivery principal tenants by currency.',
      [...totals].map(([currency, t]) =>
        series('agentdb_message_spend_settled_total', { currency }, t.settled),
      ),
    );
    block(
      'agentdb_message_budget_refusals_total',
      'counter',
      'Admissions refused for cost by reason.',
      ['budget_exhausted', 'caller_suspended'].map((reason) =>
        series(
          'agentdb_message_budget_refusals_total',
          { reason },
          this.budgetRefusals.get(reason) ?? 0,
        ),
      ),
    );
    block('agentdb_message_suspensions_total', 'counter', 'Spend-spike suspensions recorded.', [
      series(
        'agentdb_message_suspensions_total',
        {},
        this.spend.reduce((n, s) => n + s.suspensions, 0),
      ),
    ]);
    block('agentdb_message_suspended_callers', 'gauge', 'Callers currently suspended.', [
      series(
        'agentdb_message_suspended_callers',
        {},
        this.spend.reduce((n, s) => n + s.suspendedCallers, 0),
      ),
    ]);
    block(
      'agentdb_message_budget_used_ratio',
      'gauge',
      'Budget use in the current period, for at most 1,000 budgets.',
      this.spend
        .flatMap((s) => s.budgets)
        .slice(0, 1000)
        .map((b) =>
          series(
            'agentdb_message_budget_used_ratio',
            { tenant_id: b.tenantId, principal_id: b.principalId, period: b.period },
            b.usedRatio,
          ),
        ),
    );
    let stats: AdapterStats | undefined;
    try {
      stats = this.stats();
    } catch {
      stats = undefined;
    }
    if (stats && Array.isArray(stats.recipients)) {
      const recipients = stats.recipients.slice(0, 1000);
      block(
        'agentdb_message_adapter_child_starts_total',
        'counter',
        'Adapter child process starts.',
        recipients.map((r) =>
          series(
            'agentdb_message_adapter_child_starts_total',
            { recipient_id: r.recipientId },
            r.childStarts,
          ),
        ),
      );
      block(
        'agentdb_message_adapter_child_failures_total',
        'counter',
        'Adapter child process failures by cause.',
        recipients.flatMap((r) =>
          Object.entries(r.childFailures ?? {}).map(([cause, n]) =>
            series(
              'agentdb_message_adapter_child_failures_total',
              { recipient_id: r.recipientId, cause },
              n,
            ),
          ),
        ),
      );
      block(
        'agentdb_message_adapter_requests_in_flight',
        'gauge',
        'Adapter requests in flight.',
        recipients.map((r) =>
          series(
            'agentdb_message_adapter_requests_in_flight',
            { recipient_id: r.recipientId },
            r.inFlight,
          ),
        ),
      );
      block(
        'agentdb_message_adapter_requests_pending',
        'gauge',
        'Adapter requests waiting for the child.',
        recipients.map((r) =>
          series(
            'agentdb_message_adapter_requests_pending',
            { recipient_id: r.recipientId },
            r.pending,
          ),
        ),
      );
      block(
        'agentdb_message_adapter_requests_total',
        'counter',
        'Adapter requests by result.',
        recipients.flatMap((r) =>
          Object.entries(r.requests ?? {}).map(([result, n]) =>
            series(
              'agentdb_message_adapter_requests_total',
              { recipient_id: r.recipientId, result },
              n,
            ),
          ),
        ),
      );
    }
    return `${lines.join('\n')}\n`;
  }
}

/** Serves GET /metrics on a literal loopback address; nothing else answers. */
export async function serveMetrics(
  metrics: MessageHostMetrics,
  port: number,
): Promise<{ url: string; close(): Promise<void> }> {
  const server: Server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/metrics') {
      response.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
      response.end(metrics.render());
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}/metrics`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The bounded delivery-attempt log record: identifiers, result and code only. */
export function attemptLogRecord(attempt: DeliveryAttempt): Record<string, unknown> {
  return {
    msg: 'delivery_attempt',
    recipient_id: attempt.recipientId,
    message_id: attempt.messageId,
    delivery_id: attempt.deliveryId,
    attempt: attempt.attempt,
    result: attempt.result,
    ...(attempt.code ? { code: attempt.code } : {}),
    duration_ms: Math.round(attempt.durationMs),
    ...(attempt.traceId ? { trace_id: attempt.traceId } : {}),
  };
}

/** The bounded cost-control log record. Never input, results or prompts. */
export function spendLogRecord(event: SpendEvent): Record<string, unknown> {
  return {
    msg: 'message_spend',
    event: event.event,
    tenant_id: event.tenantId,
    principal_id: event.principalId,
    recipient_id: event.recipientId,
    message_id: event.messageId,
    ...(event.contextId ? { context_id: event.contextId } : {}),
    ...(event.runId ? { task_id: event.runId } : {}),
    ...(event.amount !== undefined ? { amount: event.amount } : {}),
    ...(event.currency ? { currency: event.currency } : {}),
  };
}

/** One JSON line on stderr. Callers pass only bounded fields, never input, receipts or secrets. */
export function writeHostLog(record: Record<string, unknown>): void {
  process.stderr.write(`${JSON.stringify({ time: new Date().toISOString(), ...record })}\n`);
}
