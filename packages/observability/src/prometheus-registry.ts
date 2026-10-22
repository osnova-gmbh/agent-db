import type { TelemetryPort } from '@agentdb/application';
import { METRIC_NAMES, type MetricName } from './metrics.js';
import { labelsKey, metricObservationValue, sanitizeMetricLabels } from './metric-attributes.js';

export const MAX_SERIES_PER_METRIC = 128;
export const HISTOGRAM_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const;

type MetricKind = 'counter' | 'gauge' | 'histogram';

const METRIC_KINDS: Record<MetricName, MetricKind> = {
  [METRIC_NAMES.apiLatency]: 'histogram',
  [METRIC_NAMES.apiErrors]: 'counter',
  [METRIC_NAMES.apiDenials]: 'counter',
  [METRIC_NAMES.databaseDuration]: 'histogram',
  [METRIC_NAMES.databaseStatements]: 'counter',
  [METRIC_NAMES.databasePool]: 'gauge',
  [METRIC_NAMES.apiPhase]: 'histogram',
  [METRIC_NAMES.apiEventLoopDelay]: 'gauge',
  [METRIC_NAMES.apiEventLoopUtilization]: 'gauge',
  [METRIC_NAMES.outboxBacklog]: 'gauge',
  [METRIC_NAMES.outboxRetries]: 'counter',
  [METRIC_NAMES.queueLag]: 'gauge',
  [METRIC_NAMES.queueClaim]: 'counter',
  [METRIC_NAMES.queueHeartbeat]: 'counter',
  [METRIC_NAMES.queueExpiry]: 'counter',
  [METRIC_NAMES.queueDead]: 'counter',
  [METRIC_NAMES.queueRedrive]: 'counter',
  [METRIC_NAMES.staleAttempt]: 'counter',
  [METRIC_NAMES.fencingRejected]: 'counter',
  [METRIC_NAMES.longCase]: 'gauge',
  [METRIC_NAMES.longWait]: 'gauge',
  [METRIC_NAMES.unknownAction]: 'counter',
  [METRIC_NAMES.actionReconciliation]: 'counter',
  [METRIC_NAMES.artifactFailure]: 'counter',
  [METRIC_NAMES.contextFailure]: 'counter',
  [METRIC_NAMES.migrationDrift]: 'gauge',
  [METRIC_NAMES.componentDrift]: 'gauge',
};

interface CounterSeries {
  readonly kind: 'counter';
  value: number;
}

interface GaugeSeries {
  readonly kind: 'gauge';
  value: number;
}

interface HistogramSeries {
  readonly kind: 'histogram';
  buckets: Map<number, number>;
  sum: number;
  count: number;
}

type Series = CounterSeries | GaugeSeries | HistogramSeries;

export interface PrometheusRegistryOptions {
  readonly maxSeriesPerMetric?: number;
}

export class PrometheusRegistry {
  private readonly maxSeries: number;
  private readonly series = new Map<MetricName, Map<string, Series>>();

  constructor(options: PrometheusRegistryOptions = {}) {
    this.maxSeries = options.maxSeriesPerMetric ?? MAX_SERIES_PER_METRIC;
  }

  record(name: string, attributes: Readonly<Record<string, string | number | boolean>>): void {
    if (!isMetricName(name)) {
      return;
    }
    const labels = sanitizeMetricLabels(name, attributes);
    const key = labelsKey(labels);
    const families = this.familiesFor(name);
    let series = families.get(key);
    if (!series) {
      if (families.size >= this.maxSeries) {
        return;
      }
      series = createSeries(METRIC_KINDS[name]);
      families.set(key, series);
    }
    applyObservation(series, metricObservationValue(attributes));
  }

  renderPrometheusText(): string {
    const lines: string[] = [];
    const names = Object.values(METRIC_NAMES).sort();
    for (const name of names) {
      const families = this.series.get(name);
      if (!families || families.size === 0) {
        continue;
      }
      const promName = toPrometheusName(name);
      lines.push(`# HELP ${promName} AgentDb metric ${name}`);
      lines.push(`# TYPE ${promName} ${METRIC_KINDS[name]}`);
      const keys = [...families.keys()].sort();
      for (const key of keys) {
        const series = families.get(key);
        if (!series) {
          continue;
        }
        appendSeriesLines(lines, promName, parseLabelsKey(key), series);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  seriesCount(name: MetricName): number {
    return this.series.get(name)?.size ?? 0;
  }

  private familiesFor(name: MetricName): Map<string, Series> {
    let families = this.series.get(name);
    if (!families) {
      families = new Map();
      this.series.set(name, families);
    }
    return families;
  }
}

export function createPrometheusTelemetry(options: PrometheusRegistryOptions = {}): {
  port: TelemetryPort;
  registry: PrometheusRegistry;
  render: () => string;
} {
  const registry = new PrometheusRegistry(options);
  return {
    registry,
    render: () => registry.renderPrometheusText(),
    port: {
      capability: 'redacted-telemetry',
      record(name, attributes) {
        registry.record(name, attributes);
      },
    },
  };
}

function isMetricName(name: string): name is MetricName {
  return (Object.values(METRIC_NAMES) as string[]).includes(name);
}

function createSeries(kind: MetricKind): Series {
  if (kind === 'counter') {
    return { kind: 'counter', value: 0 };
  }
  if (kind === 'gauge') {
    return { kind: 'gauge', value: 0 };
  }
  const buckets = new Map<number, number>();
  for (const upper of HISTOGRAM_BUCKETS_MS) {
    buckets.set(upper, 0);
  }
  buckets.set(Number.POSITIVE_INFINITY, 0);
  return { kind: 'histogram', buckets, sum: 0, count: 0 };
}

function applyObservation(series: Series, value: number): void {
  if (series.kind === 'counter') {
    series.value += value;
    return;
  }
  if (series.kind === 'gauge') {
    series.value = value;
    return;
  }
  series.count += 1;
  series.sum += value;
  for (const [upper, count] of series.buckets.entries()) {
    if (value <= upper) {
      series.buckets.set(upper, count + 1);
    }
  }
}

function appendSeriesLines(
  lines: string[],
  promName: string,
  labels: Record<string, string>,
  series: Series,
): void {
  const labelText = formatLabels(labels);
  if (series.kind === 'counter' || series.kind === 'gauge') {
    lines.push(`${promName}${labelText} ${formatNumber(series.value)}`);
    return;
  }
  for (const upper of [...series.buckets.keys()].sort((a, b) => a - b)) {
    const le = Number.isFinite(upper) ? String(upper) : '+Inf';
    lines.push(
      `${promName}_bucket${appendLabel(labels, 'le', le)} ${series.buckets.get(upper) ?? 0}`,
    );
  }
  lines.push(`${promName}_sum${labelText} ${formatNumber(series.sum)}`);
  lines.push(`${promName}_count${labelText} ${series.count}`);
}

function formatLabels(labels: Record<string, string>): string {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) {
    return '';
  }
  const parts = keys.map((key) => `${key}="${escapeLabel(labels[key] ?? '')}"`);
  return `{${parts.join(',')}}`;
}

function appendLabel(labels: Record<string, string>, key: string, value: string): string {
  const merged = { ...labels, [key]: value };
  return formatLabels(merged);
}

function parseLabelsKey(key: string): Record<string, string> {
  if (key.length === 0) {
    return {};
  }
  const labels: Record<string, string> = {};
  for (const entry of key.split('|')) {
    const split = entry.indexOf('=');
    labels[entry.slice(0, split)] = entry.slice(split + 1);
  }
  return labels;
}

function escapeLabel(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('"', '\\"');
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(6).replace(/\.?0+$/, '');
}

function toPrometheusName(name: MetricName): string {
  return name.replaceAll('.', '_');
}
