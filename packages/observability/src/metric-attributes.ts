import type { MetricName } from './metrics.js';

const UUID = String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}`;

const PATH_RULES: ReadonlyArray<{ pattern: RegExp; template: string }> = [
  { pattern: /^\/health$/, template: '/health' },
  { pattern: /^\/ready$/, template: '/ready' },
  { pattern: /^\/version$/, template: '/version' },
  { pattern: /^\/metrics$/, template: '/metrics' },
  { pattern: /^\/v1\/queries$/, template: '/v1/queries' },
  { pattern: /^\/v1\/cases$/, template: '/v1/cases' },
  { pattern: new RegExp(`^/v1/cases/${UUID}$`, 'i'), template: '/v1/cases/{id}' },
  { pattern: new RegExp(`^/v1/runs/${UUID}$`, 'i'), template: '/v1/runs/{id}' },
  { pattern: new RegExp(`^/v1/runs/${UUID}/events$`, 'i'), template: '/v1/runs/{id}/events' },
  { pattern: new RegExp(`^/v1/runs/${UUID}/result$`, 'i'), template: '/v1/runs/{id}/result' },
  { pattern: new RegExp(`^/v1/actions/${UUID}$`, 'i'), template: '/v1/actions/{id}' },
  { pattern: new RegExp(`^/v1/artifacts/${UUID}$`, 'i'), template: '/v1/artifacts/{id}' },
  { pattern: new RegExp(`^/v1/worker/claims$`), template: '/v1/worker/claims' },
  {
    pattern: new RegExp(`^/v1/worker/attempts/${UUID}/`, 'i'),
    template: '/v1/worker/attempts/{id}/{action}',
  },
  { pattern: /^\/v1\/admin\/recovery\/unfreeze$/, template: '/v1/admin/recovery/unfreeze' },
];

const QUEUE_ALLOWLIST = new Set([
  'semantic',
  'maintenance',
  'outbox',
  'timer',
  'artifact',
  'action',
  'other',
]);

const CODE_ALLOWLIST = new Set([
  'unknown',
  'validation',
  'authorization',
  'not_found',
  'conflict',
  'timeout',
  'dependency',
  'other',
]);

const METRIC_LABELS: Record<MetricName, ReadonlyArray<string>> = {
  'api.latency_ms': ['path', 'status'],
  'api.errors': ['path', 'status', 'code'],
  'api.authorization_denied': ['path', 'status'],
  'database.duration_ms': ['lane', 'phase', 'outcome'],
  'database.driver_statements': ['lane', 'phase', 'outcome'],
  'database.pool_connections': ['lane', 'poolState'],
  'api.phase_ms': ['phase', 'outcome'],
  'api.event_loop_delay_ms': [],
  'api.event_loop_utilization': [],
  'outbox.backlog': [],
  'outbox.retries': [],
  'queue.lag': ['queue'],
  'queue.claim': ['queue'],
  'queue.heartbeat': ['queue'],
  'queue.expiry': ['queue'],
  'queue.dead': ['queue'],
  'queue.redrive': ['queue'],
  'attempt.stale': [],
  'attempt.fencing_rejected': [],
  'case.long_running': [],
  'wait.long_running': [],
  'action.unknown': [],
  'action.reconciliation': [],
  'artifact.failure': ['reason'],
  'context.failure': ['reason'],
  'compatibility.migration_drift': [],
  'compatibility.component_drift': ['component'],
};

const FAILURE_REASONS = new Set(['hash', 'lease', 'access', 'store', 'compile', 'other']);

export function normalizeApiPath(path: string): string {
  for (const rule of PATH_RULES) {
    if (rule.pattern.test(path)) {
      return rule.template;
    }
  }
  return '/other';
}

function normalizeQueue(value: string): string {
  const normalized = value.trim().toLowerCase();
  return QUEUE_ALLOWLIST.has(normalized) ? normalized : 'other';
}

function normalizeCode(value: string): string {
  const normalized = value.trim().toLowerCase();
  return CODE_ALLOWLIST.has(normalized) ? normalized : 'other';
}

function normalizeReason(value: string): string {
  const normalized = value.trim().toLowerCase();
  return FAILURE_REASONS.has(normalized) ? normalized : 'other';
}

function normalizeComponent(value: string): string {
  const normalized = value.trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{0,31}$/.test(normalized) ? normalized : 'other';
}

export function sanitizeMetricLabels(
  metric: MetricName,
  attributes: Readonly<Record<string, string | number | boolean>>,
): Record<string, string> {
  const allowed = METRIC_LABELS[metric];
  const labels: Record<string, string> = {};
  for (const key of allowed) {
    const raw = attributes[key];
    if (raw === undefined) {
      continue;
    }
    if (key === 'lane' || key === 'phase' || key === 'outcome') {
      const values =
        key === 'lane'
          ? ['identity', 'memberships', 'request']
          : key === 'phase'
            ? [
                'pool',
                'begin',
                'context',
                'sql',
                'commit',
                'rollback',
                'authentication',
                'serialization',
              ]
            : ['success', 'error'];
      labels[key] = values.includes(String(raw)) ? String(raw) : 'other';
      continue;
    }
    if (key === 'poolState') {
      labels[key] = ['total', 'idle', 'waiting'].includes(String(raw)) ? String(raw) : 'other';
      continue;
    }
    if (key === 'path') {
      labels.path = normalizeApiPath(String(raw));
      continue;
    }
    if (key === 'status') {
      labels.status = String(Math.trunc(Number(raw)));
      continue;
    }
    if (key === 'queue') {
      labels.queue = normalizeQueue(String(raw));
      continue;
    }
    if (key === 'code') {
      labels.code = normalizeCode(String(raw));
      continue;
    }
    if (key === 'reason') {
      labels.reason = normalizeReason(String(raw));
      continue;
    }
    if (key === 'component') {
      labels.component = normalizeComponent(String(raw));
      continue;
    }
  }
  return labels;
}

export function metricObservationValue(
  attributes: Readonly<Record<string, string | number | boolean>>,
): number {
  const raw = attributes.value;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 1;
}

export function labelsKey(labels: Record<string, string>): string {
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}=${labels[key]}`)
    .join('|');
}
