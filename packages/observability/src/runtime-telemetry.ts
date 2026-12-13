import type { StructuredLoggingPort, TelemetryPort } from '@agentdb/application';
import { createMetricsServer, type MetricsServer } from './metrics-server.js';
import { createPrometheusTelemetry } from './prometheus-registry.js';
import { createStructuredLogger } from './structured-logging.js';

export type TelemetryExporterKind = 'none' | 'otlp' | 'prometheus';

export interface RuntimeTelemetryOptions {
  readonly service: string;
  readonly version: string;
  readonly exporter: TelemetryExporterKind;
  readonly endpoint?: string;
  readonly logWrite?: (line: string) => void;
}

export interface RuntimeTelemetry {
  readonly telemetry: TelemetryPort;
  readonly logging: StructuredLoggingPort;
  readonly metricsServer?: MetricsServer;
  readonly renderMetrics?: () => string;
}

export function parseMetricsListenTarget(endpoint: string): { host: string; port: number } {
  const trimmed = endpoint.trim();
  const withoutScheme = trimmed.replace(/^https?:\/\//, '');
  const withoutPath = withoutScheme.split('/')[0] ?? '';
  const [hostPart, portPart] = withoutPath.split(':');
  const host = hostPart && hostPart.length > 0 ? hostPart : '127.0.0.1';
  const port = Number(portPart);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`telemetry endpoint must include a valid port: ${endpoint}`);
  }
  return { host, port };
}

export function createRuntimeTelemetry(options: RuntimeTelemetryOptions): RuntimeTelemetry {
  const logging = createStructuredLogger({
    service: options.service,
    version: options.version,
    ...(options.logWrite ? { write: options.logWrite } : {}),
  });

  if (options.exporter === 'prometheus') {
    if (!options.endpoint) {
      throw new Error(
        'AGENTDB_TELEMETRY_ENDPOINT is required when telemetry exporter is prometheus',
      );
    }
    const prometheus = createPrometheusTelemetry();
    const target = parseMetricsListenTarget(options.endpoint);
    const metricsServer = createMetricsServer({
      host: target.host,
      port: target.port,
      render: prometheus.render,
    });
    return {
      telemetry: prometheus.port,
      logging,
      metricsServer,
      renderMetrics: prometheus.render,
    };
  }

  if (options.exporter === 'otlp') {
    logging.log({
      level: 'warn',
      message: 'OTLP telemetry exporter is not yet installed; metrics remain in-process only',
      service: options.service,
      operation: 'telemetry.bootstrap',
      outcome: 'failure',
    });
  }

  // Without an exporter nothing reads the records, so they are discarded. Keeping them (the
  // in-memory recorder tests use) grew a long-running process's heap by every event it ever
  // recorded: about 20 per delivered message in the message host.
  return {
    telemetry: { capability: 'redacted-telemetry', record() {} },
    logging,
    renderMetrics: () => '',
  };
}

export async function startRuntimeTelemetry(runtime: RuntimeTelemetry): Promise<void> {
  if (runtime.metricsServer) {
    await runtime.metricsServer.listen();
  }
}

export async function stopRuntimeTelemetry(runtime: RuntimeTelemetry): Promise<void> {
  if (runtime.metricsServer) {
    await runtime.metricsServer.close();
  }
}
